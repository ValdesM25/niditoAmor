export type TipoMovimiento = "Ingreso" | "Egreso";

export type Persona = "Mau" | "Daya" | "Ambos";

export type CategoriaEgreso =
  | "Renta"
  | "Servicios"
  | "Comida"
  | "Transporte"
  | "Salidas"
  | "Personal/Imprevistos"
  | "Mudanza"
  | "Otro egreso";

export type CategoriaIngreso = "Sueldo" | "Venta" | "Otro ingreso";

export type Categoria = CategoriaEgreso | CategoriaIngreso;

export type Cajita = "Colchón mudanza" | "Fondo de emergencia" | "Muebles/equipo depa";

// Comida, Salidas y Transporte primero: son las categorías más frecuentes en el día a día.
export const CATEGORIAS_EGRESO: CategoriaEgreso[] = [
  "Comida",
  "Salidas",
  "Transporte",
  "Renta",
  "Servicios",
  "Mudanza",
  "Personal/Imprevistos",
  "Otro egreso",
];

export const CATEGORIAS_INGRESO: CategoriaIngreso[] = ["Sueldo", "Venta", "Otro ingreso"];

export const PERSONAS: Persona[] = ["Mau", "Daya", "Ambos"];

export const CAJITAS: Cajita[] = ["Colchón mudanza", "Fondo de emergencia", "Muebles/equipo depa"];

export interface Movimiento {
  id: string;
  fecha: string; // ISO, ej. "2026-07-20"
  tipo: TipoMovimiento;
  categoria: Categoria;
  quien: Persona;
  monto: number; // centavos, entero — nunca floats para dinero
  nota?: string;
  creadoPor: string;
  creadoEn: string; // ISO datetime
}

export interface Congelado {
  id: string;
  fecha: string;
  cajita: Cajita;
  quien: Persona;
  monto: number;
  nota?: string;
}

export interface Config {
  ingresoMau: number;
  ingresoDaya: number;
  reglaPresupuesto: Record<string, number>; // categoria -> porcentaje (0-100)
  metasCajitas: Record<Cajita, number>;
  semanasParaMudanza: number;
}
