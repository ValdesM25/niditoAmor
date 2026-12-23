import { useCallback, useEffect, useState } from "react";

export interface AccionAviso {
  texto: string;
  alTocar: () => void;
}

export type Avisar = (texto: string, accion?: AccionAviso) => void;

interface EstadoAviso {
  id: number;
  texto: string;
  accion?: AccionAviso;
}

export function useAviso() {
  const [aviso, setAviso] = useState<EstadoAviso | null>(null);
  const avisar = useCallback<Avisar>((texto, accion) => setAviso({ id: Date.now(), texto, accion }), []);

  useEffect(() => {
    if (!aviso) return;
    // Con "Deshacer" se queda más tiempo, para alcanzar a tocarlo.
    const espera = window.setTimeout(() => setAviso(null), aviso.accion ? 6000 : 2500);
    return () => window.clearTimeout(espera);
  }, [aviso]);

  const elemento = (
    <div className="zona-aviso" role="status">
      {aviso && (
        <div className="aviso" key={aviso.id}>
          <span>{aviso.texto}</span>
          {aviso.accion && (
            <button
              type="button"
              onClick={() => {
                aviso.accion?.alTocar();
                setAviso(null);
              }}
            >
              {aviso.accion.texto}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return { avisar, elemento };
}
