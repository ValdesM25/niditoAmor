import { useState } from "react";
import type { Categoria, Config } from "../calculos/tipos";
import { cambiarConfig } from "../datos/acciones";
import { CATEGORIAS_FIJAS, PALETA, idNuevo } from "../utilidades/configuracion";
import type { Avisar } from "./Aviso";
import { ElegirColor } from "./ElegirEstilo";
import { Hoja } from "./Hoja";
import { Icono } from "./Icono";
import type { NombreIcono } from "./Icono";

const ICONOS: NombreIcono[] = [
  "comida", "cafe", "salidas", "transporte", "casa", "servicios", "personal", "salud", "mascota", "ropa",
  "regalo", "avion", "juego", "musica", "libro", "celular", "mudanza", "super", "estrella", "otro",
]; // prettier-ignore

interface Props {
  config: Config;
  id?: Categoria;
  alCerrar: () => void;
  avisar: Avisar;
}

export function HojaCategoria({ config, id, alCerrar, avisar }: Props) {
  const actual = config.categorias.find((categoria) => categoria.id === id);
  const [nombre, setNombre] = useState(actual?.nombre ?? "");
  const [icono, setIcono] = useState<NombreIcono>(actual?.icono ?? "estrella");
  const [color, setColor] = useState(actual?.color ?? PALETA[config.categorias.length % PALETA.length]);
  const limpio = nombre.trim();

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!limpio) return;
    await cambiarConfig((c) => {
      if (actual) {
        return { ...c, categorias: c.categorias.map((x) => (x.id === id ? { ...x, nombre: limpio, icono, color } : x)) };
      }
      const nuevoId = idNuevo(limpio, c.categorias.map((x) => x.id));
      return {
        ...c,
        categorias: [...c.categorias, { id: nuevoId, nombre: limpio, icono, color, activa: true }],
        reglaPresupuesto: { ...c.reglaPresupuesto, [nuevoId]: 0 },
      };
    });
    avisar(actual ? "Categoría guardada" : `${limpio} ya sale en Nuevo gasto`);
    alCerrar();
  }

  async function archivar() {
    if (!actual) return;
    const porcentaje = config.reglaPresupuesto[actual.id] ?? 0;
    await cambiarConfig((c) => {
      const reglaPresupuesto = { ...c.reglaPresupuesto };
      delete reglaPresupuesto[actual.id]; // su % queda libre para repartirse
      return { ...c, reglaPresupuesto, categorias: c.categorias.map((x) => (x.id === id ? { ...x, activa: false } : x)) };
    });
    avisar(porcentaje > 0 ? `${actual.nombre} archivada: repartan su ${porcentaje}%` : `${actual.nombre} archivada`);
    alCerrar();
  }

  return (
    <Hoja titulo={actual ? "Editar categoría" : "Nueva categoría"} alCerrar={alCerrar}>
      <form className="formulario" onSubmit={guardar}>
        <div className="vista-previa">
          <span className="insignia grande" style={{ background: color }}>
            <Icono nombre={icono} tamano={28} />
          </span>
          <input
            className="campo"
            aria-label="Nombre"
            placeholder="Nombre (ej. Mascota)"
            maxLength={20}
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
          />
        </div>
        <ElegirColor color={color} alCambiar={setColor} />
        <div className="iconos" role="group" aria-label="Ícono">
          {ICONOS.map((opcion) => (
            <button
              type="button"
              key={opcion}
              aria-label={opcion}
              aria-pressed={opcion === icono}
              onClick={() => setIcono(opcion)}
            >
              <Icono nombre={opcion} />
            </button>
          ))}
        </div>
        {actual && !CATEGORIAS_FIJAS.includes(actual.id) && (
          <button type="button" className="boton-texto" onClick={() => void archivar()}>
            Archivar (lo ya anotado se conserva)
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
