import { REGLAS_DE_AHORRO } from "./tipos";
import type { Config, Congelado, Movimiento, RegistroCompra, TipoMovimiento } from "./tipos";

// Módulo puro: sin dependencias de AWS ni de UI, para poder ajustar fórmulas fácil.
// Todas las fórmulas replican las de la hoja de Excel "plan_mudanza_mau_daya.xlsx".

export function calcularRepartoProporcional(ingresoMau: number, ingresoDaya: number) {
  const total = ingresoMau + ingresoDaya;
  if (total <= 0) return { pctMau: 0, pctDaya: 0 };
  return {
    pctMau: ingresoMau / total,
    pctDaya: ingresoDaya / total,
  };
}

export function calcularPresupuestoCategoria(porcentaje: number, ingresoTotal: number): number {
  return Math.round((porcentaje / 100) * ingresoTotal);
}

export function obtenerMesISO(fechaISO: string): string {
  return fechaISO.slice(0, 7); // "YYYY-MM"
}

export function sumarEgresosPorCategoria(movimientos: Movimiento[], mes: string): Record<string, number> {
  const resultado: Record<string, number> = {};
  for (const mov of movimientos) {
    if (mov.tipo !== "Egreso" || obtenerMesISO(mov.fecha) !== mes) continue;
    resultado[mov.categoria] = (resultado[mov.categoria] ?? 0) + mov.monto;
  }
  return resultado;
}

export type EstadoPlan = "En plan" | "Excedido" | "Sin datos";

export interface RealVsPlanCategoria {
  categoria: string;
  porcentaje: number;
  real: number;
  plan: number;
  delta: number;
  estado: EstadoPlan;
}

export function calcularRealVsPlan(
  movimientos: Movimiento[],
  config: Config,
  mes: string,
): RealVsPlanCategoria[] {
  const ingresoTotal = config.ingresoMau + config.ingresoDaya;
  const realPorCategoria = sumarEgresosPorCategoria(movimientos, mes);

  return Object.entries(config.reglaPresupuesto).map(([categoria, porcentaje]) => {
    const plan = calcularPresupuestoCategoria(porcentaje, ingresoTotal);
    const hayDatos = categoria in realPorCategoria;
    const real = realPorCategoria[categoria] ?? 0;
    const estado: EstadoPlan = !hayDatos ? "Sin datos" : real <= plan ? "En plan" : "Excedido";
    return { categoria, porcentaje, real, plan, delta: real - plan, estado };
  });
}

export function calcularBurnRate(movimientos: Movimiento[]): number {
  const egresosPorMes: Record<string, number> = {};
  for (const mov of movimientos) {
    if (mov.tipo !== "Egreso") continue;
    const mes = obtenerMesISO(mov.fecha);
    egresosPorMes[mes] = (egresosPorMes[mes] ?? 0) + mov.monto;
  }
  const meses = Object.keys(egresosPorMes);
  if (meses.length === 0) return 0;
  const totalEgresos = meses.reduce((acc, mes) => acc + egresosPorMes[mes], 0);
  return totalEgresos / meses.length;
}

export function calcularRunway(ahorroTotalCongelado: number, burnRate: number): number {
  if (burnRate <= 0) return Infinity;
  return ahorroTotalCongelado / burnRate;
}

export function calcularAvanceCajita(ahorrado: number, meta: number): number {
  if (meta <= 0) return 0;
  return ahorrado / meta;
}

export function calcularTasaAhorro(totalCongelado: number, totalIngresos: number): number {
  if (totalIngresos <= 0) return 0;
  return totalCongelado / totalIngresos;
}

export interface RentaSobreIngreso {
  proporcion: number;
  alerta: boolean;
}

// Alerta si la renta supera el 32% del ingreso real, tal como en el Excel.
const LIMITE_RENTA_SOBRE_INGRESO = 0.32;

export function calcularRentaSobreIngreso(gastoRenta: number, ingresoReal: number): RentaSobreIngreso {
  if (ingresoReal <= 0) return { proporcion: 0, alerta: false };
  const proporcion = gastoRenta / ingresoReal;
  return { proporcion, alerta: proporcion > LIMITE_RENTA_SOBRE_INGRESO };
}

export function calcularRitmoSemanalCajita(meta: number, ahorrado: number, semanasParaMudanza: number): number {
  if (semanasParaMudanza <= 0) return meta - ahorrado;
  return (meta - ahorrado) / semanasParaMudanza;
}

// Semanas que faltan para juntar una cajita: las de su propia fecha o, si no
// tiene, las que pusieron para la mudanza.
export function semanasParaCajita(para: string | null | undefined, hoy: string, semanasParaMudanza: number): number {
  if (!para) return semanasParaMudanza;
  return Math.max(0, Date.parse(para) - Date.parse(hoy)) / (1000 * 60 * 60 * 24 * 7);
}

export function sumarMontoPorTipo(movimientos: Movimiento[], tipo: TipoMovimiento): number {
  return movimientos.filter((mov) => mov.tipo === tipo).reduce((acc, mov) => acc + mov.monto, 0);
}

export function calcularBalance(movimientos: Movimiento[]): number {
  return sumarMontoPorTipo(movimientos, "Ingreso") - sumarMontoPorTipo(movimientos, "Egreso");
}

