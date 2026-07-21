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


# ---- Fase 6: servicios (calendario de pagos) ----


def crear_servicio(servicio):
    item = {"pk": PK_PAREJA, "sk": f"SERVICIO#{servicio['id']}", "entidad": "servicio", **servicio}
    _tabla.put_item(Item=_a_decimal(item))


def listar_servicios():
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("SERVICIO#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def eliminar_servicio(id_servicio):
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": f"SERVICIO#{id_servicio}"})


# ---- Fase 6: lista del súper ----


def crear_articulo(articulo):
    item = {"pk": PK_PAREJA, "sk": f"ARTICULO#{articulo['id']}", "entidad": "articulo", **articulo}
    _tabla.put_item(Item=_a_decimal(item))


def listar_articulos():
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("ARTICULO#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def eliminar_articulo(id_articulo):
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": f"ARTICULO#{id_articulo}"})


def crear_registro_compra(registro):
    item = {
        "pk": PK_PAREJA,
        "sk": f"COMPRA#{registro['fecha']}#{registro['id']}",
        "entidad": "registro_compra",
        **registro,
    }
    _tabla.put_item(Item=_a_decimal(item))


def listar_registros_compra():
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("COMPRA#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


# ---- Fase 6: sesión de compra en vivo ----
# Documento singleton (como Config) que ambos celulares consultan cada pocos
# segundos mientras alguien tiene abierto el "Modo comprando" — así ven casi
# al instante lo que va marcando el otro, sin necesitar WebSockets: con una
# pareja de 2 usuarios, hacer polling cada 3s es más que suficiente y no
# agrega ninguna infraestructura nueva.

SK_SESION_COMPRA = "SESION_COMPRA"


def obtener_sesion_compra():
    respuesta = _tabla.get_item(Key={"pk": PK_PAREJA, "sk": SK_SESION_COMPRA})
    item = respuesta.get("Item")
    return _quitar_claves(item) if item else {"items": {}}


def actualizar_item_sesion_compra(articulo_id, datos):
    """Actualiza el estado de un solo artículo dentro de la sesión, sin pisar
    lo que el otro celular haya escrito para otros artículos. Si la sesión
    no existe todavía, la crea."""
    try:
        _tabla.update_item(
            Key={"pk": PK_PAREJA, "sk": SK_SESION_COMPRA},
            UpdateExpression="SET #items.#id = :valor",
            ExpressionAttributeNames={"#items": "items", "#id": articulo_id},
            ExpressionAttributeValues={":valor": _a_decimal(datos)},
            ConditionExpression="attribute_exists(pk)",
        )
    except _tabla.meta.client.exceptions.ConditionalCheckFailedException:
        _tabla.put_item(
            Item={
                "pk": PK_PAREJA,
                "sk": SK_SESION_COMPRA,
                "entidad": "sesion_compra",
                "items": _a_decimal({articulo_id: datos}),
            }
        )


def terminar_sesion_compra():
    """Borra la sesión activa. Los Movimiento/RegistroCompra/precios ya se
    calcularon y guardaron en el handler antes de llamar a esto."""
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": SK_SESION_COMPRA})
