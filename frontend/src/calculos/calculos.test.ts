import { describe, expect, it } from "vitest";
import {
  agruparConsumoPorArticulo,
  calcularAportePorPersona,
  calcularAvanceCajita,
  calcularBalance,
  calcularBalanza,
  calcularBurnRate,
  calcularCumplimientoPresupuesto,
  calcularDisponible,
  calcularPresupuestoCategoria,
  calcularRealVsPlan,
  calcularRentaSobreIngreso,
  calcularRepartoProporcional,
  calcularRitmoSemanalCajita,
  calcularRunway,
  calcularTasaAhorro,
  sumarCongeladoPorCajita,
  sumarCongeladoTotal,
  sumarMontoPorCategoria,
  sumarMontoPorTipo,
} from "./calculos";
import type { Config, Congelado, Movimiento, RegistroCompra } from "./tipos";

const configBase: Config = {
  ingresoMau: 12000,
  ingresoDaya: 7000,
  reglaPresupuesto: {
    Renta: 32,
    Servicios: 8,
    Comida: 20,
    Transporte: 7,
    Salidas: 8,
    "Ahorro/patrimonio": 15,
    "Fondo de emergencia": 5,
    "Personal/Imprevistos": 5,
  },
  metasCajitas: {
    "Colchón mudanza": 20000,
    "Fondo de emergencia": 30000,
    "Muebles/equipo depa": 10000,
  },
  semanasParaMudanza: 10,
  categorias: [],
  cajitas: [],
};

function movimiento(parcial: Partial<Movimiento>): Movimiento {
  return {
    id: crypto.randomUUID(),
    fecha: "2026-07-01",
    tipo: "Egreso",
    categoria: "Comida",
    quien: "Mau",
    monto: 1000,
    creadoPor: "Mau",
    creadoEn: "2026-07-01T10:00:00.000Z",
    ...parcial,
  };
}

describe("calcularRepartoProporcional", () => {
  it("NO es 50/50: reparte según el ingreso de cada quien (ejemplo del spec)", () => {
    const { pctMau, pctDaya } = calcularRepartoProporcional(12000, 7000);
    expect(pctMau).toBeCloseTo(0.6316, 3);
    expect(pctDaya).toBeCloseTo(0.3684, 3);
  });

  it("da 0/0 si no hay ingreso total", () => {
    expect(calcularRepartoProporcional(0, 0)).toEqual({ pctMau: 0, pctDaya: 0 });
  });
});

describe("calcularPresupuestoCategoria", () => {
  it("multiplica el porcentaje de la regla por el ingreso total", () => {
    expect(calcularPresupuestoCategoria(20, 19000)).toBe(3800);
  });
});

describe("calcularRealVsPlan", () => {
  it("marca 'En plan' cuando el real es menor o igual al plan", () => {
    const movimientos = [movimiento({ categoria: "Comida", monto: 3000, fecha: "2026-07-05" })];
    const resultado = calcularRealVsPlan(movimientos, configBase, "2026-07");
    const comida = resultado.find((r) => r.categoria === "Comida");
    expect(comida?.estado).toBe("En plan");
  });

  it("marca 'Excedido' cuando el real supera el plan", () => {
    const movimientos = [movimiento({ categoria: "Comida", monto: 500000, fecha: "2026-07-05" })];
    const resultado = calcularRealVsPlan(movimientos, configBase, "2026-07");
    const comida = resultado.find((r) => r.categoria === "Comida");
    expect(comida?.estado).toBe("Excedido");
  });

  it("marca 'Sin datos' cuando no hay movimientos de esa categoría en el mes", () => {
    const resultado = calcularRealVsPlan([], configBase, "2026-07");
    const comida = resultado.find((r) => r.categoria === "Comida");
    expect(comida?.estado).toBe("Sin datos");
    expect(comida?.real).toBe(0);
  });

  it("ignora movimientos de otros meses", () => {
    const movimientos = [movimiento({ categoria: "Comida", monto: 999999, fecha: "2026-06-05" })];
    const resultado = calcularRealVsPlan(movimientos, configBase, "2026-07");
    const comida = resultado.find((r) => r.categoria === "Comida");
    expect(comida?.estado).toBe("Sin datos");
  });
});

