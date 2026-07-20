"""Capa de acceso a DynamoDB — tabla single-table, PK fija "PAREJA#nidito".

Access patterns (ver también infra/README.md):
- movimientos por rango de fechas: query con sk BETWEEN "MOV#<desde>" y
  "MOV#<hasta>~" (o begins_with "MOV#" si no se filtra por fecha).
- congelados por cajita: se traen todos (begins_with "CONG#") y se filtra
  en Python — el volumen de datos de una pareja no justifica un GSI.
- config: get_item directo con sk="CONFIG" (singleton).
"""

import os
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Attr, Key

PK_PAREJA = "PAREJA#nidito"

_dynamodb = boto3.resource("dynamodb")
_tabla = _dynamodb.Table(os.environ["TABLA_NOMBRE"])


def _a_decimal(valor):
    """DynamoDB no acepta floats nativos de Python — solo Decimal."""
    if isinstance(valor, float):
        return Decimal(str(valor))
    if isinstance(valor, dict):
        return {clave: _a_decimal(v) for clave, v in valor.items()}
    if isinstance(valor, list):
        return [_a_decimal(v) for v in valor]
    return valor


def _desde_decimal(valor):
    if isinstance(valor, Decimal):
        return int(valor) if valor % 1 == 0 else float(valor)
    if isinstance(valor, dict):
        return {clave: _desde_decimal(v) for clave, v in valor.items()}
    if isinstance(valor, list):
        return [_desde_decimal(v) for v in valor]
    return valor


def _quitar_claves(item):
    """Quita pk/sk/entidad (detalles de almacenamiento) antes de devolver al cliente."""
    limpio = {clave: valor for clave, valor in item.items() if clave not in ("pk", "sk", "entidad")}
    return _desde_decimal(limpio)


def _consultar_todo(condicion, filtro=None):
    items = []
    ultima_clave = None
    while True:
        parametros = {"KeyConditionExpression": condicion}
        if filtro is not None:
            parametros["FilterExpression"] = filtro
        if ultima_clave:
            parametros["ExclusiveStartKey"] = ultima_clave
        respuesta = _tabla.query(**parametros)
        items.extend(respuesta.get("Items", []))
        ultima_clave = respuesta.get("LastEvaluatedKey")
        if not ultima_clave:
            break
    return items


def crear_movimiento(movimiento):
    item = {
        "pk": PK_PAREJA,
        "sk": f"MOV#{movimiento['fecha']}#{movimiento['id']}",
        "entidad": "movimiento",
        **movimiento,
    }
    _tabla.put_item(Item=_a_decimal(item))


def listar_movimientos(desde=None, hasta=None):
    if desde and hasta:
        condicion = Key("pk").eq(PK_PAREJA) & Key("sk").between(f"MOV#{desde}", f"MOV#{hasta}~")
    else:
        condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("MOV#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def eliminar_movimiento(id_movimiento):
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("MOV#")
    items = _consultar_todo(condicion, filtro=Attr("id").eq(id_movimiento))
    if not items:
        return False
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": items[0]["sk"]})
    return True


def crear_congelado(congelado):
    item = {
        "pk": PK_PAREJA,
        "sk": f"CONG#{congelado['fecha']}#{congelado['id']}",
        "entidad": "congelado",
        **congelado,
    }
    _tabla.put_item(Item=_a_decimal(item))


def listar_congelados():
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("CONG#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def obtener_config():
    respuesta = _tabla.get_item(Key={"pk": PK_PAREJA, "sk": "CONFIG"})
    item = respuesta.get("Item")
    return _quitar_claves(item) if item else None


def guardar_config(config):
    item = {"pk": PK_PAREJA, "sk": "CONFIG", "entidad": "config", **config}
    _tabla.put_item(Item=_a_decimal(item))
