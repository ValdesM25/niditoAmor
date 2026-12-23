import { useState } from "react";
import {
  calcularAvanceCajita,
  calcularRitmoSemanalCajita,
  semanasParaCajita,
  sumarCongeladoPorCajita,
  sumarCongeladoTotal,
} from "../calculos/calculos";
import type { CajitaPropia } from "../calculos/tipos";
import { DibujoMeta, FotoMeta } from "../componentes/DibujoMeta";
import { Encabezado } from "../componentes/Encabezado";
import { Icono } from "../componentes/Icono";
import { Selector } from "../componentes/Selector";
import type { Datos } from "../datos/useDatos";
import { useFoto } from "../datos/useFoto";
import { fechaLegible, fechaLocalISO, formatoPesos } from "../utilidades/formato";
import type { Hoja } from "../utilidades/navegacion";
import { Deseos } from "./Deseos";

const SECCIONES = ["ahorro", "deseos"] as const;

interface Props {
  datos: Datos;
  seccion?: string;
  abrir: (hoja: Hoja) => void;
}

export function Metas({ datos, seccion, abrir }: Props) {
  const [vista, setVista] = useState<(typeof SECCIONES)[number]>(seccion === "deseos" ? "deseos" : "ahorro");

  return (
    <>
      <Encabezado titulo="Metas" />
      <Selector
        etiqueta="Sección"
        opciones={SECCIONES}
        textos={{ ahorro: "Ahorro", deseos: "Deseos" }}
        valor={vista}
        alCambiar={setVista}
      />
      {vista === "deseos" ? (
        <Deseos deseos={datos.deseos} abrir={abrir} />
      ) : (
        <>
          <p className="total-ahorrado">
            Llevan ahorrado <strong>{formatoPesos(sumarCongeladoTotal(datos.congelados))}</strong>
          </p>
          {datos.config.cajitas
            .filter((cajita) => cajita.activa)
            .map((cajita) => (
              <TarjetaCajita key={cajita.id} cajita={cajita} datos={datos} abrir={abrir} />
            ))}
          <button type="button" className="boton-agregar" onClick={() => abrir({ tipo: "cajita" })}>
            <Icono nombre="mas" /> Nueva cajita
          </button>
        </>
      )}
    </>
  );
}

function TarjetaCajita({ cajita, datos, abrir }: { cajita: CajitaPropia; datos: Datos; abrir: (hoja: Hoja) => void }) {
  const { congelados, config } = datos;
  const ahorrado = sumarCongeladoPorCajita(congelados, cajita.id);
  const meta = config.metasCajitas[cajita.id] ?? 0;
  const avance = calcularAvanceCajita(ahorrado, meta);
  const semanas = semanasParaCajita(cajita.para, fechaLocalISO(), config.semanasParaMudanza);
  const falta = `Faltan ${formatoPesos(meta - ahorrado)}`;
  const paraCuando = cajita.para ? ` para el ${fechaLegible(cajita.para)}` : "";
  const foto = useFoto(cajita.foto);

  return (
    <section className="tarjeta" style={{ background: cajita.color }}>
      <div className="meta-cuerpo">
        <div>
          <h2>{cajita.nombre}</h2>
          <p className="meta-avance">{Math.round(avance * 100)}%</p>
          <p>
            {formatoPesos(ahorrado)}
            {meta > 0 && ` de ${formatoPesos(meta)}`}
          </p>
        </div>
        {foto ? <FotoMeta url={foto} avance={avance} /> : <DibujoMeta dibujo={cajita.dibujo} avance={avance} />}
      </div>
      <p className="nota-tarjeta">
        {meta <= 0
          ? "Pónganle una meta para ver cuánto falta."
          : ahorrado >= meta
            ? "¡Meta lograda!"
            : semanas >= 1
              ? `${falta}${paraCuando}: ${formatoPesos(calcularRitmoSemanalCajita(meta, ahorrado, semanas))} por semana.`
              : `${falta}${paraCuando}.`}
      </p>
      <div className="fila-detalles">
        <button type="button" className="boton-oscuro ancho" onClick={() => abrir({ tipo: "deposito", cajita: cajita.id })}>
          {ahorrado > 0 ? "Guardar o sacar" : "Guardar dinero"}
        </button>
        <button
          type="button"
          className="boton-icono sobre-color"
          aria-label={`Editar ${cajita.nombre}`}
          onClick={() => abrir({ tipo: "cajita", id: cajita.id })}
        >
          <Icono nombre="editar" />
        </button>
      </div>
    </section>
  );
}
