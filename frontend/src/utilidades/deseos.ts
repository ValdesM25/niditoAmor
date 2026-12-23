import type { TipoDeseo } from "../calculos/tipos";
import type { NombreIcono } from "../componentes/Icono";

export const ICONO_DESEO: Record<TipoDeseo, NombreIcono> = { cita: "personal", viaje: "avion", cosa: "regalo" };

// Solo http(s): el enlace lo escribe cualquiera de los dos y se abre con un toque.
export function enlaceSeguro(texto: string | null | undefined): string | null {
  if (!texto) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(texto) ? texto : `https://${texto}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
