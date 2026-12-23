import type { Tecla } from "../utilidades/monto";
import { Icono } from "./Icono";

const TECLAS: Tecla[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "borrar"];

export function Teclado({ alTocar }: { alTocar: (tecla: Tecla) => void }) {
  return (
    <div className="teclado">
      {TECLAS.map((tecla) => (
        <button
          type="button"
          key={tecla}
          aria-label={tecla === "borrar" ? "Borrar" : tecla === "." ? "Punto decimal" : undefined}
          onClick={() => {
            navigator.vibrate?.(8);
            alTocar(tecla);
          }}
        >
          {tecla === "borrar" ? <Icono nombre="borrar" tamano={24} /> : tecla}
        </button>
      ))}
    </div>
  );
}
