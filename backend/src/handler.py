"""Lambda único con router interno — una función atiende todas las rutas
de la API (POST/GET /movimientos, /congelados, /resumen, /config,
/export.csv). Mantiene el deploy simple: una sola integración en API
Gateway, sin duplicar boilerplate entre funciones para una app de 2
usuarios.
"""

import csv
import io
import json
import uuid
from datetime import date, datetime, timedelta, timezone

import almacenamiento
import avisos
import calculos
import fotos
import recibos

CONFIG_POR_DEFECTO = {
    "ingresoMau": 0,
    "ingresoDaya": 0,
    "reglaPresupuesto": {
        "Renta": 32,
        "Servicios": 8,
        "Comida": 20,
        "Transporte": 7,
        "Salidas": 8,
        "Ahorro/patrimonio": 15,
        "Fondo de emergencia": 5,
        "Personal/Imprevistos": 5,
    },
    "metasCajitas": {
        "Colchón mudanza": 0,
        "Fondo de emergencia": 0,
        "Muebles/equipo depa": 0,
    },
    "semanasParaMudanza": 0,
}


def _respuesta(codigo, cuerpo, content_type="application/json; charset=utf-8"):
    if content_type == "application/json; charset=utf-8":
        cuerpo = json.dumps(cuerpo, ensure_ascii=False)
    return {
        "statusCode": codigo,
        "headers": {"Content-Type": content_type},
        "body": cuerpo,
    }


def _error(codigo, mensaje):
    return _respuesta(codigo, {"error": mensaje})


def _cuerpo_json(event):
    crudo = event.get("body") or "{}"
    try:
        return json.loads(crudo)
    except json.JSONDecodeError as error:
        raise ValueError(f"JSON inválido: {error}") from error


def _usuario_actual(event):
    claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    return claims.get("username") or claims.get("cognito:username") or "desconocido"


def _persona_actual(event):
    return "Daya" if _usuario_actual(event).lower() == "daya" else "Mau"


def _la_otra(persona):
    return "Mau" if persona == "Daya" else "Daya"


class Prohibido(Exception):
    """Algo que esta persona todavía no puede ver ni tocar (una sorpresa)."""


# Centro de México: UTC-6 fijo desde que se quitó el horario de verano (2022).
_ZONA_MEXICO = timezone(timedelta(hours=-6))


def _hoy_iso():
    """Fecha de hoy en México. En UTC, después de las 6 pm ya sería mañana."""
    return datetime.now(_ZONA_MEXICO).date().isoformat()


def _pesos(centavos):
    return f"${centavos / 100:,.0f}"


def _mes_actual_iso():
    return _hoy_iso()[:7]


def _validar_campos(datos, campos_requeridos):
    faltantes = [campo for campo in campos_requeridos if datos.get(campo) in (None, "")]
    if faltantes:
        raise ValueError(f"Faltan campos requeridos: {', '.join(faltantes)}")


# ---- Sorpresas: hasta su fecha, quien no la creó solo ve el monto ----


def _es_secreto(movimiento, event):
    hasta = movimiento.get("sorpresaHasta")
    es_mio = movimiento["creadoPor"].lower() == _usuario_actual(event).lower()
    return bool(hasta) and hasta > _hoy_iso() and not es_mio


def _taparlo(movimiento):
    # Con el monto sí, para que a los dos les cuadren las cuentas del mes.
    visibles = ("id", "fecha", "tipo", "quien", "monto", "creadoPor", "creadoEn", "sorpresaHasta")
    return {**{campo: movimiento[campo] for campo in visibles}, "categoria": "Sorpresa", "oculto": True}


def _movimientos_visibles(event, desde=None, hasta=None):
    movimientos = almacenamiento.listar_movimientos(desde, hasta)
    return [_taparlo(mov) if _es_secreto(mov, event) else mov for mov in movimientos]


def _nombre_en_config(config, lista, id_buscado):
    """El nombre actual de una categoría o cajita: al renombrarla, los
    movimientos conservan el id con el que se crearon."""
    return next((c["nombre"] for c in config.get(lista) or [] if c["id"] == id_buscado), id_buscado)


