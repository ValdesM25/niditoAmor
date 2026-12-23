import type { ReactNode } from "react";
import type { FotoElegida } from "../datos/useFotoElegida";
import { reducirFoto } from "../utilidades/imagen";
import type { Avisar } from "./Aviso";
import { Icono } from "./Icono";

interface PropsBoton {
  etiqueta: string;
  className: string;
  children: ReactNode;
  alElegir: (imagen: Blob) => void;
  avisar: Avisar;
}

export function BotonFoto({ etiqueta, className, children, alElegir, avisar }: PropsBoton) {
  async function alCambiar(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    entrada.value = ""; // para poder escoger la misma otra vez
    if (!archivo) return;
    try {
      alElegir(await reducirFoto(archivo));
    } catch {
      avisar("No se pudo abrir esa foto. Prueba con otra.");
    }
  }

  return (
    <label className={className}>
      <input type="file" accept="image/*" aria-label={etiqueta} onChange={(evento) => void alCambiar(evento.target)} />
      {children}
    </label>
  );
}

// Campo completo, para cajitas y deseos.
export function CampoFoto({ foto, avisar }: { foto: FotoElegida; avisar: Avisar }) {
  return (
    <div className="campo-foto">
      {foto.url && <img src={foto.url} alt="Foto elegida" />}
      <BotonFoto etiqueta="Elegir foto" className="boton-secundario" alElegir={foto.elegir} avisar={avisar}>
        <Icono nombre="camara" /> {foto.hay ? "Cambiar foto" : "Poner foto"}
      </BotonFoto>
      {foto.hay && (
        <button type="button" className="boton-icono" onClick={foto.quitar} aria-label="Quitar foto">
          <Icono nombre="basura" />
        </button>
      )}
    </div>
  );
}
