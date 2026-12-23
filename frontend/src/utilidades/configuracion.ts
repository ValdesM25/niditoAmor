import { REGLAS_DE_AHORRO } from "../calculos/tipos";
import type { CajitaPropia, CategoriaPropia, Config } from "../calculos/tipos";

// Fondos para categorías y cajitas: encima de todos se lee bien la tinta oscura.
export const PALETA = [
  "#ffc93c",
  "#a8e6cf",
  "#b9c4ff",
  "#ff9f85",
  "#f5b5e0",
  "#ffe48a",
  "#a5dff2",
  "#ffddd3",
  "#e8c9a0",
  "#d9dbe8",
];

// Comida, Salidas y Transporte primero: son las más frecuentes en el día a día.
const CATEGORIAS: CategoriaPropia[] = [
  { id: "Comida", nombre: "Comida", icono: "comida", color: "#ff9f85", activa: true },
  { id: "Salidas", nombre: "Salidas", icono: "salidas", color: "#ffc93c", activa: true },
  { id: "Transporte", nombre: "Transporte", icono: "transporte", color: "#b9c4ff", activa: true },
  { id: "Renta", nombre: "Renta", icono: "casa", color: "#f5b5e0", activa: true },
  { id: "Servicios", nombre: "Servicios", icono: "servicios", color: "#ffe48a", activa: true },
  { id: "Mudanza", nombre: "Mudanza", icono: "mudanza", color: "#e8c9a0", activa: true },
  { id: "Personal/Imprevistos", nombre: "Personal", icono: "personal", color: "#ffddd3", activa: true },
  { id: "Otro egreso", nombre: "Otro", icono: "otro", color: "#d9dbe8", activa: true },
];

// La compra del súper cae en Comida, y Otro es donde va lo que no cabe en ninguna.
export const CATEGORIAS_FIJAS = ["Comida", "Otro egreso"];

const CAJITAS: CajitaPropia[] = [
  { id: "Colchón mudanza", nombre: "Colchón mudanza", dibujo: "cajas", color: "#ffc93c", activa: true },
  { id: "Fondo de emergencia", nombre: "Fondo de emergencia", dibujo: "frasco", color: "#a8e6cf", activa: true },
  { id: "Muebles/equipo depa", nombre: "Muebles/equipo depa", dibujo: "sillon", color: "#b9c4ff", activa: true },
];

const POR_DEFECTO: Config = {
  ingresoMau: 0,
  ingresoDaya: 0,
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
  metasCajitas: {},
  semanasParaMudanza: 0,
  categorias: CATEGORIAS,
  cajitas: CAJITAS,
};

// La config guardada antes de poder personalizar no trae categorías ni cajitas.
export function completarConfig(guardada: Partial<Config> | undefined): Config {
  const config = { ...POR_DEFECTO, ...guardada };
  return {
    ...config,
    categorias: config.categorias?.length ? config.categorias : CATEGORIAS,
    cajitas: config.cajitas?.length ? config.cajitas : CAJITAS,
  };
}

// El id es el primer nombre que tuvo: así el historial sigue siendo legible en
// la base de datos.
export function idNuevo(nombre: string, usados: string[]): string {
  const ocupados = new Set([...usados, ...REGLAS_DE_AHORRO].map((id) => id.toLowerCase()));
  let id = nombre;
  for (let n = 2; ocupados.has(id.toLowerCase()); n++) id = `${nombre} ${n}`;
  return id;
}
