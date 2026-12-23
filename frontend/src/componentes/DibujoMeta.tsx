import { useId } from "react";
import type { Dibujo } from "../calculos/tipos";

const SILUETAS: Record<Dibujo, { forma: string; detalle: string }> = {
  cajas: { forma: "M4 46h34v30H4zM42 46h34v30H42zM22 12h36v30H22z", detalle: "M21 46v9M59 46v9M40 12v9" },
  frasco: {
    forma: "M20 6h40v10H20zM18 20h44q8 0 8 9v36q0 12-12 12H22q-12 0-12-12V29q0-9 8-9z",
    detalle: "M40 58s-10-6-10-13a5.500 5.500 0 0 1 10-3 5.500 5.500 0 0 1 10 3c0 7-10 13-10 13z",
  },
  sillon: {
    forma: "M14 34V24q0-8 8-8h36q8 0 8 8v10q12 0 12 11v23H70v8h-8v-8H18v8h-8v-8H2V45q0-11 12-11z",
    detalle: "M14 34q8 2 8 12v6h36v-6q0-10 8-12M40 16v36",
  },
  maleta: {
    forma: "M14 22h52q8 0 8 8v36q0 8-8 8H14q-8 0-8-8V30q0-8 8-8z",
    detalle: "M28 22v-8q0-6 6-6h12q6 0 6 6v8M22 22v52M58 22v52",
  },
  corazon: {
    forma: "M40 74S6 54 6 30A18 18 0 0 1 40 20 18 18 0 0 1 74 30C74 54 40 74 40 74z",
    detalle: "M18 32q0-8 8-9",
  },
  casa: { forma: "M40 6L76 38H67V76H13V38H4z", detalle: "M32 76V54h16v22M34 36h12" },
};

const LADO = 80;

interface Props {
  dibujo: Dibujo;
  avance: number;
  tamano?: number;
}

// El dibujo se va llenando de abajo hacia arriba según el avance de la meta.
export function DibujoMeta({ dibujo, avance, tamano = 88 }: Props) {
  const id = useId();
  const { forma, detalle } = SILUETAS[dibujo];
  const lleno = Math.min(1, Math.max(0, avance)) * LADO;
  return (
    <svg className="dibujo-meta" viewBox={`0 0 ${LADO} ${LADO}`} width={tamano} height={tamano} aria-hidden="true">
      <clipPath id={id}>
        <path d={forma} />
      </clipPath>
      <path d={forma} className="dibujo-vacio" />
      <rect clipPath={`url(#${id})`} x="0" y={LADO - lleno} width={LADO} height={lleno} className="dibujo-lleno" />
      <path d={forma} className="dibujo-borde" />
      <path d={detalle} className="dibujo-detalle" />
    </svg>
  );
}

// Igual, pero con su foto: en gris lo que falta y a color lo que ya juntaron.
export function FotoMeta({ url, avance }: { url: string; avance: number }) {
  const falta = (1 - Math.min(1, Math.max(0, avance))) * 100;
  return (
    <span className="foto-meta" aria-hidden="true">
      <img src={url} alt="" />
      <img src={url} alt="" style={{ clipPath: `inset(${falta}% 0 0 0)` }} />
    </span>
  );
}
