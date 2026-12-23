"""Fotos (tickets, cajitas y deseos) en un bucket privado de S3, y lectura de
tickets con Amazon Textract.

Cada foto tiene su propio id y nunca se modifica: cambiarla es subir otra. Lo
que las usa (un movimiento, una cajita o un deseo) solo guarda ese id."""

import base64
import binascii
import os
import re
from datetime import date, datetime, timedelta, timezone

import boto3
from botocore.exceptions import ClientError

# La app las manda ya reducidas; esto solo evita guardar algo que no lo sea.
TAMANO_MAXIMO = 4 * 1024 * 1024
DIAS_DE_GRACIA = 7

_ID_VALIDO = re.compile(r"[0-9a-f-]{36}")

_s3 = boto3.client("s3")
_textract = boto3.client("textract")
_bucket = os.environ["BUCKET_FOTOS"]


def _llave(id_foto):
    if not _ID_VALIDO.fullmatch(id_foto or ""):
        raise ValueError("Id de foto inválido")
    return f"fotos/{id_foto}"


def _decodificar(imagen):
    try:
        contenido = base64.b64decode(imagen or "", validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("La foto no viene en base64") from error
    if not contenido.startswith(b"\xff\xd8\xff"):
        raise ValueError("La foto tiene que ser JPEG")
    if len(contenido) > TAMANO_MAXIMO:
        raise ValueError("La foto es demasiado grande")
    return contenido


def guardar(id_foto, imagen):
    _s3.put_object(Bucket=_bucket, Key=_llave(id_foto), Body=_decodificar(imagen), ContentType="image/jpeg")


def obtener(id_foto):
    try:
        objeto = _s3.get_object(Bucket=_bucket, Key=_llave(id_foto))
    except ClientError as error:
        if error.response["Error"]["Code"] in ("NoSuchKey", "404"):
            return None
        raise
    return base64.b64encode(objeto["Body"].read()).decode()


def borrar_huerfanas(en_uso, ahora=None):
    """Quita las fotos que ya nada usa. Espera unos días para que "Deshacer" y
    lo capturado sin conexión no pierdan la suya."""
    limite = (ahora or datetime.now(timezone.utc)) - timedelta(days=DIAS_DE_GRACIA)
    borradas = 0
    for pagina in _s3.get_paginator("list_objects_v2").paginate(Bucket=_bucket, Prefix="fotos/"):
        for objeto in pagina.get("Contents", []):
            if objeto["LastModified"] < limite and objeto["Key"].removeprefix("fotos/") not in en_uso:
                _s3.delete_object(Bucket=_bucket, Key=objeto["Key"])
                borradas += 1
    return borradas


# ---- Lectura del ticket ----


def interpretar_monto(texto):
    """'$1,234.50', '1.234,50' o 'TOTAL 85' -> centavos, o None."""
    numero = re.search(r"\d[\d.,]*", (texto or "").replace(" ", ""))
    if not numero:
        return None
    crudo = numero.group().rstrip(".,")
    decimales = re.search(r"[.,](\d{1,2})$", crudo)
    entero = re.sub(r"\D", "", crudo[: decimales.start()] if decimales else crudo)
    centavos = decimales.group(1).ljust(2, "0") if decimales else "00"
    return int(entero or 0) * 100 + int(centavos) or None


_MESES = {m: i for i, m in enumerate("ene feb mar abr may jun jul ago sep oct nov dic".split(), 1)}


def interpretar_fecha(texto, hoy):
    """Fecha del ticket en ISO (día primero, como se usa en México), o None si
    no se entiende o no es de los últimos 12 meses."""
    texto = (texto or "").lower()
    if iso := re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", texto):
        anio, mes, dia = map(int, iso.groups())
    elif corta := re.search(r"(\d{1,2})[-/. ]+(\d{1,2}|[a-zé]{3,10})[-/. ]+(\d{4}|\d{2})\b", texto):
        dia, mes, anio = corta.groups()
        mes = int(mes) if mes.isdigit() else _MESES.get(mes[:3], 0)
        dia, anio = int(dia), int(anio) + (2000 if len(anio) == 2 else 0)
    else:
        return None
    try:
        fecha = date(anio, mes, dia)
    except ValueError:
        return None
    return fecha.isoformat() if hoy - timedelta(days=365) <= fecha <= hoy else None


def leer_ticket(imagen, hoy):
    """Total, fecha y lugar del ticket. Lo que no se pudo leer va en None."""
    respuesta = _textract.analyze_expense(Document={"Bytes": _decodificar(imagen)})
    campos = {}
    for documento in respuesta.get("ExpenseDocuments", []):
        for campo in documento.get("SummaryFields", []):
            tipo = campo.get("Type", {}).get("Text")
            valor = campo.get("ValueDetection", {})
            # Puede venir repetido: se queda el que Textract leyó con más seguridad.
            if valor.get("Text") and valor.get("Confidence", 0) > campos.get(tipo, ("", -1))[1]:
                campos[tipo] = (valor["Text"], valor.get("Confidence", 0))

    def texto(tipo):
        return campos.get(tipo, ("", 0))[0]

    lugar = " ".join((texto("VENDOR_NAME") or texto("NAME")).split())
    return {
        "monto": interpretar_monto(texto("TOTAL") or texto("AMOUNT_DUE")),
        "fecha": interpretar_fecha(texto("INVOICE_RECEIPT_DATE"), hoy),
        "lugar": lugar[:60] or None,
    }
