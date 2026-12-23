import { useState } from "react";
import { personaLogueada } from "../auth/sesion";
import type { Deseo, Dibujo, Movimiento, TipoDeseo } from "../calculos/tipos";
import { borrarDeseo, cambiarConfig, registrarDeseo } from "../datos/acciones";
import { useFotoElegida } from "../datos/useFotoElegida";
import { PALETA, idNuevo } from "../utilidades/configuracion";
import { centavosAPesos, fechaLocalISO, formatoPesos, pesosACentavos } from "../utilidades/formato";
import type { Avisar } from "./Aviso";
import { CampoFoto } from "./CampoFoto";
import type { Celebrar } from "./useCelebracion";
import { Hoja } from "./Hoja";
import { Icono } from "./Icono";
import { Selector } from "./Selector";

const TIPOS = ["cita", "viaje", "cosa"] as const;
const NOMBRES: Record<TipoDeseo, string> = { cita: "Cita", viaje: "Viaje", cosa: "Cosa" };
const EJEMPLOS: Record<TipoDeseo, string> = {
  cita: "¿Qué se les antoja? (ej. Noche de sushi)",
  viaje: "¿A dónde? (ej. Oaxaca)",
  cosa: "¿Qué quieren? (ej. Cafetera)",
};
const DIBUJO: Record<TipoDeseo, Dibujo> = { cita: "corazon", viaje: "maleta", cosa: "frasco" };

interface Props {
  editar?: Deseo;
  alCerrar: () => void;
  alAnotarGasto: (inicial: Partial<Movimiento>) => void;
  avisar: Avisar;
  celebrar: Celebrar;
}

export function HojaDeseo({ editar, alCerrar, alAnotarGasto, avisar, celebrar }: Props) {
  const [tipo, setTipo] = useState<TipoDeseo>(editar?.tipo ?? "cita");
  const [nombre, setNombre] = useState(editar?.nombre ?? "");
  const [monto, setMonto] = useState(editar?.monto ? String(centavosAPesos(editar.monto)) : "");
  const [fecha, setFecha] = useState(editar?.fecha ?? "");
  const [enlace, setEnlace] = useState(editar?.enlace ?? "");
  const [nota, setNota] = useState(editar?.nota ?? "");
  const foto = useFotoElegida(editar?.foto);
  const limpio = nombre.trim();

  async function construir(): Promise<Deseo> {
    return {
      id: editar?.id ?? crypto.randomUUID(),
      nombre: limpio,
      tipo,
      monto: pesosACentavos(monto),
      nota: nota.trim() || null,
      enlace: enlace.trim() || null,
      fecha: fecha || null,
      foto: await foto.guardar(),
      cumplido: editar?.cumplido ?? null,
      creadoPor: editar?.creadoPor ?? personaLogueada(),
      creadoEn: editar?.creadoEn ?? new Date().toISOString(),
    };
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!limpio) return;
    await registrarDeseo(await construir());
    avisar(editar ? "Deseo guardado" : `${limpio} ya está en la lista`);
    alCerrar();
  }

  async function cumplir() {
    const deseo = await construir();
    await registrarDeseo({ ...deseo, cumplido: deseo.cumplido ? null : fechaLocalISO() });
    alCerrar();
    if (deseo.cumplido) return;
    celebrar({
      titulo: "¡Deseo cumplido!",
      texto: deseo.nombre,
      accion: {
        texto: "Anotar el gasto",
        alTocar: () =>
          alAnotarGasto({
            nota: deseo.nombre,
            monto: deseo.monto,
            categoria: tipo === "cosa" ? "Personal/Imprevistos" : "Salidas",
          }),
      },
    });
  }

  async function hacerCajita() {
    const deseo = await construir();
    await registrarDeseo(deseo);
    await cambiarConfig((c) => {
      const id = idNuevo(limpio, c.cajitas.map((x) => x.id));
      return {
        ...c,
        metasCajitas: { ...c.metasCajitas, [id]: pesosACentavos(monto) },
        cajitas: [
          ...c.cajitas,
          {
            id,
            nombre: limpio,
            dibujo: DIBUJO[tipo],
            color: PALETA[c.cajitas.length % PALETA.length],
            foto: deseo.foto,
            para: fecha || null,
            activa: true,
          },
        ],
      };
    });
    avisar(`Cajita lista: ${formatoPesos(pesosACentavos(monto))} para ${limpio}`);
    alCerrar();
  }

  async function borrar(deseo: Deseo) {
    await borrarDeseo(deseo.id);
    avisar(`${deseo.nombre} borrado`, { texto: "Deshacer", alTocar: () => void registrarDeseo(deseo) });
    alCerrar();
  }

  return (
    <Hoja titulo={editar ? "Editar deseo" : "Nuevo deseo"} alCerrar={alCerrar}>
      <form className="formulario" onSubmit={guardar}>
        <Selector etiqueta="Tipo" opciones={TIPOS} textos={NOMBRES} valor={tipo} alCambiar={setTipo} />
        <input
          className="campo"
          aria-label="Nombre"
          placeholder={EJEMPLOS[tipo]}
          maxLength={60}
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
        />
        <div className="fila-detalles">
          <label className="campo-con-titulo">
            Presupuesto
            <input
              className="campo"
              inputMode="decimal"
              placeholder="$"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value)}
            />
          </label>
          <label className="campo-con-titulo">
            Fecha (opcional)
            <input type="date" className="campo" value={fecha} onChange={(evento) => setFecha(evento.target.value)} />
          </label>
        </div>
        <input
          className="campo"
          inputMode="url"
          aria-label="Enlace"
          placeholder="Enlace (opcional)"
          value={enlace}
          onChange={(evento) => setEnlace(evento.target.value)}
        />
        <input
          className="campo"
          aria-label="Nota"
          placeholder="Nota (opcional)"
          value={nota}
          onChange={(evento) => setNota(evento.target.value)}
        />
        <CampoFoto foto={foto} avisar={avisar} />
        {editar && (
          <div className="fila-detalles">
            {!editar.cumplido && pesosACentavos(monto) > 0 && (
              <button type="button" className="boton-secundario" onClick={() => void hacerCajita()} disabled={!limpio}>
                Hacerle cajita
              </button>
            )}
            <button type="button" className="boton-secundario" onClick={() => void cumplir()} disabled={!limpio}>
              {editar.cumplido ? "Todavía no" : "¡Ya se nos hizo!"}
            </button>
          </div>
        )}
        <div className="hoja-acciones">
          {editar && (
            <button
              type="button"
              className="boton-secundario peligro"
              onClick={() => void borrar(editar)}
              aria-label="Borrar deseo"
            >
              <Icono nombre="basura" />
            </button>
          )}
          <button type="submit" className="boton-principal" disabled={!limpio}>
            Guardar
          </button>
        </div>
      </form>
    </Hoja>
  );
}
