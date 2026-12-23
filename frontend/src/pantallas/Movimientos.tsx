import { useMemo, useState } from "react";
import {
  calcularAportePorPersona,
  calcularBalance,
  calcularBalanza,
  calcularBurnRate,
  calcularCumplimientoPresupuesto,
  calcularRealVsPlan,
  calcularRentaSobreIngreso,
  calcularRunway,
  calcularTasaAhorro,
  obtenerMesISO,
  sumarCongeladoTotal,
  sumarEgresosPorCategoria,
  sumarMontoPorCategoria,
  sumarMontoPorTipo,
} from "../calculos/calculos";
import { REGLAS_DE_AHORRO } from "../calculos/tipos";
import type { Movimiento } from "../calculos/tipos";
import type { Avisar } from "../componentes/Aviso";
import { Calendario } from "../componentes/Calendario";
import { Encabezado } from "../componentes/Encabezado";
import { FilaMovimiento } from "../componentes/FilaMovimiento";
import { Icono } from "../componentes/Icono";
import { Selector } from "../componentes/Selector";
import { borrarMovimiento, registrarMovimiento } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { estiloDe } from "../utilidades/categorias";
import { fechaLegible, formatoPesos, mesActualISO, mesLegible } from "../utilidades/formato";
import { agruparPorDia } from "../utilidades/movimientos";
import type { Hoja, Pantalla } from "../utilidades/navegacion";

const VISTAS = ["lista", "calendario", "resumen"] as const;
type VistaMes = (typeof VISTAS)[number];
const TEXTOS: Record<VistaMes, string> = { lista: "Lista", calendario: "Calendario", resumen: "Resumen" };

interface Props {
  datos: Datos;
  seccion?: string;
  ir: (pantalla: Pantalla, seccion?: string) => void;
  abrir: (hoja: Hoja) => void;
  avisar: Avisar;
}

export function Movimientos({ datos, seccion, ir, abrir, avisar }: Props) {
  const [mes, setMes] = useState(mesActualISO);
  const [vista, setVista] = useState<VistaMes>(seccion === "resumen" ? "resumen" : "lista");
  const [dia, setDia] = useState<string | null>(null);
  const { movimientos } = datos;

  const meses = useMemo(
    () => [...new Set([mesActualISO(), ...movimientos.map((mov) => obtenerMesISO(mov.fecha))])].sort(),
    [movimientos],
  );
  const posicion = meses.indexOf(mes);
  const delMes = useMemo(() => movimientos.filter((mov) => obtenerMesISO(mov.fecha) === mes), [movimientos, mes]);

  // En el calendario, el día que tocaron; sin escoger uno, el mes completo.
  const enPantalla = vista === "calendario" && dia?.startsWith(mes) ? delMes.filter((mov) => mov.fecha === dia) : delMes;

  async function borrar(movimiento: Movimiento) {
    await borrarMovimiento(movimiento.id);
    avisar("Movimiento borrado", { texto: "Deshacer", alTocar: () => void registrarMovimiento(movimiento) });
  }

  return (
    <>
      <Encabezado titulo="Movimientos" />

      <div className="selector-mes">
        <button
          type="button"
          className="boton-icono"
          aria-label="Mes anterior"
          disabled={posicion <= 0}
          onClick={() => setMes(meses[posicion - 1])}
        >
          <Icono nombre="atras" />
        </button>
        <strong aria-live="polite">{mesLegible(mes)}</strong>
        <button
          type="button"
          className="boton-icono"
          aria-label="Mes siguiente"
          disabled={posicion >= meses.length - 1}
          onClick={() => setMes(meses[posicion + 1])}
        >
          <Icono nombre="adelante" />
        </button>
      </div>

      <div className="totales-mes">
        <span>
          Gastaron <strong>{formatoPesos(sumarMontoPorTipo(delMes, "Egreso"))}</strong>
        </span>
        <span>
          Entraron <strong className="ingreso">{formatoPesos(sumarMontoPorTipo(delMes, "Ingreso"))}</strong>
        </span>
      </div>

      <Selector etiqueta="Vista" opciones={VISTAS} textos={TEXTOS} valor={vista} alCambiar={setVista} />

      {vista === "resumen" ? (
        <Resumen datos={datos} mes={mes} alVerWrapped={() => ir("wrapped", mes)} />
      ) : (
        <>
          {vista === "calendario" && (
            <Calendario mes={mes} movimientos={delMes} dia={dia} alElegir={(fecha) => setDia(fecha === dia ? null : fecha)} />
          )}
          {delMes.length === 0 && <p className="vacio">No hay movimientos en este mes.</p>}
          {vista === "calendario" && dia && !delMes.some((mov) => mov.fecha === dia) && dia.startsWith(mes) && (
            <p className="vacio">Ese día no gastaron nada.</p>
          )}
          {agruparPorDia(enPantalla).map((grupo) => (
            <section className="bloque" key={grupo.fecha}>
              <div className="titulo-con-accion">
                <h2>{fechaLegible(grupo.fecha)}</h2>
                {grupo.gastado > 0 && <span className="total-dia">{formatoPesos(grupo.gastado)}</span>}
              </div>
              <ul className="lista">
                {grupo.movimientos.map((movimiento) => (
                  <FilaMovimiento
                    key={movimiento.id}
                    movimiento={movimiento}
                    alTocar={() => abrir({ tipo: "movimiento", editar: movimiento })}
                    alBorrar={() => void borrar(movimiento)}
                  />
                ))}
              </ul>
            </section>
          ))}
          {delMes.length > 0 && <p className="ayuda">Toca uno para editarlo o reaccionar. Deslízalo a la izquierda para borrarlo.</p>}
        </>
      )}
    </>
  );
}

