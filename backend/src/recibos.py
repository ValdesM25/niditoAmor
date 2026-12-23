"""Cuándo vence cada recibo y si ya está pagado. Misma regla que
frontend/src/utilidades/recibos.ts."""

import calendar
from datetime import date, timedelta

DIAS_DE_ANTICIPO = 20


def _fecha_de_pago(anio, mes, dia_de_pago):
    return date(anio, mes, min(dia_de_pago, calendar.monthrange(anio, mes)[1]))


def proximo_pago(dia_de_pago, hoy):
    objetivo = _fecha_de_pago(hoy.year, hoy.month, dia_de_pago)
    if objetivo < hoy:
        siguiente = hoy.replace(day=1) + timedelta(days=32)
        objetivo = _fecha_de_pago(siguiente.year, siguiente.month, dia_de_pago)
    return objetivo


def por_vencer(servicios, movimientos, hoy, dias):
    """Servicios sin pagar que vencen justo dentro de `dias` días."""
    vence = hoy + timedelta(days=dias)
    desde = (vence - timedelta(days=DIAS_DE_ANTICIPO)).isoformat()
    pagados = {mov.get("nota") for mov in movimientos if desde <= mov["fecha"] <= hoy.isoformat()}
    return [
        servicio
        for servicio in servicios
        if proximo_pago(servicio["diaDePago"], hoy) == vence and f"Pago: {servicio['nombre']}" not in pagados
    ]
