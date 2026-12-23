import type { NombreIcono } from "../componentes/Icono";

export type TipoMovimiento = "Ingreso" | "Egreso";

export type Persona = "Mau" | "Daya" | "Ambos";

// Categorías y cajitas las editan ellos en la app. Su id nunca cambia, aunque
// les cambien el nombre: es lo que queda escrito en cada movimiento.
export type Categoria = string;
export type Cajita = string;

export const CATEGORIAS_INGRESO: Categoria[] = ["Sueldo", "Venta", "Otro ingreso"];

// Partes de la regla de presupuesto que se guardan: no son categorías de gasto.
export const REGLAS_DE_AHORRO = ["Ahorro/patrimonio", "Fondo de emergencia"];

export const PERSONAS: Persona[] = ["Mau", "Daya", "Ambos"];

export interface CategoriaPropia {
  id: Categoria;
  nombre: string;
  icono: NombreIcono;
  color: string;
  activa: boolean;
}

export type Dibujo = "cajas" | "frasco" | "sillon" | "maleta" | "corazon" | "casa";

export interface CajitaPropia {
  id: Cajita;
  nombre: string;
  dibujo: Dibujo;
  color: string;
  foto?: string | null;
  para?: string | null; // fecha en que la quieren tener lista
  activa: boolean;
}

export interface Reaccion {
  emoji: string;
  texto?: string;
}

export interface Movimiento {
  id: string;
  fecha: string; // ISO, ej. "2026-07-20"
  tipo: TipoMovimiento;
  categoria: Categoria;
  quien: Persona;
  monto: number; // centavos, entero — nunca floats para dinero
  nota?: string | null;
  creadoPor: string;
  creadoEn: string; // ISO datetime
  foto?: string | null; // id de la foto del ticket
  sorpresaHasta?: string | null; // hasta ese día, la otra persona no ve qué es
  oculto?: boolean; // lo pone el backend: es una sorpresa para quien está viendo
  reacciones?: Partial<Record<string, Reaccion>>; // por persona
}

export type TipoDeseo = "cosa" | "cita" | "viaje";

export interface Deseo {
  id: string;
  nombre: string;
  tipo: TipoDeseo;
  monto: number; // centavos; 0 = sin presupuesto
  nota?: string | null;
  enlace?: string | null;
  fecha?: string | null;
  foto?: string | null;
  cumplido?: string | null; // fecha en que lo hicieron o compraron
  creadoPor: string;
  creadoEn: string;
}

export interface Congelado {
  id: string;
  fecha: string;
  cajita: Cajita;
  quien: Persona;
  monto: number;
  nota?: string | null;
}

export interface Config {
  ingresoMau: number;
  ingresoDaya: number;
  reglaPresupuesto: Record<string, number>; // categoria -> porcentaje (0-100)
  metasCajitas: Record<Cajita, number>;
  semanasParaMudanza: number;
  categorias: CategoriaPropia[];
  cajitas: CajitaPropia[];
}

// ---- Fase 6: calendario de servicios + lista del súper (local-first, sin sync todavía) ----

export interface Servicio {
  id: string;
  nombre: string;
  categoria: Categoria;
  montoEstimado: number; // centavos
  diaDePago: number; // 1-31
}

export interface ArticuloSuper {
  id: string;
  nombre: string;
  precioEstimado: number; // centavos — se actualiza solo con la última compra real
  activo: boolean;
}

export interface RegistroCompra {
  id: string;
  articuloId: string;
  articuloNombre: string;
  fecha: string; // ISO
  precio: number; // centavos, precio real pagado
  cantidad: number;
}
