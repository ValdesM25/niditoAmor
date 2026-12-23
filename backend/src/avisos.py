"""Avisos al celular (Web Push). Aquí se decide a quién y qué; el envío lo hace
la Lambda de backend/avisos."""

import json
import os
from hashlib import sha256
from urllib.parse import urlsplit

import boto3

import almacenamiento

# Lo que cada quien puede prender o apagar en Ajustes.
TIPOS = ("actividad", "recibos", "resumen")

_lambda = boto3.client("lambda")


def _invocar(cuerpo, modo):
    return _lambda.invoke(
        FunctionName=os.environ["FUNCION_AVISOS"], InvocationType=modo, Payload=json.dumps(cuerpo).encode()
    )


def llave_publica():
    respuesta = _invocar({"accion": "llave"}, "RequestResponse")
    resultado = json.loads(respuesta["Payload"].read())
    if respuesta.get("FunctionError"):
        raise RuntimeError(f"No se pudo obtener la llave de avisos: {resultado}")
    return resultado["llave"]


def _id_de(endpoint):
    return sha256(endpoint.encode()).hexdigest()[:32]


def suscribir(persona, datos):
    endpoint = datos.get("endpoint") or ""
    llaves = datos.get("keys") or {}
    if urlsplit(endpoint).scheme != "https" or not llaves.get("p256dh") or not llaves.get("auth"):
        raise ValueError("Suscripción inválida")
    almacenamiento.guardar_suscripcion(
        _id_de(endpoint),
        {
            "endpoint": endpoint,
            "p256dh": llaves["p256dh"],
            "auth": llaves["auth"],
            "persona": persona,
            "tipos": [tipo for tipo in TIPOS if tipo in (datos.get("tipos") or [])],
        },
    )


def cancelar(endpoint):
    almacenamiento.eliminar_suscripcion(_id_de(endpoint or ""))


def enviar(tipo, titulo, cuerpo, *, para=None, ir="", etiqueta=None):
    """Manda el aviso a los celulares de `para` (o de ambos) que lo tengan
    prendido. Nunca lanza: un aviso que falla no debe tirar lo que se guardó."""
    try:
        suscripciones = [
            {clave: s[clave] for clave in ("pk", "sk", "endpoint", "p256dh", "auth")}
            for s in almacenamiento.listar_suscripciones()
            if tipo in s["tipos"] and para in (None, s["persona"])
        ]
        if not suscripciones:
            return
        mensaje = {"titulo": titulo, "cuerpo": cuerpo, "ir": ir, "etiqueta": etiqueta or tipo}
        _invocar({"accion": "enviar", "suscripciones": suscripciones, "mensaje": mensaje}, "Event")
    except Exception as error:  # noqa: BLE001
        print(f"No se pudo mandar el aviso: {error}")
