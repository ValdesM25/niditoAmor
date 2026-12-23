import { useEffect, useRef } from "react";
import type { AccionAviso } from "./Aviso";
import { Confeti } from "./Confeti";

export interface Festejo {
  titulo: string;
  texto: string;
  accion?: AccionAviso;
}

export function Celebracion({ festejo, alCerrar }: { festejo: Festejo; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialogo.current?.open) dialogo.current?.showModal();
    navigator.vibrate?.([30, 60, 30, 60, 60]);
  }, []);

  return (
    <dialog ref={dialogo} className="celebracion" onClose={alCerrar} aria-labelledby="titulo-festejo">
      <Confeti />
      <h2 id="titulo-festejo">{festejo.titulo}</h2>
      <p>{festejo.texto}</p>
      {festejo.accion && (
        <button
          type="button"
          className="boton-principal"
          onClick={() => {
            alCerrar();
            festejo.accion?.alTocar();
          }}
        >
          {festejo.accion.texto}
        </button>
      )}
      <button type="button" className={festejo.accion ? "boton-texto" : "boton-principal"} onClick={alCerrar}>
        {festejo.accion ? "Ahora no" : "¡Eso!"}
      </button>
    </dialog>
  );
}