def _fecha_opcional(valor):
    return date.fromisoformat(valor).isoformat() if valor else None


def _avisar_movimiento(event, movimiento, capturado_en):
    # Sin aviso si se capturó hace más de un día (se quedó sin red, o es un
    # "Deshacer" de algo viejo): ya no es noticia.
    if capturado_en and datetime.fromisoformat(capturado_en) < datetime.now(timezone.utc) - timedelta(days=1):
        return
    persona = _persona_actual(event)
    if movimiento["sorpresaHasta"]:
        titulo, cuerpo = f"{persona} te tiene una sorpresa", "Se abre sola cuando llegue el día."
    else:
        categoria = _nombre_en_config(_obtener_config_actual(), "categorias", movimiento["categoria"])
        verbo = "gastó" if movimiento["tipo"] == "Egreso" else "recibió"
        titulo, cuerpo = f"{persona} {verbo} {_pesos(movimiento['monto'])}", movimiento["nota"] or categoria
    avisos.enviar("actividad", titulo, cuerpo, para=_la_otra(persona), ir="movimientos", etiqueta=movimiento["id"])


def _crear_movimiento(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["fecha", "tipo", "categoria", "quien", "monto"])

    # Respeta el id que ya trae el cliente (se generó offline, antes de
    # sincronizar) — si el backend generara uno nuevo, la próxima bajada
    # crearía un duplicado en vez de reconocerlo como el mismo movimiento.
    # Si el id ya existe, es una edición: conserva quién lo creó y cuándo.
    anterior = almacenamiento.obtener_movimiento(datos["id"]) if datos.get("id") else None
    if anterior and _es_secreto(anterior, event):
        raise Prohibido("Es una sorpresa")
    capturado_en = datos.get("creadoEn")
    movimiento = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "fecha": datos["fecha"],
        "tipo": datos["tipo"],
        "categoria": datos["categoria"],
        "quien": datos["quien"],
        "monto": int(datos["monto"]),
        "nota": datos.get("nota"),
        "creadoPor": anterior["creadoPor"] if anterior else _usuario_actual(event),
        "creadoEn": anterior["creadoEn"] if anterior else datetime.now(timezone.utc).isoformat(),
        "sorpresaHasta": _fecha_opcional(datos.get("sorpresaHasta")),
        "foto": datos.get("foto"),
        # Las reacciones tienen su propia ruta: aquí solo se conservan. Si el
        # movimiento no existe es un "Deshacer" y se regresan las que traía.
        "reacciones": (anterior or datos).get("reacciones") or {},
    }
    almacenamiento.guardar_movimiento(movimiento)
    if not anterior:
        _avisar_movimiento(event, movimiento, capturado_en)
    return _respuesta(201, movimiento)


def _listar_movimientos(event):
    parametros = event.get("queryStringParameters") or {}
    return _respuesta(200, _movimientos_visibles(event, parametros.get("desde"), parametros.get("hasta")))


def _eliminar_movimiento(event):
    id_movimiento = (event.get("pathParameters") or {}).get("id")
    if not id_movimiento:
        return _error(400, "Falta el id del movimiento")
    anterior = almacenamiento.obtener_movimiento(id_movimiento)
    if anterior and _es_secreto(anterior, event):
        raise Prohibido("Es una sorpresa")
    eliminado = almacenamiento.eliminar_movimiento(id_movimiento)
    if not eliminado:
        return _error(404, "Movimiento no encontrado")
    return _respuesta(204, "")


