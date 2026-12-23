import { useState } from "react";
import { sumarCongeladoPorCajita } from "../calculos/calculos";
import type { Cajita, Congelado, Dibujo } from "../calculos/tipos";
import { borrarDeposito, cambiarConfig, registrarDeposito } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { useFotoElegida } from "../datos/useFotoElegida";
import { PALETA, idNuevo } from "../utilidades/configuracion";
import { centavosAPesos, fechaLegible, fechaLocalISO, formatoPesos, pesosACentavos } from "../utilidades/formato";
import type { Avisar } from "./Aviso";
import { CampoFoto } from "./CampoFoto";
import { DibujoMeta } from "./DibujoMeta";
import { ElegirColor } from "./ElegirEstilo";
import { Hoja } from "./Hoja";
import { Icono } from "./Icono";

const DIBUJOS: Record<Dibujo, string> = {
  cajas: "Cajas",
  frasco: "Frasco",
  sillon: "Sillón",
  maleta: "Maleta",
  corazon: "Corazón",
  casa: "Casa",
};

interface Props {
  datos: Datos;
  id?: Cajita;
  alCerrar: () => void;
  avisar: Avisar;
}

export function HojaCajita({ datos, id, alCerrar, avisar }: Props) {
  const { config, congelados } = datos;
  const actual = config.cajitas.find((cajita) => cajita.id === id);
  const meta = id ? (config.metasCajitas[id] ?? 0) : 0;
  const [nombre, setNombre] = useState(actual?.nombre ?? "");
  const [montoMeta, setMontoMeta] = useState(meta ? String(centavosAPesos(meta)) : "");
  const [para, setPara] = useState(actual?.para ?? "");
  const [dibujo, setDibujo] = useState<Dibujo>(actual?.dibujo ?? "corazon");
  const [color, setColor] = useState(actual?.color ?? PALETA[config.cajitas.length % PALETA.length]);
  const foto = useFotoElegida(actual?.foto);
  const limpio = nombre.trim();
  const depositos = congelados.filter((c) => c.cajita === id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const saldo = id ? sumarCongeladoPorCajita(congelados, id) : 0;

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!limpio) return;
    const cambios = { nombre: limpio, para: para || null, dibujo, color, foto: await foto.guardar() };
    await cambiarConfig((c) => {
      const suId = actual?.id ?? idNuevo(limpio, c.cajitas.map((x) => x.id));
      return {
        ...c,
        metasCajitas: { ...c.metasCajitas, [suId]: pesosACentavos(montoMeta) },
        cajitas: actual
          ? c.cajitas.map((x) => (x.id === suId ? { ...x, ...cambios } : x))
          : [...c.cajitas, { id: suId, activa: true, ...cambios }],
      };
    });
    avisar(actual ? "Cajita guardada" : `${limpio} está lista para empezar a llenarse`);
    alCerrar();
  }

  async function archivar() {
    await cambiarConfig((c) => ({ ...c, cajitas: c.cajitas.map((x) => (x.id === id ? { ...x, activa: false } : x)) }));
    avisar(`${actual?.nombre} archivada`);
    alCerrar();
  }

  async function quitar(deposito: Congelado) {
    await borrarDeposito(deposito.id);
    avisar("Depósito borrado", { texto: "Deshacer", alTocar: () => void registrarDeposito(deposito) });
    alCerrar();
  }

  return (
    <Hoja titulo={actual ? "Editar cajita" : "Nueva cajita"} alCerrar={alCerrar}>
      <form className="formulario" onSubmit={guardar}>
        <input
          className="campo"
          aria-label="Nombre"
          placeholder="¿Para qué es? (ej. Viaje a la playa)"
          maxLength={30}
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
        />
        <div className="fila-detalles">
          <label className="campo-con-titulo">
            Meta
            <input
              className="campo"
              inputMode="decimal"
              placeholder="$"
              value={montoMeta}
              onChange={(evento) => setMontoMeta(evento.target.value)}
            />
          </label>
          <label className="campo-con-titulo">
            Para cuándo (opcional)
            <input
              type="date"
              className="campo"
              min={fechaLocalISO()}
              value={para}
              onChange={(evento) => setPara(evento.target.value)}
            />
          </label>
        </div>
        <CampoFoto foto={foto} avisar={avisar} />
        {!foto.hay && (
          <div className="dibujos" role="group" aria-label="Dibujo">
            {(Object.keys(DIBUJOS) as Dibujo[]).map((opcion) => (
              <button
                type="button"
                key={opcion}
                aria-label={DIBUJOS[opcion]}
                aria-pressed={opcion === dibujo}
                style={{ background: color }}
                onClick={() => setDibujo(opcion)}
              >
                <DibujoMeta dibujo={opcion} avance={0.5} tamano={40} />
              </button>
            ))}
          </div>
        )}
        <ElegirColor color={color} alCambiar={setColor} />

        {depositos.length > 0 && (
          <section>
            <h3>Lo que han guardado</h3>
            <ul className="lista">
              {depositos.map((deposito) => (
                <li className="fila-recibo" key={deposito.id}>
                  <span className="fila-texto">
                    <span className="fila-titulo">{deposito.nota || deposito.quien}</span>
                    <span className="fila-detalle">
                      {fechaLegible(deposito.fecha)}
                      {deposito.nota && ` · ${deposito.quien}`}
                    </span>
                  </span>
                  <span className="cifra">{formatoPesos(deposito.monto)}</span>
                  <button
                    type="button"
                    className="boton-icono"
                    aria-label={`Borrar depósito de ${formatoPesos(deposito.monto)}`}
                    onClick={() => void quitar(deposito)}
                  >
                    <Icono nombre="basura" tamano={20} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {actual && saldo === 0 && config.cajitas.filter((c) => c.activa).length > 1 && (
          <button type="button" className="boton-texto" onClick={() => void archivar()}>
            Archivar esta cajita
          </button>
        )}
        <div className="hoja-acciones">
          <button type="submit" className="boton-principal" disabled={!limpio}>
            Guardar
          </button>
        </div>
      </form>
    </Hoja>
  );
}
