import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Movimiento } from "../calculos/tipos";
import { estiloDe } from "../utilidades/categorias";
import { fechaLegible, formatoPesos } from "../utilidades/formato";
import { Icono } from "./Icono";

const PARA_BORRAR_PX = 110;

interface Props {
  movimiento: Movimiento;
  alTocar: () => void;
  alBorrar?: () => void; // si viene (y no es una sorpresa ajena), se puede deslizar a la izquierda para borrar
}

export function FilaMovimiento({ movimiento, alTocar, alBorrar: borrar }: Props) {
  const estilo = estiloDe(movimiento.categoria);
  const alBorrar = movimiento.oculto ? undefined : borrar;
  const reacciones = Object.values(movimiento.reacciones ?? {}).filter((reaccion) => reaccion !== undefined);
  const inicio = useRef<number | null>(null);
  const deslizo = useRef(false);
  const [corrido, setCorrido] = useState(0);

  function mover(evento: PointerEvent) {
    if (inicio.current === null) return;
    const distancia = Math.min(0, evento.clientX - inicio.current);
    if (distancia < -8 && !deslizo.current) {
      deslizo.current = true;
      evento.currentTarget.setPointerCapture(evento.pointerId);
    }
    if (deslizo.current) setCorrido(distancia);
  }

  function soltar(cancelado: boolean) {
    if (inicio.current === null) return;
    inicio.current = null;
    if (!cancelado && corrido <= -PARA_BORRAR_PX) {
      navigator.vibrate?.(20);
      alBorrar?.();
    }
    setCorrido(0);
  }

  const persona = movimiento.quien === "Ambos" ? "Entre los dos" : movimiento.quien;

  return (
    <li className="fila-deslizable" data-listo={corrido <= -PARA_BORRAR_PX}>
      {corrido < 0 && (
        <span className="fila-fondo" aria-hidden="true">
          <Icono nombre="basura" />
        </span>
      )}
      <button
        type="button"
        className="fila"
        style={corrido ? { transform: `translateX(${corrido}px)`, transition: "none" } : undefined}
        onPointerDown={(evento) => {
          deslizo.current = false;
          if (alBorrar && evento.pointerType !== "mouse") inicio.current = evento.clientX;
        }}
        onPointerMove={mover}
        onPointerUp={() => soltar(false)}
        onPointerCancel={() => soltar(true)}
        onClick={() => {
          if (!deslizo.current) alTocar();
        }}
      >
        <span className="insignia" style={{ background: estilo.color }}>
          <Icono nombre={estilo.icono} tamano={20} />
        </span>
        <span className="fila-texto">
          <span className="fila-titulo">{movimiento.nota || estilo.corto}</span>
          <span className="fila-detalle">
            {movimiento.oculto && movimiento.sorpresaHasta
              ? `De ${persona}. Se abre el ${fechaLegible(movimiento.sorpresaHasta)}`
              : movimiento.nota
                ? `${estilo.corto} · ${persona}`
                : persona}
          </span>
        </span>
        {movimiento.sorpresaHasta && !movimiento.oculto && <Icono nombre="regalo" tamano={16} />}
        {movimiento.foto && <Icono nombre="camara" tamano={16} />}
        {reacciones.length > 0 && (
          <span className="fila-reacciones">{reacciones.map((reaccion) => reaccion.emoji || "💬").join("")}</span>
        )}
        <span className={movimiento.tipo === "Ingreso" ? "cifra ingreso" : "cifra"}>
          {movimiento.tipo === "Ingreso" && "+"}
          {formatoPesos(movimiento.monto)}
        </span>
      </button>
    </li>
  );
}
