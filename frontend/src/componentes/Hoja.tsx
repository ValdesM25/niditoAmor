import { useEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Icono } from "./Icono";

interface Props {
  titulo: string;
  alCerrar: () => void;
  alTeclear?: (evento: KeyboardEvent) => void;
  children: ReactNode;
}

// Hoja que sube desde abajo. <dialog> ya resuelve el foco, Escape y que lo de atrás no se pueda tocar.
export function Hoja({ titulo, alCerrar, alTeclear, children }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const elemento = dialogo.current;
    if (elemento && !elemento.open) elemento.showModal();
    document.documentElement.classList.add("con-hoja");
    return () => document.documentElement.classList.remove("con-hoja");
  }, []);

  return (
    <dialog
      ref={dialogo}
      className="hoja"
      aria-label={titulo}
      onCancel={(evento) => {
        evento.preventDefault();
        alCerrar();
      }}
      onClose={alCerrar}
      onClick={(evento) => {
        if (evento.target === dialogo.current) alCerrar();
      }}
      onKeyDown={alTeclear}
    >
      <div className="hoja-contenido">
        <header className="hoja-encabezado">
          <h2 tabIndex={-1} autoFocus>
            {titulo}
          </h2>
          <button type="button" className="boton-icono" onClick={alCerrar} aria-label="Cerrar">
            <Icono nombre="cerrar" tamano={24} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
