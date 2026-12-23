import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { test } from "node:test";
import { autorizacionVapid, cifrar, crearLlaves, llavePublica } from "./webpush.mjs";

test("cifra igual que el ejemplo oficial del RFC 8291 (apéndice A)", () => {
  const cuerpo = cifrar(
    "When I grow up, I want to be a watermelon",
    {
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    },
    {
      sal: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
      llavePrivada: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
    },
  );
  assert.equal(
    cuerpo.toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("la firma VAPID se puede verificar con la llave pública", () => {
  const llaves = crearLlaves();
  const autorizacion = autorizacionVapid("https://fcm.googleapis.com/fcm/send/abc", llaves, "https://ejemplo.test");
  const [, token, k] = autorizacion.match(/^vapid t=(.+), k=(.+)$/);
  const [encabezado, cuerpo, firma] = token.split(".");
  assert.equal(k, llavePublica(llaves));
  assert.equal(Buffer.from(k, "base64url").length, 65);
  assert.equal(JSON.parse(Buffer.from(cuerpo, "base64url")).aud, "https://fcm.googleapis.com");
  const publica = createPublicKey({ key: { kty: "EC", crv: "P-256", x: llaves.x, y: llaves.y }, format: "jwk" });
  const valida = verify(
    "sha256",
    Buffer.from(`${encabezado}.${cuerpo}`),
    { key: publica, dsaEncoding: "ieee-p1363" },
    Buffer.from(firma, "base64url"),
  );
  assert.ok(valida);
});
