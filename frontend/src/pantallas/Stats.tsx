import { useEffect, useMemo, useState } from "react";
import {
  calcularAvanceCajita,
  calcularBalance,
  calcularBurnRate,
  calcularCumplimientoPresupuesto,
  calcularRealVsPlan,
  calcularRentaSobreIngreso,
  calcularRitmoSemanalCajita,
  calcularRunway,
  calcularTasaAhorro,
  obtenerMesISO,
  sumarCongeladoPorCajita,
  sumarCongeladoTotal,
  sumarEgresosPorCategoria,
  sumarMontoPorCategoria,
  sumarMontoPorTipo,
} from "../calculos/calculos";
import { eliminarMovimientoRemoto } from "../api/cliente";
import type { Config, Congelado, Movimiento } from "../calculos/tipos";
import { eliminarMovimiento, obtenerCongelados, obtenerConfig, obtenerMovimientos, quitarDeColaSync } from "../almacenamiento/db";
import { formatoPesos, mesActualISO } from "../utilidades/formato";

const SIMBOLO_ESTADO: Record<string, string> = {
  "En plan": "✓",
  Excedido: "⚠",
  "Sin datos": "—",
};

const ICONO_KPI: Record<string, string> = {
  burnRate: "🔥",
  runway: "🧭",
  avanceColchon: "📦",
  tasaAhorro: "💰",
  rentaSobreIngreso: "🏠",
  ritmoSemanalColchon: "📅",
  balance: "⚖️",
  cumplimientoPresupuesto: "🎯",
};

function formatoPorcentaje(valor: number): string {
  if (!Number.isFinite(valor)) return "∞";
  return `${Math.round(valor * 100)}%`;
}

function mesLegible(mesISO: string): string {
  const [anio, mes] = mesISO.split("-").map(Number);
  const fecha = new Date(anio, mes - 1, 1);
  return fecha.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
}

