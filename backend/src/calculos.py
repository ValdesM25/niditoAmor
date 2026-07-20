"""Módulo puro con las fórmulas del Excel — sin dependencias de AWS.

Es el equivalente en Python de frontend/src/calculos/calculos.ts: misma
lógica, mismos nombres (adaptados a snake_case), para poder ajustar una
fórmula en un lado y replicarla en el otro sin sorpresas.
"""

# Alerta si la renta supera el 32% del ingreso real, tal como en el Excel.
LIMITE_RENTA_SOBRE_INGRESO = 0.32


def calcular_reparto_proporcional(ingreso_mau, ingreso_daya):
    total = ingreso_mau + ingreso_daya
    if total <= 0:
        return {"pct_mau": 0, "pct_daya": 0}
    return {"pct_mau": ingreso_mau / total, "pct_daya": ingreso_daya / total}


def calcular_presupuesto_categoria(porcentaje, ingreso_total):
    return round((porcentaje / 100) * ingreso_total)


def obtener_mes_iso(fecha_iso):
    return fecha_iso[:7]  # "YYYY-MM"


def sumar_egresos_por_categoria(movimientos, mes):
    resultado = {}
    for mov in movimientos:
        if mov["tipo"] != "Egreso" or obtener_mes_iso(mov["fecha"]) != mes:
            continue
        resultado[mov["categoria"]] = resultado.get(mov["categoria"], 0) + mov["monto"]
    return resultado


def calcular_real_vs_plan(movimientos, config, mes):
    ingreso_total = config["ingresoMau"] + config["ingresoDaya"]
    real_por_categoria = sumar_egresos_por_categoria(movimientos, mes)

    filas = []
    for categoria, porcentaje in config["reglaPresupuesto"].items():
        plan = calcular_presupuesto_categoria(porcentaje, ingreso_total)
        hay_datos = categoria in real_por_categoria
        real = real_por_categoria.get(categoria, 0)
        if not hay_datos:
            estado = "Sin datos"
        elif real <= plan:
            estado = "En plan"
        else:
            estado = "Excedido"
        filas.append(
            {
                "categoria": categoria,
                "porcentaje": porcentaje,
                "real": real,
                "plan": plan,
                "delta": real - plan,
                "estado": estado,
            }
        )
    return filas


def calcular_burn_rate(movimientos):
    egresos_por_mes = {}
    for mov in movimientos:
        if mov["tipo"] != "Egreso":
            continue
        mes = obtener_mes_iso(mov["fecha"])
        egresos_por_mes[mes] = egresos_por_mes.get(mes, 0) + mov["monto"]
    if not egresos_por_mes:
        return 0
    return sum(egresos_por_mes.values()) / len(egresos_por_mes)


def calcular_runway(ahorro_total_congelado, burn_rate):
    if burn_rate <= 0:
        return float("inf")
    return ahorro_total_congelado / burn_rate


def calcular_avance_cajita(ahorrado, meta):
    if meta <= 0:
        return 0
    return ahorrado / meta


def calcular_tasa_ahorro(total_congelado, total_ingresos):
    if total_ingresos <= 0:
        return 0
    return total_congelado / total_ingresos


def calcular_renta_sobre_ingreso(gasto_renta, ingreso_real):
    if ingreso_real <= 0:
        return {"proporcion": 0, "alerta": False}
    proporcion = gasto_renta / ingreso_real
    return {"proporcion": proporcion, "alerta": proporcion > LIMITE_RENTA_SOBRE_INGRESO}


def calcular_ritmo_semanal_cajita(meta, ahorrado, semanas_para_mudanza):
    if semanas_para_mudanza <= 0:
        return meta - ahorrado
    return (meta - ahorrado) / semanas_para_mudanza


def sumar_monto_por_tipo(movimientos, tipo):
    return sum(mov["monto"] for mov in movimientos if mov["tipo"] == tipo)


def calcular_balance(movimientos):
    return sumar_monto_por_tipo(movimientos, "Ingreso") - sumar_monto_por_tipo(movimientos, "Egreso")


def calcular_cumplimiento_presupuesto(movimientos, config, mes):
    ingreso_total = config["ingresoMau"] + config["ingresoDaya"]
    if ingreso_total <= 0:
        return 0
    egresos_del_mes = sum(
        mov["monto"] for mov in movimientos if mov["tipo"] == "Egreso" and obtener_mes_iso(mov["fecha"]) == mes
    )
    return egresos_del_mes / ingreso_total


def sumar_monto_por_categoria(movimientos, categoria):
    return sum(mov["monto"] for mov in movimientos if mov["categoria"] == categoria)


def sumar_congelado_total(congelados):
    return sum(cong["monto"] for cong in congelados)


def sumar_congelado_por_cajita(congelados, cajita):
    return sum(cong["monto"] for cong in congelados if cong["cajita"] == cajita)


# "Ambos" se reparte según el mismo % de reparto proporcional (ingreso de cada
# quien / ingreso total), igual que el resto del presupuesto — no 50/50.
def _monto_atribuido_a_persona(mov, persona, pct_mau, pct_daya):
    if mov["quien"] == persona:
        return mov["monto"]
    if mov["quien"] == "Ambos":
        return mov["monto"] * (pct_mau if persona == "Mau" else pct_daya)
    return 0


def calcular_aporte_por_persona(movimientos, config, mes):
    reparto = calcular_reparto_proporcional(config["ingresoMau"], config["ingresoDaya"])
    pct_mau, pct_daya = reparto["pct_mau"], reparto["pct_daya"]
    egresos_del_mes = [
        mov for mov in movimientos if mov["tipo"] == "Egreso" and obtener_mes_iso(mov["fecha"]) == mes
    ]
    total_egresos = sum(mov["monto"] for mov in egresos_del_mes)

    real_mau = sum(_monto_atribuido_a_persona(mov, "Mau", pct_mau, pct_daya) for mov in egresos_del_mes)
    real_daya = sum(_monto_atribuido_a_persona(mov, "Daya", pct_mau, pct_daya) for mov in egresos_del_mes)

    return {
        "mau": {"esperado": total_egresos * pct_mau, "real": real_mau},
        "daya": {"esperado": total_egresos * pct_daya, "real": real_daya},
    }
