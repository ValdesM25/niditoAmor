import type { Movimiento, Servicio } from "../calculos/tipos";
import { diasParaElProximoPago, fechaLocalISO, sumarDias } from "./formato";

// Un pago hecho hasta este número de días antes del vencimiento cuenta para ese recibo.
const DIAS_DE_ANTICIPO = 20;

export function notaDePago(servicio: Servicio): string {
  return `Pago: ${servicio.nombre}`;
}

export interface EstadoRecibo {
  servicio: Servicio;
  dias: number; // para el próximo vencimiento
  pagado: boolean; // ese vencimiento ya está cubierto
}

export function estadoDelRecibo(servicio: Servicio, movimientos: Movimiento[], ahora: Date = new Date()): EstadoRecibo {
  const hoy = fechaLocalISO(ahora);
  const dias = diasParaElProximoPago(servicio.diaDePago, ahora);
  const desde = sumarDias(hoy, dias - DIAS_DE_ANTICIPO);
  const nota = notaDePago(servicio);
  const pagado = movimientos.some((mov) => mov.nota === nota && mov.fecha >= desde && mov.fecha <= hoy);
  return { servicio, dias, pagado };
}

// Primero lo que falta por pagar, lo más próximo arriba.
export function ordenarRecibos(servicios: Servicio[], movimientos: Movimiento[], ahora: Date = new Date()): EstadoRecibo[] {
  return servicios
    .map((servicio) => estadoDelRecibo(servicio, movimientos, ahora))
    .sort((a, b) => Number(a.pagado) - Number(b.pagado) || a.dias - b.dias);
}
