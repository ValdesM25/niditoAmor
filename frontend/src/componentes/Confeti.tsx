import { useState } from "react";
import type { CSSProperties } from "react";

const COLORES = ["#ffc93c", "#ff7a59", "#a8e6cf", "#b9c4ff", "#f5b5e0"];

export function Confeti() {
  // Se sortea una vez al montarse; si no, cada repintado lo haría brincar.
  const [piezas] = useState(() =>
    Array.from({ length: 48 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: COLORES[i % COLORES.length],
      animationDelay: `${Math.random() * 0.5}s`,
      animationDuration: `${1.8 + Math.random() * 1.6}s`,
      "--giro": `${360 + Math.random() * 720}deg`,
      "--vuelo": `${Math.random() * 120 - 60}px`,
    })),
  );
  return (
    <div className="confeti" aria-hidden="true">
      {piezas.map((estilo, i) => (
        <i key={i} style={estilo as CSSProperties} />
      ))}
    </div>
  );
}
