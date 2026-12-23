import { personaLogueada } from "../auth/sesion";
import {
  calcularAvanceCajita,
  calcularBalanza,
  calcularDisponible,
  obtenerMesISO,
  sumarCongeladoPorCajita,
} from "../calculos/calculos";
import { mesAnterior } from "../calculos/wrapped";
import type { Servicio } from "../calculos/tipos";
import type { Avisar } from "../componentes/Aviso";
import { FilaMovimiento } from "../componentes/FilaMovimiento";
import { Icono } from "../componentes/Icono";
import { borrarMovimiento, pagarServicio } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { ICONO_DESEO } from "../utilidades/deseos";
import { diasEntre, diasLegibles, fechaLegible, fechaLocalISO, formatoPesos, mesLegible, sumarDias } from "../utilidades/formato";
import type { Hoja, Pantalla } from "../utilidades/navegacion";
import { ordenarPorFecha } from "../utilidades/movimientos";
import { ordenarRecibos } from "../utilidades/recibos";

const DIAS_PARA_ANUNCIAR = 14;
const DIAS_DE_WRAPPED = 7;

interface Props {
  datos: Datos;
  ir: (pantalla: Pantalla, seccion?: string) => void;
  abrir: (hoja: Hoja) => void;
  avisar: Avisar;
}