describe("calcularBurnRate", () => {
  it("promedia solo los meses que tienen movimientos", () => {
    const movimientos = [
      movimiento({ fecha: "2026-06-01", monto: 1000 }),
      movimiento({ fecha: "2026-07-01", monto: 3000 }),
      movimiento({ fecha: "2026-07-15", monto: 1000 }),
    ];
    // jun: 1000, jul: 4000 -> promedio 2500 entre 2 meses con datos
    expect(calcularBurnRate(movimientos)).toBe(2500);
  });

  it("da 0 si no hay egresos", () => {
    expect(calcularBurnRate([])).toBe(0);
  });

  it("ignora ingresos al calcular el burn rate", () => {
    const movimientos = [
      movimiento({ tipo: "Ingreso", categoria: "Sueldo", monto: 12000, fecha: "2026-07-01" }),
      movimiento({ tipo: "Egreso", monto: 2000, fecha: "2026-07-05" }),
    ];
    expect(calcularBurnRate(movimientos)).toBe(2000);
  });
});

describe("calcularRunway", () => {
  it("divide el ahorro entre el burn rate", () => {
    expect(calcularRunway(10000, 2500)).toBe(4);
  });

  it("da Infinity si el burn rate es 0", () => {
    expect(calcularRunway(10000, 0)).toBe(Infinity);
  });
});

describe("calcularAvanceCajita", () => {
  it("calcula el % de avance hacia la meta", () => {
    expect(calcularAvanceCajita(5000, 20000)).toBe(0.25);
  });
});

describe("calcularTasaAhorro", () => {
  it("divide el total congelado entre el total de ingresos", () => {
    expect(calcularTasaAhorro(3000, 19000)).toBeCloseTo(0.1579, 3);
  });
});

describe("calcularRentaSobreIngreso", () => {
  it("no alerta si la renta es <= 32% del ingreso", () => {
    const { alerta, proporcion } = calcularRentaSobreIngreso(6000, 19000);
    expect(proporcion).toBeCloseTo(0.3158, 3);
    expect(alerta).toBe(false);
  });

  it("alerta si la renta supera el 32% del ingreso", () => {
    const { alerta } = calcularRentaSobreIngreso(7000, 19000);
    expect(alerta).toBe(true);
  });
});

describe("calcularRitmoSemanalCajita", () => {
  it("calcula cuánto falta ahorrar por semana", () => {
    expect(calcularRitmoSemanalCajita(20000, 5000, 10)).toBe(1500);
  });
});

describe("sumarMontoPorTipo y sumarMontoPorCategoria", () => {
  it("suma solo los movimientos del tipo o categoría pedidos", () => {
    const movimientos = [
      movimiento({ tipo: "Ingreso", categoria: "Sueldo", monto: 12000 }),
      movimiento({ tipo: "Egreso", categoria: "Renta", monto: 6000 }),
      movimiento({ tipo: "Egreso", categoria: "Comida", monto: 3000 }),
    ];
    expect(sumarMontoPorTipo(movimientos, "Egreso")).toBe(9000);
    expect(sumarMontoPorTipo(movimientos, "Ingreso")).toBe(12000);
    expect(sumarMontoPorCategoria(movimientos, "Renta")).toBe(6000);
  });
});

describe("sumarCongeladoTotal y sumarCongeladoPorCajita", () => {
  it("suma los depósitos, en total y por cajita", () => {
    const congelados: Congelado[] = [
      { id: "1", fecha: "2026-07-01", cajita: "Colchón mudanza", quien: "Mau", monto: 3000 },
      { id: "2", fecha: "2026-07-02", cajita: "Colchón mudanza", quien: "Daya", monto: 2000 },
      { id: "3", fecha: "2026-07-02", cajita: "Fondo de emergencia", quien: "Ambos", monto: 1500 },
    ];
    expect(sumarCongeladoTotal(congelados)).toBe(6500);
    expect(sumarCongeladoPorCajita(congelados, "Colchón mudanza")).toBe(5000);
  });
});

describe("calcularBalance", () => {
  it("resta egresos a ingresos", () => {
    const movimientos = [
      movimiento({ tipo: "Ingreso", categoria: "Sueldo", monto: 19000 }),
      movimiento({ tipo: "Egreso", monto: 850 }),
    ];
    expect(calcularBalance(movimientos)).toBe(18150);
  });
});

describe("calcularCumplimientoPresupuesto", () => {
  it("divide los egresos del mes entre el ingreso total planeado", () => {
    const movimientos = [movimiento({ monto: 850, fecha: "2026-07-05" })];
    expect(calcularCumplimientoPresupuesto(movimientos, configBase, "2026-07")).toBeCloseTo(850 / 19000, 4);
  });

  it("ignora movimientos de otros meses", () => {
    const movimientos = [movimiento({ monto: 999999, fecha: "2026-06-05" })];
    expect(calcularCumplimientoPresupuesto(movimientos, configBase, "2026-07")).toBe(0);
  });
});