def _reaccionar(event):
    id_movimiento = (event.get("pathParameters") or {}).get("id")
    movimiento = almacenamiento.obtener_movimiento(id_movimiento)
    if not movimiento:
        return _error(404, "Movimiento no encontrado")
    if _es_secreto(movimiento, event):
        raise Prohibido("Es una sorpresa")

    datos = _cuerpo_json(event)
    emoji = str(datos.get("emoji") or "")[:16]
    texto = str(datos.get("texto") or "").strip()[:140]
    reaccion = {"emoji": emoji, "texto": texto} if emoji or texto else None
    persona = _persona_actual(event)
    if not almacenamiento.guardar_reaccion(id_movimiento, persona, reaccion):
        return _error(404, "Movimiento no encontrado")
    if reaccion:
        de_que = movimiento.get("nota") or _nombre_en_config(
            _obtener_config_actual(), "categorias", movimiento["categoria"]
        )
        avisos.enviar(
            "actividad",
            f"{persona} {emoji}".strip(),
            f"{texto} ({de_que})" if texto else f"Reaccionó a {de_que}",
            para=_la_otra(persona),
            ir="movimientos",
            etiqueta=f"reaccion-{id_movimiento}",
        )
    return _respuesta(200, reaccion or {})


def _crear_congelado(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["fecha", "cajita", "quien", "monto"])

    congelado = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "fecha": datos["fecha"],
        "cajita": datos["cajita"],
        "quien": datos["quien"],
        "monto": int(datos["monto"]),
        "nota": datos.get("nota"),
    }
    almacenamiento.crear_congelado(congelado)
    persona = _persona_actual(event)
    avisos.enviar(
        "actividad",
        f"{persona} {'guardó' if congelado['monto'] > 0 else 'sacó'} {_pesos(abs(congelado['monto']))}",
        _nombre_en_config(_obtener_config_actual(), "cajitas", congelado["cajita"]),
        para=_la_otra(persona),
        ir="metas",
        etiqueta=congelado["id"],
    )
    return _respuesta(201, congelado)


def _eliminar_congelado(event):
    if not almacenamiento.eliminar_congelado((event.get("pathParameters") or {}).get("id")):
        return _error(404, "Depósito no encontrado")
    return _respuesta(204, "")


def _listar_congelados(_event):
    return _respuesta(200, almacenamiento.listar_congelados())


def _obtener_config_actual():
    return almacenamiento.obtener_config() or CONFIG_POR_DEFECTO


def _obtener_config(_event):
    return _respuesta(200, _obtener_config_actual())


def _guardar_config(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["ingresoMau", "ingresoDaya", "reglaPresupuesto", "metasCajitas", "semanasParaMudanza"])
    # Un celular con la versión anterior en caché no manda las categorías ni
    # las cajitas personalizadas: lo que no venga se queda como estaba.
    config = {**(almacenamiento.obtener_config() or {}), **datos}
    almacenamiento.guardar_config(config)
    return _respuesta(200, config)


def _resumen(event):
    parametros = event.get("queryStringParameters") or {}
    mes = parametros.get("mes") or _mes_actual_iso()

    config = _obtener_config_actual()
    movimientos = _movimientos_visibles(event)
    congelados = almacenamiento.listar_congelados()

    total_ingresos = calculos.sumar_monto_por_tipo(movimientos, "Ingreso")
    total_congelado = calculos.sumar_congelado_total(congelados)
    gasto_renta = calculos.sumar_monto_por_categoria(movimientos, "Renta")
    ahorrado_colchon = calculos.sumar_congelado_por_cajita(congelados, "Colchón mudanza")
    meta_colchon = config["metasCajitas"].get("Colchón mudanza", 0)
    burn_rate = calculos.calcular_burn_rate(movimientos)
    runway = calculos.calcular_runway(total_congelado, burn_rate)

    resumen = {
        "mes": mes,
        "kpis": {
            "burnRate": burn_rate,
            "runway": None if runway == float("inf") else runway,
            "avanceColchon": calculos.calcular_avance_cajita(ahorrado_colchon, meta_colchon),
            "tasaAhorro": calculos.calcular_tasa_ahorro(total_congelado, total_ingresos),
            "rentaSobreIngreso": calculos.calcular_renta_sobre_ingreso(gasto_renta, total_ingresos),
            "ritmoSemanalColchon": calculos.calcular_ritmo_semanal_cajita(
                meta_colchon, ahorrado_colchon, config["semanasParaMudanza"]
            ),
            "balance": calculos.calcular_balance(movimientos),
            "cumplimientoPresupuesto": calculos.calcular_cumplimiento_presupuesto(movimientos, config, mes),
        },
        "realVsPlan": calculos.calcular_real_vs_plan(movimientos, config, mes),
        "aportePorPersona": calculos.calcular_aporte_por_persona(movimientos, config, mes),
    }
    return _respuesta(200, resumen)


