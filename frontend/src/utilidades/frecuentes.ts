import type { Movimiento } from "../calculos/tipos";
import { sumarDias } from "./formato";

const DIAS = 90;
const VECES_MINIMAS = 2;
const MAXIMO = 6;

// Los recibos y el súper ya tienen su propio lugar para anotarse.
function esAutomatico(nota: string): boolean {
  return nota.startsWith("Pago: ") || nota.startsWith("Súper (");
}

// Lo que más repiten, con el monto de la última vez. Sin nota solo cuentan como
// "el mismo" gasto si además cuestan igual.
export function gastosFrecuentes(movimientos: Movimiento[], hoy: string): Movimiento[] {
  const desde = sumarDias(hoy, -DIAS);
  const grupos = new Map<string, { ultimo: Movimiento; veces: number }>();
  for (const mov of movimientos) {
    const nota = mov.nota?.trim() ?? "";
    if (mov.tipo !== "Egreso" || mov.fecha < desde || mov.oculto || mov.sorpresaHasta || esAutomatico(nota)) continue;
    const clave = `${mov.categoria}|${nota ? nota.toLowerCase() : mov.monto}`;
    const grupo = grupos.get(clave);
    if (!grupo) grupos.set(clave, { ultimo: mov, veces: 1 });
    else {
      grupo.veces += 1;
      if (`${mov.fecha}${mov.creadoEn}` > `${grupo.ultimo.fecha}${grupo.ultimo.creadoEn}`) grupo.ultimo = mov;
    }
  }
  return [...grupos.values()]
    .filter((grupo) => grupo.veces >= VECES_MINIMAS)
    .sort((a, b) => b.veces - a.veces || b.ultimo.fecha.localeCompare(a.ultimo.fecha))
    .slice(0, MAXIMO)
    .map((grupo) => grupo.ultimo);
}
