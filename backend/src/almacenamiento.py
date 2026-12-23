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
        # Lectura consistente: la app borra de su copia local lo que no venga
        # aquí, así que algo recién subido no puede faltar en la respuesta.
        parametros = {"KeyConditionExpression": condicion, "ConsistentRead": True}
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


def _items_por_id(prefijo, id_item):
    """Para lo que lleva la fecha en la sk: con el puro id no se sabe la llave."""
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with(prefijo)
    return _consultar_todo(condicion, filtro=Attr("id").eq(id_item))


def _borrar_items(items):
    for item in items:
        _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": item["sk"]})


def obtener_movimiento(id_movimiento):
    items = _items_por_id("MOV#", id_movimiento)
    return _quitar_claves(items[0]) if items else None


def guardar_movimiento(movimiento):
    """Crea o edita. La fecha es parte de la sk, así que al cambiarla el item
    queda en otra llave: primero se escribe el nuevo y luego se quita el
    anterior, para no perder el movimiento si algo falla a la mitad."""
    sk = f"MOV#{movimiento['fecha']}#{movimiento['id']}"
    anteriores = _items_por_id("MOV#", movimiento["id"])
    item = {"pk": PK_PAREJA, "sk": sk, "entidad": "movimiento", **movimiento}
    _tabla.put_item(Item=_a_decimal(item))
    _borrar_items(anterior for anterior in anteriores if anterior["sk"] != sk)


def guardar_reaccion(id_movimiento, persona, reaccion):
    """Pone (o quita, con None) la reacción de una persona sin tocar lo demás.
    Devuelve False si el movimiento ya no existe."""
    items = _items_por_id("MOV#", id_movimiento)
    if not items:
        return False
    llave = {"pk": PK_PAREJA, "sk": items[0]["sk"]}
    reacciones = {**(items[0].get("reacciones") or {})}
    reacciones.pop(persona, None)
    if reaccion:
        reacciones[persona] = reaccion
    _tabla.update_item(
        Key=llave,
        UpdateExpression="SET reacciones = :r",
        ExpressionAttributeValues={":r": _a_decimal(reacciones)},
        ConditionExpression="attribute_exists(pk)",
    )
    return True


def listar_movimientos(desde=None, hasta=None):
    if desde and hasta:
        condicion = Key("pk").eq(PK_PAREJA) & Key("sk").between(f"MOV#{desde}", f"MOV#{hasta}~")
    else:
        condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("MOV#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def eliminar_movimiento(id_movimiento):
    items = _items_por_id("MOV#", id_movimiento)
    _borrar_items(items)
    return bool(items)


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


def eliminar_congelado(id_congelado):
    items = _items_por_id("CONG#", id_congelado)
    _borrar_items(items)
    return bool(items)


def obtener_config():
    respuesta = _tabla.get_item(Key={"pk": PK_PAREJA, "sk": "CONFIG"}, ConsistentRead=True)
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


# ---- Deseos: cosas, citas y viajes ----


def guardar_deseo(deseo):
    item = {"pk": PK_PAREJA, "sk": f"DESEO#{deseo['id']}", "entidad": "deseo", **deseo}
    _tabla.put_item(Item=_a_decimal(item))


def listar_deseos():
    condicion = Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("DESEO#")
    return [_quitar_claves(item) for item in _consultar_todo(condicion)]


def eliminar_deseo(id_deseo):
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": f"DESEO#{id_deseo}"})


# ---- Avisos: un item por celular suscrito ----


def guardar_suscripcion(id_suscripcion, suscripcion):
    item = {"pk": PK_PAREJA, "sk": f"AVISO#{id_suscripcion}", "entidad": "suscripcion", **suscripcion}
    _tabla.put_item(Item=item)


def listar_suscripciones():
    """Con pk y sk: quien envía los avisos los usa para borrar las caducadas."""
    return _consultar_todo(Key("pk").eq(PK_PAREJA) & Key("sk").begins_with("AVISO#"))


def eliminar_suscripcion(id_suscripcion):
    _tabla.delete_item(Key={"pk": PK_PAREJA, "sk": f"AVISO#{id_suscripcion}"})