def _crear_servicio(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["nombre", "categoria", "montoEstimado", "diaDePago"])
    servicio = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "nombre": datos["nombre"],
        "categoria": datos["categoria"],
        "montoEstimado": int(datos["montoEstimado"]),
        "diaDePago": int(datos["diaDePago"]),
    }
    almacenamiento.crear_servicio(servicio)
    return _respuesta(201, servicio)


def _listar_servicios(_event):
    return _respuesta(200, almacenamiento.listar_servicios())


def _eliminar_servicio(event):
    id_servicio = (event.get("pathParameters") or {}).get("id")
    if not id_servicio:
        return _error(400, "Falta el id del servicio")
    almacenamiento.eliminar_servicio(id_servicio)
    return _respuesta(204, "")


def _crear_articulo(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["nombre", "precioEstimado"])
    articulo = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "nombre": datos["nombre"],
        "precioEstimado": int(datos["precioEstimado"]),
        "activo": bool(datos.get("activo", True)),
    }
    # Upsert: si el id ya existe, esto actualiza el artículo (así se
    # refresca precioEstimado tras cada compra real, sin una ruta aparte).
    es_nuevo = all(existente["id"] != articulo["id"] for existente in almacenamiento.listar_articulos())
    almacenamiento.crear_articulo(articulo)
    if es_nuevo:
        persona = _persona_actual(event)
        avisos.enviar("actividad", f"{persona} agregó al súper", articulo["nombre"], para=_la_otra(persona), ir="super")
    return _respuesta(201, articulo)


def _listar_articulos(_event):
    return _respuesta(200, almacenamiento.listar_articulos())


def _eliminar_articulo(event):
    id_articulo = (event.get("pathParameters") or {}).get("id")
    if not id_articulo:
        return _error(400, "Falta el id del artículo")
    almacenamiento.eliminar_articulo(id_articulo)
    return _respuesta(204, "")


def _listar_compras(_event):
    return _respuesta(200, almacenamiento.listar_registros_compra())


def _obtener_sesion_compra(_event):
    return _respuesta(200, almacenamiento.obtener_sesion_compra())


def _actualizar_item_sesion_compra(event):
    articulo_id = (event.get("pathParameters") or {}).get("articuloId")
    if not articulo_id:
        return _error(400, "Falta articuloId")
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["precio"])
    valor = {
        "comprado": bool(datos.get("comprado", True)),
        "precio": int(datos["precio"]),
        "nombre": datos.get("nombre", ""),
        "quien": _usuario_actual(event),
    }
    almacenamiento.actualizar_item_sesion_compra(articulo_id, valor)
    return _respuesta(200, valor)


def _terminar_sesion_compra(event):
    # El celular manda su fecha local; si no viene (versión vieja de la app en
    # caché), se usa la de México.
    fecha = _cuerpo_json(event).get("fecha") or _hoy_iso()
    date.fromisoformat(fecha)  # ValueError -> 400

    sesion = almacenamiento.obtener_sesion_compra()
    items = sesion.get("items", {})

    total = 0
    comprados = 0
    for articulo_id, datos in items.items():
        if not datos.get("comprado"):
            continue
        precio = int(datos.get("precio", 0))
        if precio <= 0:
            continue
        nombre = datos.get("nombre") or "Artículo"

        almacenamiento.crear_registro_compra(
            {
                "id": str(uuid.uuid4()),
                "articuloId": articulo_id,
                "articuloNombre": nombre,
                "fecha": fecha,
                "precio": precio,
                "cantidad": 1,
            }
        )
        almacenamiento.crear_articulo({"id": articulo_id, "nombre": nombre, "precioEstimado": precio, "activo": True})
        total += precio
        comprados += 1

    if total > 0:
        almacenamiento.guardar_movimiento(
            {
                "id": str(uuid.uuid4()),
                "fecha": fecha,
                "tipo": "Egreso",
                "categoria": "Comida",
                "quien": "Ambos",
                "monto": total,
                "nota": f"Súper ({comprados} artículos)",
                "creadoPor": _usuario_actual(event),
                "creadoEn": datetime.now(timezone.utc).isoformat(),
            }
        )

        persona = _persona_actual(event)
        avisos.enviar(
            "actividad", f"{persona} terminó el súper", f"Fueron {_pesos(total)}", para=_la_otra(persona), ir="movimientos"
        )

    almacenamiento.terminar_sesion_compra()
    return _respuesta(200, {"total": total, "comprados": comprados})