export function Inicio({ datos, ir, abrir, avisar }: Props) {
  const { movimientos, congelados, servicios, deseos, config } = datos;
  const hoy = fechaLocalISO();
  const mes = obtenerMesISO(hoy);
  const { presupuesto, gastado, restante, diasRestantes, porDia } = calcularDisponible(movimientos, config, hoy);
  const balanza = calcularBalanza(movimientos, config, mes);

  // La primera cajita que no hayan llenado; si ya llenaron todas, la primera.
  const cajitas = config.cajitas
    .filter((cajita) => cajita.activa)
    .map((cajita) => ({
      ...cajita,
      meta: config.metasCajitas[cajita.id] ?? 0,
      ahorrado: sumarCongeladoPorCajita(congelados, cajita.id),
    }));
  const cajita = cajitas.find(({ meta, ahorrado }) => ahorrado < meta) ?? cajitas[0];

  const planes = deseos
    .filter((d) => d.fecha && !d.cumplido && d.fecha >= hoy && d.fecha <= sumarDias(hoy, DIAS_PARA_ANUNCIAR))
    .sort((a, b) => a.fecha!.localeCompare(b.fecha!));

  const mesPasado = mesAnterior(mes);
  const hayWrapped =
    Number(hoy.slice(8)) <= DIAS_DE_WRAPPED && movimientos.some((mov) => obtenerMesISO(mov.fecha) === mesPasado);

  const proximo = ordenarRecibos(servicios, movimientos).find((recibo) => !recibo.pagado);
  const recientes = ordenarPorFecha(movimientos).slice(0, 4);

  async function pagar(servicio: Servicio) {
    const pago = await pagarServicio(servicio);
    navigator.vibrate?.(20);
    avisar(`${servicio.nombre} pagado`, { texto: "Deshacer", alTocar: () => void borrarMovimiento(pago.id) });
  }

  return (
    <>
      <section className="portada">
        <header>
          <h1>{mesLegible(mes)}</h1>
          <button type="button" className="avatar" onClick={() => ir("ajustes")} aria-label="Ajustes">
            {personaLogueada()[0]}
          </button>
        </header>
        {presupuesto > 0 ? (
          <>
            <p>{restante >= 0 ? "Les queda" : "Se pasaron por"}</p>
            <p className="portada-monto">{formatoPesos(Math.abs(restante))}</p>
            <div className="barra" role="img" aria-label={`Llevan ${formatoPesos(gastado)} de ${formatoPesos(presupuesto)}`}>
              <div style={{ width: `${Math.min(1, gastado / presupuesto) * 100}%` }} />
            </div>
            <p className="portada-pie">
              <span>{restante >= 0 ? `${formatoPesos(porDia)} al día` : `De ${formatoPesos(presupuesto)} planeados`}</span>
              <span>{diasRestantes === 1 ? "Último día" : `Quedan ${diasRestantes} días`}</span>
            </p>
          </>
        ) : (
          <>
            <p>Llevan gastado</p>
            <p className="portada-monto">{formatoPesos(gastado)}</p>
            <button type="button" className="boton-portada" onClick={() => ir("ajustes")}>
              Pongan sus ingresos para ver cuánto les queda
            </button>
          </>
        )}
      </section>

      <div className="grid-datos">
        <button type="button" className="dato" style={{ background: cajita.color }} onClick={() => ir("metas")}>
          <span>{cajita.nombre}</span>
          <strong>{Math.round(calcularAvanceCajita(cajita.ahorrado, cajita.meta) * 100)}%</strong>
          <span>
            {cajita.meta <= 0
              ? "Falta ponerle meta"
              : cajita.ahorrado >= cajita.meta
                ? "¡Meta lograda!"
                : `Faltan ${formatoPesos(cajita.meta - cajita.ahorrado)}`}
          </span>
        </button>
        <button type="button" className="dato menta" onClick={() => ir("movimientos", "resumen")}>
          <span>¿Cómo vamos?</span>
          <strong>{balanza ? (balanza.deMas < 100 ? "Parejos" : `+${formatoPesos(balanza.deMas)}`) : "—"}</strong>
          <span>
            {!balanza ? "Sin gastos este mes" : balanza.deMas < 100 ? "Cada quien lo suyo" : `${balanza.puso} puso de más`}
          </span>
        </button>
      </div>

      {proximo ? (
        <section className="tarjeta-recibo">
          <button type="button" className="recibo-info" onClick={() => ir("recibos")}>
            <Icono nombre="recibo" />
            <span>
              <strong>
                {proximo.servicio.nombre}, {diasLegibles(proximo.dias)}
              </strong>
              {formatoPesos(proximo.servicio.montoEstimado)}
            </span>
          </button>
          <button type="button" className="boton-oscuro" onClick={() => void pagar(proximo.servicio)}>
            Ya pagué
          </button>
        </section>
      ) : (
        <button type="button" className="tarjeta-recibo tranquila" onClick={() => ir("recibos")}>
          <Icono nombre="recibo" />
          <span>{servicios.length > 0 ? "Todos los recibos están pagados" : "Agreguen sus recibos fijos"}</span>
          <Icono nombre="adelante" tamano={18} />
        </button>
      )}

      {hayWrapped && (
        <button type="button" className="tarjeta-recibo tranquila destacada" onClick={() => ir("wrapped", mesPasado)}>
          <Icono nombre="estrella" />
          <span>Ya está su resumen de {mesLegible(mesPasado).toLowerCase()}</span>
          <Icono nombre="adelante" tamano={18} />
        </button>
      )}

      {planes.map((deseo) => (
        <button
          type="button"
          className="tarjeta-recibo tranquila"
          key={deseo.id}
          onClick={() => abrir({ tipo: "deseo", editar: deseo })}
        >
          <Icono nombre={ICONO_DESEO[deseo.tipo]} />
          <span>
            {deseo.nombre}, {diasLegibles(diasEntre(hoy, deseo.fecha!))}
          </span>
          <Icono nombre="adelante" tamano={18} />
        </button>
      ))}

      <section className="bloque">
        <div className="titulo-con-accion">
          <h2>{recientes[0]?.fecha === hoy ? "Hoy" : "Lo último"}</h2>
          {recientes.length > 0 && (
            <button type="button" className="boton-texto" onClick={() => ir("movimientos")}>
              Ver todo
            </button>
          )}
        </div>
        {recientes.length === 0 && <p className="vacio">Aquí van a aparecer sus gastos. Toquen el botón de más para el primero.</p>}
        <ul className="lista">
          {recientes.map((movimiento, indice) => {
            const cambiaDia = indice > 0 && movimiento.fecha !== recientes[indice - 1].fecha;
            return [
              cambiaDia && (
                <li className="separador-dia" key={`dia-${movimiento.fecha}`}>
                  {fechaLegible(movimiento.fecha, hoy)}
                </li>
              ),
              <FilaMovimiento
                key={movimiento.id}
                movimiento={movimiento}
                alTocar={() => abrir({ tipo: "movimiento", editar: movimiento })}
              />,
            ];
          })}
        </ul>
      </section>
    </>
  );
}