export function Stats() {
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [congelados, setCongelados] = useState<Congelado[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [mesSeleccionado, setMesSeleccionado] = useState(mesActualISO());
  const [borrando, setBorrando] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargarDatos() {
    obtenerMovimientos().then(setMovimientos);
    obtenerCongelados().then(setCongelados);
    obtenerConfig().then(setConfig);
  }

  useEffect(() => {
    cargarDatos();
  }, []);

  async function manejarEliminar(mov: Movimiento) {
    setBorrando(mov.id);
    setMensaje(null);
    try {
      await eliminarMovimientoRemoto(mov.id);
      await eliminarMovimiento(mov.id);
      await quitarDeColaSync(mov.id);
      await cargarDatos();
    } catch {
      setMensaje("No se pudo borrar — revisa tu conexión e intenta de nuevo.");
    } finally {
      setBorrando(null);
    }
  }

  const meses = useMemo(() => {
    const unicos = new Set(movimientos.map((mov) => obtenerMesISO(mov.fecha)));
    unicos.add(mesActualISO());
    return Array.from(unicos).sort().reverse();
  }, [movimientos]);

  const kpis = useMemo(() => {
    if (!config) return null;

    const totalIngresos = sumarMontoPorTipo(movimientos, "Ingreso");
    const totalCongelado = sumarCongeladoTotal(congelados);
    const gastoRenta = sumarMontoPorCategoria(movimientos, "Renta");
    const ahorradoColchon = sumarCongeladoPorCajita(congelados, "Colchón mudanza");
    const metaColchon = config.metasCajitas["Colchón mudanza"];
    const burnRate = calcularBurnRate(movimientos);

    return {
      burnRate,
      runway: calcularRunway(totalCongelado, burnRate),
      avanceColchon: calcularAvanceCajita(ahorradoColchon, metaColchon),
      tasaAhorro: calcularTasaAhorro(totalCongelado, totalIngresos),
      rentaSobreIngreso: calcularRentaSobreIngreso(gastoRenta, totalIngresos),
      ritmoSemanalColchon: calcularRitmoSemanalCajita(metaColchon, ahorradoColchon, config.semanasParaMudanza),
      balance: calcularBalance(movimientos),
      cumplimientoPresupuesto: calcularCumplimientoPresupuesto(movimientos, config, mesSeleccionado),
    };
  }, [movimientos, congelados, config, mesSeleccionado]);

  const realVsPlan = useMemo(() => {
    if (!config) return [];
    return calcularRealVsPlan(movimientos, config, mesSeleccionado);
  }, [movimientos, config, mesSeleccionado]);

  const gastoPorCategoria = useMemo(
    () => sumarEgresosPorCategoria(movimientos, mesSeleccionado),
    [movimientos, mesSeleccionado],
  );

  const maximoGastoCategoria = Math.max(1, ...Object.values(gastoPorCategoria));

  const movimientosDelMes = useMemo(
    () =>
      movimientos
        .filter((mov) => obtenerMesISO(mov.fecha) === mesSeleccionado)
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [movimientos, mesSeleccionado],
  );

  if (!config || !kpis) {
    return (
      <div className="pantalla pantalla-stats pantalla-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando...</p>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-stats">
      <div className="grid-kpis">
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.burnRate}
          </span>
          <span className="etiqueta-kpi">Gasto mensual (burn rate)</span>
          <span className="valor-kpi">{formatoPesos(kpis.burnRate)}/mes</span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.runway}
          </span>
          <span className="etiqueta-kpi">Runway (meses cubiertos)</span>
          <span className="valor-kpi">
            {Number.isFinite(kpis.runway) ? `${kpis.runway.toFixed(1)} meses` : "∞"}
          </span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.avanceColchon}
          </span>
          <span className="etiqueta-kpi">Avance al colchón</span>
          <span className="valor-kpi">{formatoPorcentaje(kpis.avanceColchon)}</span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.tasaAhorro}
          </span>
          <span className="etiqueta-kpi">Tasa de ahorro</span>
          <span className="valor-kpi">{formatoPorcentaje(kpis.tasaAhorro)}</span>
        </div>
        <div className={`tarjeta-kpi ${kpis.rentaSobreIngreso.alerta ? "alerta" : ""}`}>
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.rentaSobreIngreso}
          </span>
          <span className="etiqueta-kpi">Renta / ingreso</span>
          <span className="valor-kpi">
            {formatoPorcentaje(kpis.rentaSobreIngreso.proporcion)} {kpis.rentaSobreIngreso.alerta && "⚠"}
          </span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.ritmoSemanalColchon}
          </span>
          <span className="etiqueta-kpi">Ritmo semanal (colchón)</span>
          <span className="valor-kpi">{formatoPesos(Math.max(0, kpis.ritmoSemanalColchon))}/sem</span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.balance}
          </span>
          <span className="etiqueta-kpi">Balance (ingresos − egresos)</span>
          <span className={`valor-kpi ${kpis.balance < 0 ? "valor-egreso" : "valor-ingreso"}`}>
            {formatoPesos(kpis.balance)}
          </span>
        </div>
        <div className="tarjeta-kpi">
          <span className="icono-kpi" aria-hidden="true">
            {ICONO_KPI.cumplimientoPresupuesto}
          </span>
          <span className="etiqueta-kpi">Cumplimiento de presupuesto</span>
          <span className="valor-kpi">{formatoPorcentaje(kpis.cumplimientoPresupuesto)}</span>
        </div>
      </div>

      <div className="selector-mes">
        <label htmlFor="mes">Mes</label>
        <div className="envoltura-select">
          <select id="mes" value={mesSeleccionado} onChange={(evento) => setMesSeleccionado(evento.target.value)}>
            {meses.map((mes) => (
              <option key={mes} value={mes}>
                {mesLegible(mes)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <h2 className="seccion-titulo">Real vs plan</h2>
      <div className="lista-real-vs-plan">
        {realVsPlan.map((fila) => (
          <div className="fila-real-plan" key={fila.categoria}>
            <div className="fila-real-plan-encabezado">
              <span className="fila-categoria">
                {fila.categoria} <span className="fila-porcentaje">· {fila.porcentaje}%</span>
              </span>
              <span
                className={`semaforo semaforo-${fila.estado === "Excedido" ? "malo" : fila.estado === "En plan" ? "bueno" : "neutro"}`}
              >
                {SIMBOLO_ESTADO[fila.estado]} {fila.estado}
              </span>
            </div>
            <div className="fila-real-plan-montos">
              <span>
                Real: <strong>{formatoPesos(fila.real)}</strong>
              </span>
              <span>
                Plan: <strong>{formatoPesos(fila.plan)}</strong>
              </span>
            </div>
          </div>
        ))}
        {realVsPlan.length === 0 && <p className="sin-datos">Sin datos para este mes.</p>}
      </div>

      <h2 className="seccion-titulo">Gasto del mes por categoría</h2>
      <div className="grafica-barras">
        {Object.entries(gastoPorCategoria).map(([categoria, monto]) => (
          <div className="fila-barra" key={categoria}>
            <div className="fila-barra-encabezado">
              <span className="etiqueta-barra">{categoria}</span>
              <span className="valor-barra">{formatoPesos(monto)}</span>
            </div>
            <div className="pista-barra">
              <div className="barra" style={{ width: `${(monto / maximoGastoCategoria) * 100}%` }} />
            </div>
          </div>
        ))}
        {Object.keys(gastoPorCategoria).length === 0 && <p className="sin-datos">Sin gastos registrados este mes.</p>}
      </div>

      <h2 className="seccion-titulo">Movimientos del mes</h2>
      <div className="lista-movimientos">
        {movimientosDelMes.map((mov) => (
          <div className="fila-movimiento" key={mov.id}>
            <div className="fila-movimiento-info">
              <span className={mov.tipo === "Egreso" ? "valor-egreso" : "valor-ingreso"}>
                {formatoPesos(mov.monto)}
              </span>
              <span className="fila-movimiento-detalle">
                {mov.categoria} · {mov.quien} · {mov.fecha}
                {mov.nota && ` · ${mov.nota}`}
              </span>
            </div>
            <button
              type="button"
              className="boton-borrar"
              onClick={() => manejarEliminar(mov)}
              disabled={borrando === mov.id}
              aria-label="Borrar movimiento"
            >
              {borrando === mov.id ? "..." : "🗑️"}
            </button>
          </div>
        ))}
        {movimientosDelMes.length === 0 && <p className="sin-datos">Sin movimientos este mes.</p>}
      </div>
      {mensaje && <p className="ajustes-mensaje">{mensaje}</p>}
    </div>
  );
}