# ---- Deseos ----


def _guardar_deseo(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["nombre", "tipo"])
    if datos["tipo"] not in ("cosa", "cita", "viaje"):
        raise ValueError("Tipo de deseo inválido")
    deseo = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "nombre": datos["nombre"],
        "tipo": datos["tipo"],
        "monto": int(datos.get("monto") or 0),
        "nota": datos.get("nota"),
        "enlace": datos.get("enlace"),
        "fecha": _fecha_opcional(datos.get("fecha")),
        "foto": datos.get("foto"),
        "cumplido": _fecha_opcional(datos.get("cumplido")),
        "creadoPor": datos.get("creadoPor") or _persona_actual(event),
        "creadoEn": datos.get("creadoEn") or datetime.now(timezone.utc).isoformat(),
    }
    es_nuevo = all(existente["id"] != deseo["id"] for existente in almacenamiento.listar_deseos())
    almacenamiento.guardar_deseo(deseo)
    if es_nuevo:
        persona = _persona_actual(event)
        avisos.enviar("actividad", f"{persona} agregó un deseo", deseo["nombre"], para=_la_otra(persona), ir="deseos")
    return _respuesta(201, deseo)


def _listar_deseos(_event):
    return _respuesta(200, almacenamiento.listar_deseos())


def _eliminar_deseo(event):
    almacenamiento.eliminar_deseo((event.get("pathParameters") or {}).get("id"))
    return _respuesta(204, "")


# ---- Fotos y tickets ----


def _guardar_foto(event):
    fotos.guardar((event.get("pathParameters") or {}).get("id"), _cuerpo_json(event).get("imagen"))
    return _respuesta(204, "")


def _obtener_foto(event):
    imagen = fotos.obtener((event.get("pathParameters") or {}).get("id"))
    if imagen is None:
        return _error(404, "Foto no encontrada")
    return _respuesta(200, {"imagen": imagen})


def _leer_ticket(event):
    return _respuesta(200, fotos.leer_ticket(_cuerpo_json(event).get("imagen"), date.fromisoformat(_hoy_iso())))


# ---- Avisos ----


def _llave_de_avisos(_event):
    return _respuesta(200, {"llave": avisos.llave_publica()})


def _suscribir(event):
    avisos.suscribir(_persona_actual(event), _cuerpo_json(event))
    return _respuesta(204, "")


def _cancelar_suscripcion(event):
    avisos.cancelar(_cuerpo_json(event).get("endpoint"))
    return _respuesta(204, "")


_MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()


def _tarea_diaria():
    """La dispara EventBridge cada mañana (ver infra/nidito_stack.py)."""
    hoy = date.fromisoformat(_hoy_iso())
    movimientos = almacenamiento.listar_movimientos()
    servicios = almacenamiento.listar_servicios()

    for dias, cuando in ((0, "hoy"), (1, "mañana")):
        for servicio in recibos.por_vencer(servicios, movimientos, hoy, dias):
            avisos.enviar(
                "recibos",
                f"{servicio['nombre']} vence {cuando}",
                f"Son {_pesos(servicio['montoEstimado'])} aprox.",
                ir="recibos",
                etiqueta=f"recibo-{servicio['id']}",
            )

    for mov in movimientos:
        if mov.get("sorpresaHasta") == hoy.isoformat():
            quien = "Daya" if mov["creadoPor"].lower() == "daya" else "Mau"
            avisos.enviar(
                "actividad",
                "Ya puedes ver tu sorpresa",
                f"{quien} la tenía guardada para hoy.",
                para=_la_otra(quien),
                ir="movimientos",
                etiqueta=mov["id"],
            )

    if hoy.day == 1:
        mes_pasado = (hoy - timedelta(days=1)).isoformat()[:7]
        if any(calculos.obtener_mes_iso(mov["fecha"]) == mes_pasado for mov in movimientos):
            nombre = _MESES[int(mes_pasado[5:]) - 1]
            avisos.enviar("resumen", f"Ya está su resumen de {nombre}", "Véanlo juntos.", ir="wrapped")

    config = _obtener_config_actual()
    con_foto = [*movimientos, *almacenamiento.listar_deseos(), *(config.get("cajitas") or [])]
    fotos.borrar_huerfanas({cosa["foto"] for cosa in con_foto if cosa.get("foto")})


