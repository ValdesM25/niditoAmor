import { useEffect, useState } from "react";
import { registrarFoto } from "./acciones";
import { useFoto } from "./useFoto";

// Foto elegida en una hoja: puede ser una ya guardada (id) o una recién tomada
// (nueva), que no se guarda hasta que se guarde la hoja.
export function useFotoElegida(idInicial: string | null | undefined) {
  const [id, setId] = useState(idInicial ?? null);
  const [nueva, setNueva] = useState<{ imagen: Blob; url: string } | null>(null);
  const guardada = useFoto(id);

  useEffect(() => {
    if (nueva) return () => URL.revokeObjectURL(nueva.url);
  }, [nueva]);

  return {
    hay: nueva !== null || id !== null,
    url: nueva?.url ?? guardada,
    elegir: (imagen: Blob) => setNueva({ imagen, url: URL.createObjectURL(imagen) }),
    quitar: () => {
      setNueva(null);
      setId(null);
    },
    guardar: async () => (nueva ? registrarFoto(nueva.imagen) : id),
  };
}

export type FotoElegida = ReturnType<typeof useFotoElegida>;
