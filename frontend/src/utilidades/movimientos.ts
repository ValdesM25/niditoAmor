import type { Movimiento } from "../calculos/tipos";

// Lo más nuevo primero; en un mismo día, lo último que se capturó arriba.
export function ordenarPorFecha(movimientos: Movimiento[]): Movimiento[] {
  return [...movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
}

export function agruparPorDia(movimientos: Movimiento[]): { fecha: string; gastado: number; movimientos: Movimiento[] }[] {
  const dias = new Map<string, Movimiento[]>();
  for (const mov of ordenarPorFecha(movimientos)) {
    const delDia = dias.get(mov.fecha);
    if (delDia) delDia.push(mov);
    else dias.set(mov.fecha, [mov]);
  }
  return [...dias].map(([fecha, delDia]) => ({
    fecha,
    gastado: delDia.reduce((acc, mov) => acc + (mov.tipo === "Egreso" ? mov.monto : 0), 0),
    movimientos: delDia,
  }));
}
