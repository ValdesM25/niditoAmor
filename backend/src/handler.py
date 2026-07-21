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
from datetime import datetime, timezone

import almacenamiento
import calculos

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


def _mes_actual_iso():
    return datetime.now(timezone.utc).date().isoformat()[:7]


def _validar_campos(datos, campos_requeridos):
    faltantes = [campo for campo in campos_requeridos if datos.get(campo) in (None, "")]
    if faltantes:
        raise ValueError(f"Faltan campos requeridos: {', '.join(faltantes)}")


def _crear_movimiento(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["fecha", "tipo", "categoria", "quien", "monto"])

    # Respeta el id que ya trae el cliente (se generó offline, antes de
    # sincronizar) — si el backend generara uno nuevo, la próxima bajada
    # crearía un duplicado en vez de reconocerlo como el mismo movimiento.
    movimiento = {
        "id": datos.get("id") or str(uuid.uuid4()),
        "fecha": datos["fecha"],
        "tipo": datos["tipo"],
        "categoria": datos["categoria"],
        "quien": datos["quien"],
        "monto": int(datos["monto"]),
        "nota": datos.get("nota"),
        "creadoPor": _usuario_actual(event),
        "creadoEn": datetime.now(timezone.utc).isoformat(),
    }
    almacenamiento.crear_movimiento(movimiento)
    return _respuesta(201, movimiento)


def _listar_movimientos(event):
    parametros = event.get("queryStringParameters") or {}
    movimientos = almacenamiento.listar_movimientos(parametros.get("desde"), parametros.get("hasta"))
    return _respuesta(200, movimientos)


def _eliminar_movimiento(event):
    id_movimiento = (event.get("pathParameters") or {}).get("id")
    if not id_movimiento:
        return _error(400, "Falta el id del movimiento")
    eliminado = almacenamiento.eliminar_movimiento(id_movimiento)
    if not eliminado:
        return _error(404, "Movimiento no encontrado")
    return _respuesta(204, "")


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
    return _respuesta(201, congelado)


def _listar_congelados(_event):
    return _respuesta(200, almacenamiento.listar_congelados())


def _obtener_config_actual():
    return almacenamiento.obtener_config() or CONFIG_POR_DEFECTO


def _obtener_config(_event):
    return _respuesta(200, _obtener_config_actual())


def _guardar_config(event):
    datos = _cuerpo_json(event)
    _validar_campos(datos, ["ingresoMau", "ingresoDaya", "reglaPresupuesto", "metasCajitas", "semanasParaMudanza"])
    almacenamiento.guardar_config(datos)
    return _respuesta(200, datos)


def _resumen(event):
    parametros = event.get("queryStringParameters") or {}
    mes = parametros.get("mes") or _mes_actual_iso()

    config = _obtener_config_actual()
    movimientos = almacenamiento.listar_movimientos()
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
    almacenamiento.crear_articulo(articulo)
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
    sesion = almacenamiento.obtener_sesion_compra()
    items = sesion.get("items", {})
    fecha = datetime.now(timezone.utc).date().isoformat()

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
        almacenamiento.crear_movimiento(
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

    almacenamiento.terminar_sesion_compra()
    return _respuesta(200, {"total": total, "comprados": comprados})


def _exportar_csv(_event):
    movimientos = almacenamiento.listar_movimientos()
    salida = io.StringIO()
    escritor = csv.writer(salida)
    escritor.writerow(["Fecha", "Mes", "Tipo", "Categoría", "Quién", "Monto", "Nota"])
    for mov in sorted(movimientos, key=lambda m: m["fecha"]):
        escritor.writerow(
            [
                mov["fecha"],
                calculos.obtener_mes_iso(mov["fecha"]),
                mov["tipo"],
                mov["categoria"],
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
    "POST /congelados": _crear_congelado,
    "GET /congelados": _listar_congelados,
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
}


def manejar(event, _context):
    ruta = event.get("routeKey", "")
    controlador = _RUTAS.get(ruta)
    if controlador is None:
        return _error(404, "Ruta no encontrada")

    try:
        return controlador(event)
    except ValueError as error:
        return _error(400, str(error))
    except Exception as error:  # noqa: BLE001 — respuesta controlada, no exponer traza al cliente
        return _error(500, f"Error interno: {error}")
