import { obtenerMesISO, sumarEgresosPorCategoria } from "./calculos";
import type { Congelado, Movimiento, Reaccion } from "./tipos";

export interface Wrapped {
  gastado: number;
  gastadoAntes: number; // el mes anterior; 0 si no hay datos
  categoria: { id: string; total: number } | null;
  favorito: { nota: string; veces: number; total: number } | null; // lo que más repitieron
  diaMasCaro: { fecha: string; total: number } | null; // sin contar los recibos
  guardado: number;
  reaccion: { de: string; emoji: string; veces: number } | null;
}

export function mesAnterior(mes: string): string {
  const [anio, numero] = mes.split("-").map(Number);
  return numero === 1 ? `${anio - 1}-12` : `${anio}-${String(numero - 1).padStart(2, "0")}`;
}

function mayor<T>(lista: T[], valor: (item: T) => number): T | null {
  return lista.reduce<T | null>((mejor, item) => (mejor === null || valor(item) > valor(mejor) ? item : mejor), null);
}

export function calcularWrapped(movimientos: Movimiento[], congelados: Congelado[], mes: string): Wrapped {
  const total = (lista: Movimiento[]) => lista.reduce((acc, mov) => acc + mov.monto, 0);
  const egresosDe = (cual: string) =>
    movimientos.filter((mov) => mov.tipo === "Egreso" && obtenerMesISO(mov.fecha) === cual);
  const egresos = egresosDe(mes);
  // La renta siempre ganaría el "día más caro" y no tiene chiste.
  const sinRecibos = egresos.filter((mov) => !mov.nota?.startsWith("Pago: "));

  const agrupar = (lista: Movimiento[], clave: (mov: Movimiento) => string) => {
    const grupos: Record<string, Movimiento[]> = {};
    for (const mov of lista) (grupos[clave(mov)] ??= []).push(mov);
    return Object.values(grupos);
  };

  const categorias = Object.entries(sumarEgresosPorCategoria(sinRecibos, mes)).map(([id, suma]) => ({ id, total: suma }));
  const repetidos = agrupar(
    sinRecibos.filter((mov) => mov.nota && !mov.nota.startsWith("Súper (")),
    (mov) => mov.nota!.trim().toLowerCase(),
  ).filter((grupo) => grupo.length > 1);
  const favorito = mayor(repetidos, (grupo) => grupo.length);
  const dia = mayor(agrupar(sinRecibos, (mov) => mov.fecha), total);

  const reacciones = egresos.flatMap((mov) =>
    Object.entries(mov.reacciones ?? {})
      .filter((par): par is [string, Reaccion] => Boolean(par[1]?.emoji))
      .map(([de, { emoji }]) => ({ de, emoji })),
  );
  const porEmoji = new Map<string, { de: string; emoji: string; veces: number }>();
  for (const { de, emoji } of reacciones) {
    const cuenta = porEmoji.get(de + emoji) ?? { de, emoji, veces: 0 };
    cuenta.veces += 1;
    porEmoji.set(de + emoji, cuenta);
  }

  return {
    gastado: total(egresos),
    gastadoAntes: total(egresosDe(mesAnterior(mes))),
    categoria: mayor(categorias, (c) => c.total),
    favorito: favorito && { nota: favorito[0].nota!.trim(), veces: favorito.length, total: total(favorito) },
    diaMasCaro: dia && { fecha: dia[0].fecha, total: total(dia) },
    guardado: congelados.filter((c) => obtenerMesISO(c.fecha) === mes).reduce((acc, c) => acc + c.monto, 0),
    reaccion: mayor([...porEmoji.values()], (r) => r.veces),
  };
}
