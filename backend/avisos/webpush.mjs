// Web Push sin dependencias: solo el módulo crypto de Node.
//   RFC 8291 — cifrado del mensaje (aes128gcm)
//   RFC 8292 — firma VAPID, con la que el servidor se identifica
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from "node:crypto";

const TAMANO_REGISTRO = 4096;

const derivar = (clave, sal, info, largo) => Buffer.from(hkdfSync("sha256", clave, sal, info, largo));

export function cifrar(texto, { p256dh, auth }, { sal = randomBytes(16), llavePrivada } = {}) {
  const publicaCelular = Buffer.from(p256dh, "base64url");
  const efimera = createECDH("prime256v1");
  if (llavePrivada) efimera.setPrivateKey(llavePrivada);
  else efimera.generateKeys();
  const publicaServidor = efimera.getPublicKey();

  const infoLlave = Buffer.concat([Buffer.from("WebPush: info\0"), publicaCelular, publicaServidor]);
  const material = derivar(efimera.computeSecret(publicaCelular), Buffer.from(auth, "base64url"), infoLlave, 32);
  const llave = derivar(material, sal, "Content-Encoding: aes128gcm\0", 16);
  const nonce = derivar(material, sal, "Content-Encoding: nonce\0", 12);

  const cifrador = createCipheriv("aes-128-gcm", llave, nonce);
  // El 2 marca el último (y único) registro.
  const cifrado = Buffer.concat([cifrador.update(texto, "utf8"), cifrador.update(Buffer.from([2])), cifrador.final()]);

  const encabezado = Buffer.alloc(5);
  encabezado.writeUInt32BE(TAMANO_REGISTRO, 0);
  encabezado.writeUInt8(publicaServidor.length, 4);
  return Buffer.concat([sal, encabezado, publicaServidor, cifrado, cifrador.getAuthTag()]);
}

export function crearLlaves() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return privateKey.export({ format: "jwk" });
}

// La llave pública como la pide PushManager.subscribe: punto sin comprimir en base64url.
export function llavePublica({ x, y }) {
  return Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]).toString("base64url");
}

export function autorizacionVapid(endpoint, llaves, contacto, ahora = Date.now()) {
  const enBase64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");
  const datos = [
    enBase64({ typ: "JWT", alg: "ES256" }),
    enBase64({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 60 * 60, sub: contacto }),
  ].join(".");
  const firma = sign("sha256", Buffer.from(datos), {
    key: createPrivateKey({ key: llaves, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${datos}.${firma.toString("base64url")}, k=${llavePublica(llaves)}`;
}
