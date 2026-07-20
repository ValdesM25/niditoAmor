import type { Config, Congelado, Movimiento } from "../calculos/tipos";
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

export async function exportarCsvRemoto(): Promise<string> {
  const token = await obtenerAccessTokenValido();
  if (!token) throw new Error("Sin sesión activa");

  const respuesta = await fetch(`${URL_API}/export.csv`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!respuesta.ok) throw new Error(`Error ${respuesta.status}`);
  return respuesta.text();
}
