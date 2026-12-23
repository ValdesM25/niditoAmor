import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { calcularBalanza } from "../calculos/calculos";
import { calcularWrapped, mesAnterior } from "../calculos/wrapped";
import { Confeti } from "../componentes/Confeti";
import { Icono } from "../componentes/Icono";
import type { Datos } from "../datos/useDatos";
import { estiloDe } from "../utilidades/categorias";
import { fechaLegible, formatoPesos, mesActualISO, mesLegible } from "../utilidades/formato";

interface Historia {
  fondo: string;
  claro?: boolean; // letra blanca
  antes: string;
  grande: ReactNode;
  despues: string;
  icono?: Parameters<typeof Icono>[0]["nombre"];
}

function armarHistorias(datos: Datos, mes: string): Historia[] {
  const { movimientos, congelados, config } = datos;
  const w = calcularWrapped(movimientos, congelados, mes);
  const balanza = calcularBalanza(movimientos, config, mes);
  const diferencia = w.gastado - w.gastadoAntes;
  const nombreMes = mesLegible(mes);
  const historias: Historia[] = [
    { fondo: "#2b3fd6", claro: true, antes: "Su mes juntos", grande: nombreMes, despues: "Toquen para ver cómo les fue." },
    {
      fondo: "#ffc93c",
      antes: "Entre los dos gastaron",
      grande: formatoPesos(w.gastado),
      despues:
        w.gastadoAntes === 0
          ? "Es el primer mes que comparan."
          : Math.abs(diferencia) < w.gastadoAntes * 0.02
            ? "Casi igual que el mes anterior."
            : `${formatoPesos(Math.abs(diferencia))} ${diferencia > 0 ? "más" : "menos"} que el mes anterior.`,
    },
  ];
  if (w.categoria) {
    const estilo = estiloDe(w.categoria.id);
    historias.push({
      fondo: estilo.color,
      icono: estilo.icono,
      antes: "Sin contar los recibos, lo suyo fue",
      grande: estilo.corto,
      despues: `Ahí se fueron ${formatoPesos(w.categoria.total)}.`,
    });
  }
  if (w.favorito) {
    historias.push({
      fondo: "#ff9f85",
      antes: "Lo que más repitieron",
      grande: w.favorito.nota,
      despues: `${w.favorito.veces} veces, ${formatoPesos(w.favorito.total)} en total.`,
    });
  }
  if (w.diaMasCaro) {
    historias.push({
      fondo: "#b9c4ff",
      antes: "El día que más gastaron",
      grande: fechaLegible(w.diaMasCaro.fecha),
      despues: `Se fueron ${formatoPesos(w.diaMasCaro.total)}. ¿Se acuerdan?`,
    });
  }
  if (balanza) {
    historias.push({
      fondo: "#a5dff2",
      antes: "¿Cómo quedaron?",
      grande: balanza.deMas < 100 ? "Parejos" : `+${formatoPesos(balanza.deMas)}`,
      despues: balanza.deMas < 100 ? "Cada quien puso lo que le toca." : `${balanza.puso} puso de más este mes.`,
    });
  }
  if (w.reaccion) {
    historias.push({
      fondo: "#f5b5e0",
      antes: `La reacción favorita de ${w.reaccion.de}`,
      grande: w.reaccion.emoji,
      despues: w.reaccion.veces === 1 ? "La usó una vez." : `La usó ${w.reaccion.veces} veces.`,
    });
  }
  historias.push({
    fondo: "#a8e6cf",
    antes: w.guardado > 0 ? "Y guardaron" : "Eso fue todo",
    grande: w.guardado > 0 ? formatoPesos(w.guardado) : "¡Bien hecho!",
    despues: w.guardado > 0 ? "Cada peso los acerca. ¡Bien hecho!" : `${nombreMes} ya quedó. Vamos por el que sigue.`,
  });
  return historias;
}

interface Props {
  datos: Datos;
  mes?: string;
  alCerrar: () => void;
}

export function Wrapped({ datos, mes = mesAnterior(mesActualISO()), alCerrar }: Props) {
  const historias = useMemo(() => armarHistorias(datos, mes), [datos, mes]);
  const [paso, setPaso] = useState(0);
  const actual = Math.min(paso, historias.length - 1);
  const historia = historias[actual];
  const esUltima = actual === historias.length - 1;

  useEffect(() => {
    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "ArrowRight" && !esUltima) setPaso(actual + 1);
      if (evento.key === "ArrowLeft") setPaso(Math.max(0, actual - 1));
      if (evento.key === "Escape") alCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [actual, esUltima, alCerrar]);

  return (
    <div className="wrapped" style={{ background: historia.fondo, color: historia.claro ? "#ffffff" : undefined }}>
      <div className="wrapped-pasos" role="img" aria-label={`${actual + 1} de ${historias.length}`}>
        {historias.map((_, i) => (
          <i key={i} data-visto={i <= actual} />
        ))}
      </div>
      <button type="button" className="boton-icono sobre-color" onClick={alCerrar} aria-label="Cerrar">
        <Icono nombre="cerrar" tamano={24} />
      </button>
      <div className="wrapped-historia" key={actual} aria-live="polite">
        {historia.icono && <Icono nombre={historia.icono} tamano={64} />}
        <p>{historia.antes}</p>
        <h1>{historia.grande}</h1>
        <p>{historia.despues}</p>
      </div>
      <button
        type="button"
        className="wrapped-zona"
        aria-label="Anterior"
        disabled={actual === 0}
        onClick={() => setPaso(actual - 1)}
      />
      <button
        type="button"
        className="wrapped-zona siguiente"
        aria-label={esUltima ? "Terminar" : "Siguiente"}
        onClick={() => (esUltima ? alCerrar() : setPaso(actual + 1))}
      />
      {esUltima && <Confeti />}
    </div>
  );
}
