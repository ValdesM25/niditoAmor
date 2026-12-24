"""Lambda de solo lectura para Remo, el agente que arma el newsletter:
GET /resumen-semanal?desde=YYYY-MM-DD&hasta=YYYY-MM-DD.

Va separada del handler principal por dos razones: su rol de IAM solo puede
leer la tabla, y quien llama no es un usuario de Cognito, sino un agente con un
token propio. Responde únicamente agregados: nada de notas ni de movimientos.
"""

import hmac
import json
import os
from datetime import date, datetime, timedelta, timezone

import almacenamiento
import calculos

MAX_DIAS = 31
MONEDA = "MXN"

# Centro de México: UTC-6 fijo, igual que en handler.py.
_ZONA_MEXICO = timezone(timedelta(hours=-6))


def _hoy_iso():
    return datetime.now(_ZONA_MEXICO).date().isoformat()


def _respuesta(codigo, cuerpo):
    return {
        "statusCode": codigo,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(cuerpo, ensure_ascii=False),
    }


# ---- Entrada: token y fechas ----


def _autorizado(event):
    esperado = os.environ.get("TOKEN_RESUMEN_SEMANAL", "")
    if not esperado:
        return False  # sin token configurado no entra nadie
    # API Gateway manda los nombres de los headers en minúsculas.
    esquema, _, recibido = ((event.get("headers") or {}).get("authorization") or "").partition(" ")
    # En bytes: compare_digest truena con texto que no sea ASCII.
    return esquema.lower() == "bearer" and hmac.compare_digest(recibido.encode(), esperado.encode())


def _leer_fecha(parametros, nombre):
    texto = parametros.get(nombre) or ""
    try:
        fecha = date.fromisoformat(texto)
    except ValueError:
        fecha = None
    # fromisoformat también acepta "20261221" y "2026-W52-1": aquí no.
    if fecha is None or fecha.isoformat() != texto:
        raise ValueError(f"'{nombre}' es obligatorio y va como YYYY-MM-DD")
    return fecha


def _leer_rango(event):
    parametros = event.get("queryStringParameters") or {}
    desde, hasta = _leer_fecha(parametros, "desde"), _leer_fecha(parametros, "hasta")
    if desde > hasta:
        raise ValueError("'desde' no puede ser posterior a 'hasta'")
    if (hasta - desde).days + 1 > MAX_DIAS:
        raise ValueError(f"El rango máximo es de {MAX_DIAS} días")
    return desde, hasta


def _inicio_anterior(desde, hasta):
    """Primer día del rango del mismo largo que termina justo antes de `desde`."""
    try:
        return desde - (hasta - desde) - timedelta(days=1)
    except OverflowError as error:  # antes del año 1
        raise ValueError("'desde' está fuera de rango") from error


# ---- Agregación: funciones puras, sin AWS ----


def _sumar_por(gastos, llave):
    totales = {}
    for gasto in gastos:
        totales[llave(gasto)] = totales.get(llave(gasto), 0) + gasto["monto"]
    return totales


def _por_persona(gastos, config):
    """Lo de "Ambos" se reparte según el ingreso de cada quien, como en el
    resto de la app. Los totales siempre suman el total del rango."""
    if not gastos:
        return []
    totales = {"Mau": 0, "Daya": 0, **_sumar_por(gastos, lambda gasto: gasto["quien"])}
    reparto = calculos.calcular_reparto_proporcional(config.get("ingresoMau", 0), config.get("ingresoDaya", 0))
    # Sin ingresos configurados no hay con qué repartir: "Ambos" se queda aparte.
    if reparto["pct_mau"] + reparto["pct_daya"] > 0:
        compartido = totales.pop("Ambos", 0)
        parte_mau = round(compartido * reparto["pct_mau"])
        totales["Mau"] += parte_mau
        totales["Daya"] += compartido - parte_mau  # la resta evita perder un centavo
    return [{"persona": persona, "total_centavos": total} for persona, total in totales.items()]


def agregar(movimientos, config, desde, hasta, hoy):
    """Arma la respuesta. `movimientos` debe cubrir también el rango anterior;
    todas las fechas son texto ISO, así que se comparan directo."""
    egresos = [mov for mov in movimientos if mov["tipo"] == "Egreso"]
    gastos = [mov for mov in egresos if desde <= mov["fecha"] <= hasta]
    anteriores = [mov for mov in egresos if mov["fecha"] < desde]

    # Los movimientos guardan el id de la categoría, que no cambia al renombrarla.
    nombres = {categoria["id"]: categoria["nombre"] for categoria in config.get("categorias") or []}

    def categoria_de(gasto):
        # El newsletter lo leen los dos: una sorpresa sin abrir va tapada para
        # ambos, con su monto para que cuadren las cuentas.
        if (gasto.get("sorpresaHasta") or "") > hoy:
            return "Sorpresa"
        return nombres.get(gasto["categoria"], gasto["categoria"])

    totales = _sumar_por(gastos, categoria_de)
    cuantos = {}
    for gasto in gastos:
        cuantos[categoria_de(gasto)] = cuantos.get(categoria_de(gasto), 0) + 1
    mayor = max(gastos, key=lambda gasto: gasto["monto"], default=None)

    return {
        "desde": desde,
        "hasta": hasta,
        "moneda": MONEDA,
        "total_centavos": sum(gasto["monto"] for gasto in gastos),
        "total_semana_anterior_centavos": sum(gasto["monto"] for gasto in anteriores),
        "por_categoria": [
            {"categoria": categoria, "total_centavos": total, "movimientos": cuantos[categoria]}
            for categoria, total in sorted(totales.items(), key=lambda par: par[1], reverse=True)
        ],
        "gasto_mas_grande": mayor
        and {"categoria": categoria_de(mayor), "total_centavos": mayor["monto"], "fecha": mayor["fecha"]},
        "por_persona": _por_persona(gastos, config),
    }


# ---- Lambda ----


def manejar(event, _context):
    # Nunca imprimir `event`: trae el header Authorization.
    if not _autorizado(event):
        return _respuesta(401, {"error": "No autorizado"})
    try:
        desde, hasta = _leer_rango(event)
        inicio = _inicio_anterior(desde, hasta)
    except ValueError as error:
        return _respuesta(400, {"error": str(error)})

    try:
        # Una sola consulta: los dos rangos son contiguos.
        movimientos = almacenamiento.listar_movimientos(inicio.isoformat(), hasta.isoformat())
        config = almacenamiento.obtener_config() or {}
        return _respuesta(200, agregar(movimientos, config, desde.isoformat(), hasta.isoformat(), _hoy_iso()))
    except Exception as error:  # noqa: BLE001 — el detalle no sale al cliente
        print(f"Falló el resumen semanal: {type(error).__name__}")
        return _respuesta(500, {"error": "Error interno"})
