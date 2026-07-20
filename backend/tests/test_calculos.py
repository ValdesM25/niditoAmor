import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from calculos import (  # noqa: E402
    calcular_aporte_por_persona,
    calcular_avance_cajita,
    calcular_balance,
    calcular_burn_rate,
    calcular_cumplimiento_presupuesto,
    calcular_presupuesto_categoria,
    calcular_real_vs_plan,
    calcular_renta_sobre_ingreso,
    calcular_reparto_proporcional,
    calcular_ritmo_semanal_cajita,
    calcular_runway,
    calcular_tasa_ahorro,
    sumar_congelado_por_cajita,
    sumar_congelado_total,
    sumar_monto_por_categoria,
    sumar_monto_por_tipo,
)

CONFIG_BASE = {
    "ingresoMau": 12000,
    "ingresoDaya": 7000,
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
        "Colchón mudanza": 20000,
        "Fondo de emergencia": 30000,
        "Muebles/equipo depa": 10000,
    },
    "semanasParaMudanza": 10,
}


def movimiento(**parcial):
    base = {
        "id": "1",
        "fecha": "2026-07-01",
        "tipo": "Egreso",
        "categoria": "Comida",
        "quien": "Mau",
        "monto": 1000,
        "creadoPor": "Mau",
        "creadoEn": "2026-07-01T10:00:00.000Z",
    }
    base.update(parcial)
    return base


def test_reparto_proporcional_no_es_50_50():
    reparto = calcular_reparto_proporcional(12000, 7000)
    assert math.isclose(reparto["pct_mau"], 0.6316, abs_tol=1e-3)
    assert math.isclose(reparto["pct_daya"], 0.3684, abs_tol=1e-3)


def test_reparto_proporcional_sin_ingreso():
    assert calcular_reparto_proporcional(0, 0) == {"pct_mau": 0, "pct_daya": 0}


def test_presupuesto_categoria():
    assert calcular_presupuesto_categoria(20, 19000) == 3800


def test_real_vs_plan_en_plan():
    movimientos = [movimiento(categoria="Comida", monto=3000, fecha="2026-07-05")]
    resultado = calcular_real_vs_plan(movimientos, CONFIG_BASE, "2026-07")
    comida = next(f for f in resultado if f["categoria"] == "Comida")
    assert comida["estado"] == "En plan"


def test_real_vs_plan_excedido():
    movimientos = [movimiento(categoria="Comida", monto=500000, fecha="2026-07-05")]
    resultado = calcular_real_vs_plan(movimientos, CONFIG_BASE, "2026-07")
    comida = next(f for f in resultado if f["categoria"] == "Comida")
    assert comida["estado"] == "Excedido"


def test_real_vs_plan_sin_datos():
    resultado = calcular_real_vs_plan([], CONFIG_BASE, "2026-07")
    comida = next(f for f in resultado if f["categoria"] == "Comida")
    assert comida["estado"] == "Sin datos"
    assert comida["real"] == 0


def test_real_vs_plan_ignora_otros_meses():
    movimientos = [movimiento(categoria="Comida", monto=999999, fecha="2026-06-05")]
    resultado = calcular_real_vs_plan(movimientos, CONFIG_BASE, "2026-07")
    comida = next(f for f in resultado if f["categoria"] == "Comida")
    assert comida["estado"] == "Sin datos"


def test_burn_rate_promedia_solo_meses_con_datos():
    movimientos = [
        movimiento(fecha="2026-06-01", monto=1000),
        movimiento(fecha="2026-07-01", monto=3000),
        movimiento(fecha="2026-07-15", monto=1000),
    ]
    assert calcular_burn_rate(movimientos) == 2500


def test_burn_rate_sin_egresos():
    assert calcular_burn_rate([]) == 0


def test_burn_rate_ignora_ingresos():
    movimientos = [
        movimiento(tipo="Ingreso", categoria="Sueldo", monto=12000, fecha="2026-07-01"),
        movimiento(tipo="Egreso", monto=2000, fecha="2026-07-05"),
    ]
    assert calcular_burn_rate(movimientos) == 2000