// Qué tan cerca del presupuesto total van este mes (no por categoría, sino
// en conjunto): egresos reales del mes / ingreso total planeado.
export function calcularCumplimientoPresupuesto(movimientos: Movimiento[], config: Config, mes: string): number {
  const ingresoTotal = config.ingresoMau + config.ingresoDaya;
  if (ingresoTotal <= 0) return 0;
  const egresosDelMes = movimientos
    .filter((mov) => mov.tipo === "Egreso" && obtenerMesISO(mov.fecha) === mes)
    .reduce((acc, mov) => acc + mov.monto, 0);
  return egresosDelMes / ingresoTotal;
}

export function sumarMontoPorCategoria(movimientos: Movimiento[], categoria: string): number {
  return movimientos.filter((mov) => mov.categoria === categoria).reduce((acc, mov) => acc + mov.monto, 0);
}

export function sumarCongeladoTotal(congelados: Congelado[]): number {
  return congelados.reduce((acc, cong) => acc + cong.monto, 0);
}

export function sumarCongeladoPorCajita(congelados: Congelado[], cajita: string): number {
  return congelados.filter((cong) => cong.cajita === cajita).reduce((acc, cong) => acc + cong.monto, 0);
}

export interface AportePersona {
  esperado: number;
  real: number;
}

// "Ambos" se reparte según el mismo % de reparto proporcional (ingreso de cada
// quien / ingreso total), igual que el resto del presupuesto — no 50/50.
function montoAtribuidoAPersona(
  mov: Movimiento,
  persona: "Mau" | "Daya",
  pctMau: number,
  pctDaya: number,
): number {
  if (mov.quien === persona) return mov.monto;
  if (mov.quien === "Ambos") return mov.monto * (persona === "Mau" ? pctMau : pctDaya);
  return 0;
}

export function calcularAportePorPersona(
  movimientos: Movimiento[],
  config: Config,
  mes: string,
): { mau: AportePersona; daya: AportePersona } {
  const { pctMau, pctDaya } = calcularRepartoProporcional(config.ingresoMau, config.ingresoDaya);
  const egresosDelMes = movimientos.filter((mov) => mov.tipo === "Egreso" && obtenerMesISO(mov.fecha) === mes);
  const totalEgresos = egresosDelMes.reduce((acc, mov) => acc + mov.monto, 0);

  const realMau = egresosDelMes.reduce((acc, mov) => acc + montoAtribuidoAPersona(mov, "Mau", pctMau, pctDaya), 0);
  const realDaya = egresosDelMes.reduce((acc, mov) => acc + montoAtribuidoAPersona(mov, "Daya", pctMau, pctDaya), 0);

  return {
    mau: { esperado: totalEgresos * pctMau, real: realMau },
    daya: { esperado: totalEgresos * pctDaya, real: realDaya },
  };
}

export interface ConsumoArticulo {
  total: number;
  veces: number;
}

// Fase 6 — cuánto se gastó de cada artículo del súper en un mes dado, y
// cuántas veces se compró. Sirve para ver patrones de consumo mes a mes.
export function agruparConsumoPorArticulo(registros: RegistroCompra[], mes: string): Record<string, ConsumoArticulo> {
  const resultado: Record<string, ConsumoArticulo> = {};
  for (const registro of registros) {
    if (obtenerMesISO(registro.fecha) !== mes) continue;
    const actual = resultado[registro.articuloNombre] ?? { total: 0, veces: 0 };
    actual.total += registro.precio * registro.cantidad;
    actual.veces += 1;
    resultado[registro.articuloNombre] = actual;
  }
  return resultado;
}

export interface Disponible {
  presupuesto: number; // lo que el plan destina a gastar, ya sin el ahorro
  gastado: number;
  restante: number;
  diasRestantes: number; // contando hoy
  porDia: number;
}

// Cuánto les queda por gastar en el mes de `hoy` ("YYYY-MM-DD") respetando el
// plan: los porcentajes de ahorro no son categorías de egreso y quedan fuera.
export function calcularDisponible(movimientos: Movimiento[], config: Config, hoy: string): Disponible {
  const ingresoTotal = config.ingresoMau + config.ingresoDaya;
  const presupuesto = Object.entries(config.reglaPresupuesto)
    .filter(([categoria]) => !REGLAS_DE_AHORRO.includes(categoria))
    .reduce((acc, [, porcentaje]) => acc + calcularPresupuestoCategoria(porcentaje, ingresoTotal), 0);
  const gastado = Object.values(sumarEgresosPorCategoria(movimientos, obtenerMesISO(hoy))).reduce((a, b) => a + b, 0);
  const [anio, mes, dia] = hoy.split("-").map(Number);
  const diasRestantes = new Date(anio, mes, 0).getDate() - dia + 1;
  const restante = presupuesto - gastado;
  return { presupuesto, gastado, restante, diasRestantes, porDia: Math.max(0, restante) / diasRestantes };
}

export interface Balanza {
  puso: "Mau" | "Daya"; // quién ha puesto de más
  deMas: number;
}

// Cuánto ha puesto de más alguno frente a lo que le toca por su ingreso.
// null si no hay ingresos configurados o no hay gastos en el mes.
export function calcularBalanza(movimientos: Movimiento[], config: Config, mes: string): Balanza | null {
  const { mau } = calcularAportePorPersona(movimientos, config, mes);
  const hayGastos = movimientos.some((mov) => mov.tipo === "Egreso" && obtenerMesISO(mov.fecha) === mes);
  if (!hayGastos || config.ingresoMau + config.ingresoDaya <= 0) return null;
  const diferencia = Math.round(mau.real - mau.esperado);
  return { puso: diferencia >= 0 ? "Mau" : "Daya", deMas: Math.abs(diferencia) };
}
