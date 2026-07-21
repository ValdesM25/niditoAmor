import type { ArticuloSuper, Config, Congelado, Movimiento, RegistroCompra, Servicio } from "../calculos/tipos";
import { obtenerAccessTokenValido } from "../auth/sesion";

const URL_API = import.meta.env.VITE_API_URL;

async function peticion<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const token = await obtenerAccessTokenValido();
  if (!token) throw new Error("Sin sesión activa");

  const respuesta = await fetch(`${URL_API}${ruta}`, {
    ...opciones,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...opciones.headers,
    },
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new Error(cuerpo.error || `Error ${respuesta.status}`);
  }

  if (respuesta.status === 204) return undefined as T;
  return respuesta.json() as Promise<T>;
}

export function crearMovimientoRemoto(movimiento: Movimiento): Promise<Movimiento> {
  return peticion("/movimientos", { method: "POST", body: JSON.stringify(movimiento) });
}

export function listarMovimientosRemotos(desde?: string, hasta?: string): Promise<Movimiento[]> {
  const parametros = desde && hasta ? `?desde=${desde}&hasta=${hasta}` : "";
  return peticion(`/movimientos${parametros}`);
}

export function eliminarMovimientoRemoto(id: string): Promise<void> {
  return peticion(`/movimientos/${id}`, { method: "DELETE" });
}

export function crearCongeladoRemoto(congelado: Congelado): Promise<Congelado> {
  return peticion("/congelados", { method: "POST", body: JSON.stringify(congelado) });
}

export function listarCongeladosRemotos(): Promise<Congelado[]> {
  return peticion("/congelados");
}

export function obtenerConfigRemota(): Promise<Config> {
  return peticion("/config");
}

export function guardarConfigRemota(config: Config): Promise<Config> {
  return peticion("/config", { method: "PUT", body: JSON.stringify(config) });
}

export function crearServicioRemoto(servicio: Servicio): Promise<Servicio> {
  return peticion("/servicios", { method: "POST", body: JSON.stringify(servicio) });
}

export function listarServiciosRemotos(): Promise<Servicio[]> {
  return peticion("/servicios");
}

export function eliminarServicioRemoto(id: string): Promise<void> {
  return peticion(`/servicios/${id}`, { method: "DELETE" });
}

export function crearArticuloRemoto(articulo: ArticuloSuper): Promise<ArticuloSuper> {
  return peticion("/articulos", { method: "POST", body: JSON.stringify(articulo) });
}

export function listarArticulosRemotos(): Promise<ArticuloSuper[]> {
  return peticion("/articulos");
}

export function eliminarArticuloRemoto(id: string): Promise<void> {
  return peticion(`/articulos/${id}`, { method: "DELETE" });
}

export function listarComprasRemotas(): Promise<RegistroCompra[]> {
  return peticion("/compras");
}

export interface ItemSesionCompra {
  comprado: boolean;
  precio: number;
  nombre: string;
  quien: string;
}

export interface SesionCompra {
  items: Record<string, ItemSesionCompra>;
}

export function obtenerSesionCompraRemota(): Promise<SesionCompra> {
  return peticion("/sesion-compra");
}

export function actualizarItemSesionRemoto(
  articuloId: string,
  datos: { comprado: boolean; precio: number; nombre: string },
): Promise<ItemSesionCompra> {
  return peticion(`/sesion-compra/items/${articuloId}`, { method: "PUT", body: JSON.stringify(datos) });
}

export function terminarSesionCompraRemota(): Promise<{ total: number; comprados: number }> {
  return peticion("/sesion-compra/terminar", { method: "POST" });
}

export async function exportarCsvRemoto(): Promise<string> {
  const token = await obtenerAccessTokenValido();
  if (!token) throw new Error("Sin sesión activa");

  const respuesta = await fetch(`${URL_API}/export.csv`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!respuesta.ok) throw new Error(`Error ${respuesta.status}`);
  return respuesta.text();
}