def test_runway():
    assert calcular_runway(10000, 2500) == 4


def test_runway_burn_rate_cero():
    assert calcular_runway(10000, 0) == float("inf")


def test_avance_cajita():
    assert calcular_avance_cajita(5000, 20000) == 0.25


def test_tasa_ahorro():
    assert math.isclose(calcular_tasa_ahorro(3000, 19000), 0.1579, abs_tol=1e-3)


def test_renta_sobre_ingreso_sin_alerta():
    resultado = calcular_renta_sobre_ingreso(6000, 19000)
    assert math.isclose(resultado["proporcion"], 0.3158, abs_tol=1e-3)
    assert resultado["alerta"] is False


def test_renta_sobre_ingreso_con_alerta():
    resultado = calcular_renta_sobre_ingreso(7000, 19000)
    assert resultado["alerta"] is True


def test_ritmo_semanal_cajita():
    assert calcular_ritmo_semanal_cajita(20000, 5000, 10) == 1500


def test_sumar_monto_por_tipo_y_categoria():
    movimientos = [
        movimiento(tipo="Ingreso", categoria="Sueldo", monto=12000),
        movimiento(tipo="Egreso", categoria="Renta", monto=6000),
        movimiento(tipo="Egreso", categoria="Comida", monto=3000),
    ]
    assert sumar_monto_por_tipo(movimientos, "Egreso") == 9000
    assert sumar_monto_por_tipo(movimientos, "Ingreso") == 12000
    assert sumar_monto_por_categoria(movimientos, "Renta") == 6000


def test_sumar_congelado_total_y_por_cajita():
    congelados = [
        {"id": "1", "fecha": "2026-07-01", "cajita": "Colchón mudanza", "quien": "Mau", "monto": 3000},
        {"id": "2", "fecha": "2026-07-02", "cajita": "Colchón mudanza", "quien": "Daya", "monto": 2000},
        {"id": "3", "fecha": "2026-07-02", "cajita": "Fondo de emergencia", "quien": "Ambos", "monto": 1500},
    ]
    assert sumar_congelado_total(congelados) == 6500
    assert sumar_congelado_por_cajita(congelados, "Colchón mudanza") == 5000


def test_balance():
    movimientos = [
        movimiento(tipo="Ingreso", categoria="Sueldo", monto=19000),
        movimiento(tipo="Egreso", monto=850),
    ]
    assert calcular_balance(movimientos) == 18150


def test_cumplimiento_presupuesto():
    movimientos = [movimiento(monto=850, fecha="2026-07-05")]
    assert math.isclose(calcular_cumplimiento_presupuesto(movimientos, CONFIG_BASE, "2026-07"), 850 / 19000, abs_tol=1e-4)


def test_cumplimiento_presupuesto_ignora_otros_meses():
    movimientos = [movimiento(monto=999999, fecha="2026-06-05")]
    assert calcular_cumplimiento_presupuesto(movimientos, CONFIG_BASE, "2026-07") == 0


def test_aporte_por_persona_ambos_se_reparte_proporcional():
    movimientos = [
        movimiento(quien="Mau", monto=5000, fecha="2026-07-05"),
        movimiento(quien="Daya", monto=2000, fecha="2026-07-06"),
        movimiento(quien="Ambos", monto=1000, fecha="2026-07-07"),
    ]
    resultado = calcular_aporte_por_persona(movimientos, CONFIG_BASE, "2026-07")

    assert math.isclose(resultado["mau"]["esperado"], 8000 * 0.6316, abs_tol=1)
    assert math.isclose(resultado["daya"]["esperado"], 8000 * 0.3684, abs_tol=1)
    assert math.isclose(resultado["mau"]["real"], 5631.58, abs_tol=0.1)
    assert math.isclose(resultado["daya"]["real"], 2368.42, abs_tol=0.1)