function porcentaje(valor: number): string {
  return `${Math.round(valor * 100)}%`;
}

function Resumen({ datos, mes, alVerWrapped }: { datos: Datos; mes: string; alVerWrapped: () => void }) {
  const { movimientos, congelados, config } = datos;
  const balanza = calcularBalanza(movimientos, config, mes);
  const aporte = calcularAportePorPersona(movimientos, config, mes);
  const gastoPorCategoria = sumarEgresosPorCategoria(movimientos, mes);

  // Con plan primero; luego lo que se gastó sin tener un porcentaje asignado.
  // Las reglas de ahorro no son gasto: su avance se ve en Metas.
  const conPlan = calcularRealVsPlan(movimientos, config, mes).filter(
    (fila) => !REGLAS_DE_AHORRO.includes(fila.categoria),
  );
  const sinPlan = Object.entries(gastoPorCategoria)
    .filter(([categoria]) => !(categoria in config.reglaPresupuesto))
    .map(([categoria, real]) => ({ categoria, real, plan: 0 }));
  const categorias = [...conPlan, ...sinPlan].filter((fila) => fila.real > 0 || fila.plan > 0);

  const ingresos = sumarMontoPorTipo(movimientos, "Ingreso");
  const ahorrado = sumarCongeladoTotal(congelados);
  const gastoMensual = calcularBurnRate(movimientos);
  const mesesCubiertos = calcularRunway(ahorrado, gastoMensual);
  const renta = calcularRentaSobreIngreso(sumarMontoPorCategoria(movimientos, "Renta"), ingresos);
  const balance = calcularBalance(movimientos);
  const cumplimiento = calcularCumplimientoPresupuesto(movimientos, config, mes);
  const mayorAporte = Math.max(1, aporte.mau.real, aporte.daya.real);

  return (
    <>
      <section className="tarjeta menta">
        <h2>¿Cómo vamos?</h2>
        {balanza ? (
          <>
            {(["mau", "daya"] as const).map((quien) => (
              <div className="aporte" key={quien}>
                <p>
                  <strong>{quien === "mau" ? "Mau" : "Daya"}</strong>
                  <span>
                    {formatoPesos(aporte[quien].real)} de {formatoPesos(aporte[quien].esperado)}
                  </span>
                </p>
                <div className="barra">
                  <div style={{ width: `${(aporte[quien].real / mayorAporte) * 100}%` }} />
                </div>
              </div>
            ))}
            <p className="nota-tarjeta">
              {balanza.deMas < 100
                ? "Van parejos según lo que gana cada quien."
                : `${balanza.puso} puso ${formatoPesos(balanza.deMas)} más de lo que le toca según sus ingresos.`}
            </p>
          </>
        ) : (
          <p className="nota-tarjeta">Aparece cuando haya gastos en el mes y sus ingresos estén en Ajustes.</p>
        )}
      </section>

      <section className="bloque">
        <div className="titulo-con-accion">
          <h2>En qué se va</h2>
          {cumplimiento > 0 && <span className="total-dia">{porcentaje(cumplimiento)} del plan</span>}
        </div>
        {categorias.length === 0 && <p className="vacio">Todavía no hay gastos ni plan para este mes.</p>}
        <ul className="lista">
          {categorias.map(({ categoria, real, plan }) => {
            const estilo = estiloDe(categoria);
            const excedido = plan > 0 && real > plan;
            return (
              <li className="fila-categoria" key={categoria}>
                <span className="insignia" style={{ background: estilo.color }}>
                  <Icono nombre={estilo.icono} tamano={20} />
                </span>
                <div>
                  <p>
                    <strong>{estilo.corto}</strong>
                    <span className="cifra">{formatoPesos(real)}</span>
                  </p>
                  <div className={excedido ? "barra excedida" : "barra"}>
                    <div style={{ width: `${plan > 0 ? Math.min(1, real / plan) * 100 : 100}%` }} />
                  </div>
                  <p className={excedido ? "fila-detalle excedido" : "fila-detalle"}>
                    {plan <= 0
                      ? "Sin plan asignado"
                      : excedido
                        ? `Se pasaron por ${formatoPesos(real - plan)}`
                        : `Quedan ${formatoPesos(plan - real)} de ${formatoPesos(plan)}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {categorias.some((fila) => fila.real > 0) && (
        <button type="button" className="tarjeta-recibo tranquila" onClick={alVerWrapped}>
          <Icono nombre="estrella" />
          <span>Ver {mesLegible(mes)} en historias</span>
          <Icono nombre="adelante" tamano={18} />
        </button>
      )}

      <section className="bloque">
        <h2>En general</h2>
        <ul className="lista frases">
          {gastoMensual > 0 && (
            <li>
              Gastan en promedio <strong>{formatoPesos(gastoMensual)}</strong> al mes.
            </li>
          )}
          {gastoMensual > 0 && ahorrado > 0 && (
            <li>
              Si dejaran de ganar hoy, lo ahorrado les alcanza para <strong>{mesesCubiertos.toFixed(1)} meses</strong>.
            </li>
          )}
          {ingresos > 0 && (
            <>
              <li>
                Han ahorrado el <strong>{porcentaje(calcularTasaAhorro(ahorrado, ingresos))}</strong> de lo que han ganado.
              </li>
              <li className={renta.alerta ? "excedido" : undefined}>
                La renta se ha llevado el <strong>{porcentaje(renta.proporcion)}</strong> de lo que han ganado
                {renta.alerta && ", más de lo recomendable"}.
              </li>
              <li>
                Entre lo que entró y lo que salió van{" "}
                <strong className={balance < 0 ? "excedido" : "ingreso"}>{formatoPesos(balance)}</strong>.
              </li>
            </>
          )}
          {gastoMensual === 0 && ingresos === 0 && <li>Con sus primeros movimientos van a aparecer datos aquí.</li>}
        </ul>
      </section>
    </>
  );
}
