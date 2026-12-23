import { useEffect, useState } from "react";
import { guardarFotoLocal, obtenerFotoLocal } from "../almacenamiento/db";
import { bajarFotoRemota } from "../api/cliente";
import { desdeBase64 } from "../utilidades/imagen";

async function obtenerFoto(id: string): Promise<Blob> {
  const local = await obtenerFotoLocal(id);
  if (local) return local;
  const remota = desdeBase64((await bajarFotoRemota(id)).imagen);
  await guardarFotoLocal(id, remota);
  return remota;
}

// URL para un <img>, o undefined mientras carga o si no se pudo bajar.
export function useFoto(id: string | null | undefined): string | undefined {
  const [foto, setFoto] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    let vigente = true;
    let url: string | undefined;
    obtenerFoto(id)
      .then((imagen) => {
        if (!vigente) return;
        url = URL.createObjectURL(imagen);
        setFoto({ id, url });
      })
      .catch(() => {
        // sin red o todavía no la sube el otro celular: se intenta de nuevo al volver a abrir
      });
    return () => {
      vigente = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  return foto && foto.id === id ? foto.url : undefined;
}
