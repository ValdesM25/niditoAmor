import type { KeyboardEvent } from "react";

const MAX_ENTEROS = 7;

export type Tecla = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "borrar";

// Lo que se va tecleando, como texto: "805.5". Ignora lo que no formaría un monto válido.
export function teclear(monto: string, tecla: Tecla): string {
  if (tecla === "borrar") return monto.slice(0, -1);
  const [enteros, decimales] = monto.split(".");
  if (tecla === ".") return decimales === undefined ? `${enteros || "0"}.` : monto;
  if (decimales !== undefined) return decimales.length < 2 ? monto + tecla : monto;
  if (enteros === "0") return tecla;
  return enteros.length < MAX_ENTEROS ? monto + tecla : monto;
}

export function montoLegible(monto: string): string {
  const [enteros, decimales] = monto.split(".");
  const conComas = Number(enteros || 0).toLocaleString("es-MX");
  return decimales === undefined ? `$${conComas}` : `$${conComas}.${decimales}`;
}

export function teclaDesdeTeclado(tecla: string): Tecla | null {
  if (/^[0-9]$/.test(tecla)) return tecla as Tecla;
  if (tecla === "." || tecla === ",") return ".";
  if (tecla === "Backspace") return "borrar";
  return null;
}

// Para que en compu también se pueda escribir el monto con el teclado físico.
export function alTeclearMonto(alTocar: (tecla: Tecla) => void) {
  return (evento: KeyboardEvent) => {
    if (evento.target instanceof HTMLInputElement || evento.ctrlKey || evento.metaKey) return;
    const tecla = teclaDesdeTeclado(evento.key);
    if (tecla) alTocar(tecla);
  };
}