def _exportar_csv(event):
    movimientos = _movimientos_visibles(event)
    config = _obtener_config_actual()
    salida = io.StringIO()
    escritor = csv.writer(salida)
    escritor.writerow(["Fecha", "Mes", "Tipo", "Categoría", "Quién", "Monto", "Nota"])
    for mov in sorted(movimientos, key=lambda m: m["fecha"]):
        escritor.writerow(
            [
                mov["fecha"],
                calculos.obtener_mes_iso(mov["fecha"]),
                mov["tipo"],
                _nombre_en_config(config, "categorias", mov["categoria"]),
                mov["quien"],
                f"{mov['monto'] / 100:.2f}",
                mov.get("nota") or "",
            ]
        )
    return _respuesta(
        200,
        salida.getvalue(),
        content_type="text/csv; charset=utf-8",
    )


_RUTAS = {
    "POST /movimientos": _crear_movimiento,
    "GET /movimientos": _listar_movimientos,
    "DELETE /movimientos/{id}": _eliminar_movimiento,
    "PUT /movimientos/{id}/reaccion": _reaccionar,
    "POST /congelados": _crear_congelado,
    "GET /congelados": _listar_congelados,
    "DELETE /congelados/{id}": _eliminar_congelado,
    "GET /resumen": _resumen,
    "GET /config": _obtener_config,
    "PUT /config": _guardar_config,
    "GET /export.csv": _exportar_csv,
    "POST /servicios": _crear_servicio,
    "GET /servicios": _listar_servicios,
    "DELETE /servicios/{id}": _eliminar_servicio,
    "POST /articulos": _crear_articulo,
    "GET /articulos": _listar_articulos,
    "DELETE /articulos/{id}": _eliminar_articulo,
    "GET /compras": _listar_compras,
    "GET /sesion-compra": _obtener_sesion_compra,
    "PUT /sesion-compra/items/{articuloId}": _actualizar_item_sesion_compra,
    "POST /sesion-compra/terminar": _terminar_sesion_compra,
    "POST /deseos": _guardar_deseo,
    "GET /deseos": _listar_deseos,
    "DELETE /deseos/{id}": _eliminar_deseo,
    "PUT /fotos/{id}": _guardar_foto,
    "GET /fotos/{id}": _obtener_foto,
    "POST /tickets/leer": _leer_ticket,
    "GET /avisos/llave": _llave_de_avisos,
    "POST /avisos/suscripcion": _suscribir,
    "DELETE /avisos/suscripcion": _cancelar_suscripcion,
}


def manejar(event, _context):
    # Esta forma solo la puede mandar EventBridge: lo que llega por la API
    # siempre viene envuelto por API Gateway, con routeKey.
    if event.get("tarea") == "diaria":
        return _tarea_diaria()

    ruta = event.get("routeKey", "")
    controlador = _RUTAS.get(ruta)
    if controlador is None:
        return _error(404, "Ruta no encontrada")

    try:
        return controlador(event)
    except Prohibido as error:
        return _error(403, str(error))
    except ValueError as error:
        return _error(400, str(error))
    except Exception as error:  # noqa: BLE001 — respuesta controlada, no exponer traza al cliente
        return _error(500, f"Error interno: {error}")
