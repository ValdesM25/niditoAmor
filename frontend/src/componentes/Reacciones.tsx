import { useState } from "react";
import { personaLogueada } from "../auth/sesion";
import type { Movimiento } from "../calculos/tipos";
import { reaccionar } from "../datos/acciones";
import { Icono } from "./Icono";

const EMOJIS = [
  ["❤️", "Me encanta"],
  ["😂", "Me da risa"],
  ["😮", "Me sorprende"],
  ["🙌", "Bien hecho"],
  ["😭", "Me duele"],
] as const;

// Se guardan al momento, sin esperar a "Guardar cambios".
export function Reacciones({ movimiento }: { movimiento: Movimiento }) {
  const yo = personaLogueada();
  const otra = yo === "Mau" ? "Daya" : "Mau";
  const mia = movimiento.reacciones?.[yo];
  const suya = movimiento.reacciones?.[otra];
  const [texto, setTexto] = useState(mia?.texto ?? "");
  const cambio = texto.trim() !== (mia?.texto ?? "");

  return (
    <section className="reacciones" aria-label="Reacciones">
      {suya && (
        <p className="reaccion-suya">
          <strong>{otra}</strong> {suya.emoji} {suya.texto}
        </p>
      )}
      <div className="reaccion-mia">
        {EMOJIS.map(([emoji, nombre]) => (
          <button
            type="button"
            key={emoji}
            aria-label={nombre}
            aria-pressed={mia?.emoji === emoji}
            onClick={() => {
              navigator.vibrate?.(10);
              void reaccionar(movimiento, { emoji: mia?.emoji === emoji ? "" : emoji, texto: mia?.texto ?? "" });
            }}
          >
            {emoji}
          </button>
        ))}
      </div>
      <form
        className="reaccion-nota"
        onSubmit={(evento) => {
          evento.preventDefault();
          void reaccionar(movimiento, { emoji: mia?.emoji ?? "", texto: texto.trim() });
        }}
      >
        <input
          className="campo"
          aria-label={`Notita para ${otra}`}
          placeholder={`Notita para ${otra}`}
          maxLength={140}
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
        />
        {cambio && (
          <button type="submit" className="boton-oscuro" aria-label="Mandar notita">
            <Icono nombre="enviar" />
          </button>
        )}
      </form>
    </section>
  );
}
