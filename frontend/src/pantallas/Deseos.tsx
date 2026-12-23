import type { Deseo } from "../calculos/tipos";
import { Icono } from "../componentes/Icono";
import { useFoto } from "../datos/useFoto";
import { ICONO_DESEO, enlaceSeguro } from "../utilidades/deseos";
import { fechaLegible, formatoPesos } from "../utilidades/formato";
import type { Hoja } from "../utilidades/navegacion";

const COLOR = { cita: "#f5b5e0", viaje: "#a5dff2", cosa: "#ffe48a" };

// Primero lo que ya tiene fecha (lo más próximo arriba), luego lo más nuevo.
function porFecha(a: Deseo, b: Deseo): number {
  if (a.fecha && b.fecha) return a.fecha.localeCompare(b.fecha);
  if (a.fecha || b.fecha) return a.fecha ? -1 : 1;
  return b.creadoEn.localeCompare(a.creadoEn);
}

export function Deseos({ deseos, abrir }: { deseos: Deseo[]; abrir: (hoja: Hoja) => void }) {
  const pendientes = deseos.filter((deseo) => !deseo.cumplido).sort(porFecha);
  const cumplidos = deseos.filter((deseo) => deseo.cumplido).sort((a, b) => b.cumplido!.localeCompare(a.cumplido!));
  const total = pendientes.reduce((acc, deseo) => acc + deseo.monto, 0);

  return (
    <>
      <button type="button" className="boton-agregar" onClick={() => abrir({ tipo: "deseo" })}>
        <Icono nombre="mas" /> Nuevo deseo
      </button>
      {deseos.length === 0 && (
        <p className="vacio">Citas, viajes y cosas que se les antojen. Aquí no se les olvida ninguna.</p>
      )}
      {pendientes.length > 0 && (
        <section>
          <ul className="lista">
            {pendientes.map((deseo) => (
              <FilaDeseo key={deseo.id} deseo={deseo} alTocar={() => abrir({ tipo: "deseo", editar: deseo })} />
            ))}
          </ul>
          {total > 0 && <p className="ayuda">Cumplirlos todos cuesta {formatoPesos(total)}.</p>}
        </section>
      )}
      {cumplidos.length > 0 && (
        <section className="bloque">
          <h2>Ya se les hizo</h2>
          <ul className="lista">
            {cumplidos.map((deseo) => (
              <FilaDeseo key={deseo.id} deseo={deseo} alTocar={() => abrir({ tipo: "deseo", editar: deseo })} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function FilaDeseo({ deseo, alTocar }: { deseo: Deseo; alTocar: () => void }) {
  const foto = useFoto(deseo.foto);
  const enlace = enlaceSeguro(deseo.enlace);
  const cuando = deseo.cumplido ?? deseo.fecha;
  const detalle = [cuando && fechaLegible(cuando), deseo.nota || `Idea de ${deseo.creadoPor}`].filter(Boolean).join(" · ");

  return (
    <li className="fila-deseo">
      <button type="button" className="fila" onClick={alTocar}>
        {foto ? (
          <img className="insignia mediana" src={foto} alt="" />
        ) : (
          <span className="insignia mediana" style={{ background: COLOR[deseo.tipo] }}>
            <Icono nombre={deseo.cumplido ? "palomita" : ICONO_DESEO[deseo.tipo]} tamano={24} />
          </span>
        )}
        <span className="fila-texto">
          <span className="fila-titulo">{deseo.nombre}</span>
          <span className="fila-detalle">{detalle}</span>
        </span>
        {deseo.monto > 0 && <span className="cifra">{formatoPesos(deseo.monto)}</span>}
      </button>
      {enlace && (
        <a className="boton-texto" href={enlace} target="_blank" rel="noopener noreferrer" aria-label={`Abrir enlace de ${deseo.nombre}`}>
          Ver
        </a>
      )}
    </li>
  );
}
