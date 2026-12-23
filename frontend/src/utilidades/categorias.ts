import type { CategoriaPropia } from "../calculos/tipos";
import type { NombreIcono } from "../componentes/Icono";

export interface EstiloCategoria {
  icono: NombreIcono;
  color: string; // fondo; encima siempre va la tinta oscura, también en tema oscuro
  corto: string;
}

const FIJOS: Record<string, EstiloCategoria> = {
  Sueldo: { icono: "dinero", color: "#a8e6cf", corto: "Sueldo" },
  Venta: { icono: "super", color: "#a8e6cf", corto: "Venta" },
  "Otro ingreso": { icono: "mas", color: "#a8e6cf", corto: "Otro" },
  Sorpresa: { icono: "regalo", color: "#f5b5e0", corto: "Sorpresa" },
};

let propias: Record<string, EstiloCategoria> = {};

// La llama useDatos cada vez que carga la config, justo antes de repintar.
export function usarCategorias(categorias: CategoriaPropia[]): void {
  propias = Object.fromEntries(
    categorias.map(({ id, icono, color, nombre }) => [id, { icono, color, corto: nombre }]),
  );
}

export function estiloDe(categoria: string): EstiloCategoria {
  return FIJOS[categoria] ?? propias[categoria] ?? { icono: "otro", color: "#d9dbe8", corto: categoria };
}
