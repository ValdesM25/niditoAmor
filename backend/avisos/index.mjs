// Lambda que entrega los avisos a los celulares. Está aparte del backend en
// Python porque Node ya trae toda la criptografía de Web Push: así no hay
// dependencias que empaquetar. Solo la invoca el backend, no tiene ruta pública.
//
//   { accion: "llave" }                          -> { llave }
//   { accion: "enviar", suscripciones, mensaje } -> { enviados }
import { DeleteItemCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { autorizacionVapid, cifrar, crearLlaves, llavePublica } from "./webpush.mjs";

const ssm = new SSMClient();
const dynamo = new DynamoDBClient();
const PARAMETRO = process.env.PARAMETRO_LLAVES;
const CONTACTO = process.env.CONTACTO;
const UN_DIA_SEG = 24 * 60 * 60;

let llavesGuardadas = null;

async function leerLlaves() {
  const { Parameter } = await ssm.send(new GetParameterCommand({ Name: PARAMETRO, WithDecryption: true }));
  return JSON.parse(Parameter.Value);
}

// Las llaves se crean solas la primera vez. Cambiarlas dejaría sin avisos a los
// celulares ya suscritos, por eso nunca se sobrescriben.
async function obtenerLlaves() {
  if (llavesGuardadas) return llavesGuardadas;
  try {
    llavesGuardadas = await leerLlaves();
  } catch (error) {
    if (error.name !== "ParameterNotFound") throw error;
    const nuevas = crearLlaves();
    try {
      await ssm.send(new PutParameterCommand({ Name: PARAMETRO, Type: "SecureString", Value: JSON.stringify(nuevas) }));
      llavesGuardadas = nuevas;
    } catch (otro) {
      if (otro.name !== "ParameterAlreadyExists") throw otro;
      llavesGuardadas = await leerLlaves(); // otra invocación ganó la carrera
    }
  }
  return llavesGuardadas;
}

async function enviar(suscripcion, texto, llaves) {
  const respuesta = await fetch(suscripcion.endpoint, {
    method: "POST",
    headers: {
      Authorization: autorizacionVapid(suscripcion.endpoint, llaves, CONTACTO),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(UN_DIA_SEG),
      Urgency: "normal",
    },
    body: cifrar(texto, suscripcion),
    signal: AbortSignal.timeout(8000),
  });
  if (respuesta.status === 404 || respuesta.status === 410) {
    // Ese celular quitó el permiso o desinstaló la app.
    await dynamo.send(
      new DeleteItemCommand({
        TableName: process.env.TABLA_NOMBRE,
        Key: { pk: { S: suscripcion.pk }, sk: { S: suscripcion.sk } },
      }),
    );
    return false;
  }
  if (!respuesta.ok) console.error("Aviso rechazado", respuesta.status, await respuesta.text());
  return respuesta.ok;
}

export async function manejar({ accion, suscripciones = [], mensaje }) {
  const llaves = await obtenerLlaves();
  if (accion === "llave") return { llave: llavePublica(llaves) };
  const texto = JSON.stringify(mensaje);
  const resultados = await Promise.allSettled(suscripciones.map((s) => enviar(s, texto, llaves)));
  for (const { reason } of resultados) if (reason) console.error("No se pudo enviar un aviso", reason);
  return { enviados: resultados.filter((r) => r.value === true).length };
}