describe("calcularAportePorPersona", () => {
  it("compara lo esperado (reparto proporcional) contra lo real puesto por cada quien", () => {
    const movimientos = [
      movimiento({ quien: "Mau", monto: 5000, fecha: "2026-07-05" }),
      movimiento({ quien: "Daya", monto: 2000, fecha: "2026-07-06" }),
      movimiento({ quien: "Ambos", monto: 1000, fecha: "2026-07-07" }),
    ];
    const { mau, daya } = calcularAportePorPersona(movimientos, configBase, "2026-07");

    // total egresos del mes: 8000; reparto 63.16%/36.84%
    expect(mau.esperado).toBeCloseTo(8000 * 0.6316, 0);
    expect(daya.esperado).toBeCloseTo(8000 * 0.3684, 0);
    // "Ambos" (1000) se reparte según el mismo % proporcional, no 50/50:
    // Mau puso 5000 + 1000*0.6316, Daya puso 2000 + 1000*0.3684
    expect(mau.real).toBeCloseTo(5631.58, 1);
    expect(daya.real).toBeCloseTo(2368.42, 1);
  });
});

describe("agruparConsumoPorArticulo", () => {
  function registro(parcial: Partial<RegistroCompra>): RegistroCompra {
    return {
      id: crypto.randomUUID(),
      articuloId: "1",
      articuloNombre: "Leche",
      fecha: "2026-07-05",
      precio: 2500,
      cantidad: 1,
      ...parcial,
    };
  }

  it("suma el total y cuenta las veces que se compró cada artículo en el mes", () => {
    const registros = [
      registro({ articuloNombre: "Leche", precio: 2500, fecha: "2026-07-05" }),
      registro({ articuloNombre: "Leche", precio: 2600, fecha: "2026-07-15" }),
      registro({ articuloNombre: "Huevo", precio: 4000, cantidad: 2, fecha: "2026-07-10" }),
    ];
    const resultado = agruparConsumoPorArticulo(registros, "2026-07");
    expect(resultado["Leche"]).toEqual({ total: 5100, veces: 2 });
    expect(resultado["Huevo"]).toEqual({ total: 8000, veces: 1 });
  });

  it("ignora compras de otros meses", () => {
    const registros = [registro({ fecha: "2026-06-01" })];
    expect(agruparConsumoPorArticulo(registros, "2026-07")).toEqual({});
  });
});

describe("calcularDisponible", () => {
  it("resta lo gastado del plan de gasto, sin contar el 20% que es ahorro", () => {
    const movimientos = [
      movimiento({ fecha: "2026-07-03", monto: 5000 }),
      movimiento({ fecha: "2026-07-03", monto: 9999, tipo: "Ingreso", categoria: "Sueldo" }),
      movimiento({ fecha: "2026-06-30", monto: 9999 }),
    ];
    // 80% de 19,000 = 15,200
    expect(calcularDisponible(movimientos, configBase, "2026-07-22")).toEqual({
      presupuesto: 15200,
      gastado: 5000,
      restante: 10200,
      diasRestantes: 10,
      porDia: 1020,
    });
  });

  it("si se pasaron, el restante es negativo y por día es 0", () => {
    const pasados = calcularDisponible([movimiento({ monto: 20000 })], configBase, "2026-07-31");
    expect(pasados.restante).toBe(-4800);
    expect(pasados.porDia).toBe(0);
    expect(pasados.diasRestantes).toBe(1);
  });
});

describe("calcularBalanza", () => {
  it("dice quién puso de más según su ingreso", () => {
    const movimientos = [movimiento({ quien: "Mau", monto: 1000 }), movimiento({ quien: "Daya", monto: 900 })];
    // A Daya le tocan 700 de 1,900
    expect(calcularBalanza(movimientos, configBase, "2026-07")).toEqual({ puso: "Daya", deMas: 200 });
  });

  it("lo de Ambos no mueve la balanza", () => {
    expect(calcularBalanza([movimiento({ quien: "Ambos" })], configBase, "2026-07")?.deMas).toBe(0);
  });

  it("es null sin gastos o sin ingresos configurados", () => {
    expect(calcularBalanza([], configBase, "2026-07")).toBeNull();
    expect(calcularBalanza([movimiento({})], { ...configBase, ingresoMau: 0, ingresoDaya: 0 }, "2026-07")).toBeNull();
  });
});
