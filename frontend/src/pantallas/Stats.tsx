import { useEffect, useMemo, useState } from "react";
import {
  calcularAvanceCajita,
  calcularBurnRate,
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
import type { Config, Congelado, Movimiento } from "../calculos/tipos";
import { obtenerCongelados, obtenerConfig, obtenerMovimientos } from "../almacenamiento/db";
import { formatoPesos, mesActualISO } from "../utilidades/formato";

const SIMBOLO_ESTADO: Record<string, string> = {
  "En plan": "✓",
  Excedido: "⚠",
  "Sin datos": "—",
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

  useEffect(() => {
    obtenerMovimientos().then(setMovimientos);
    obtenerCongelados().then(setCongelados);
    obtenerConfig().then(setConfig);
  }, []);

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
    };
  }, [movimientos, congelados, config]);

  const realVsPlan = useMemo(() => {
    if (!config) return [];
    return calcularRealVsPlan(movimientos, config, mesSeleccionado);
  }, [movimientos, config, mesSeleccionado]);

  const gastoPorCategoria = useMemo(
    () => sumarEgresosPorCategoria(movimientos, mesSeleccionado),
    [movimientos, mesSeleccionado],
  );

  const maximoGastoCategoria = Math.max(1, ...Object.values(gastoPorCategoria));

  if (!config || !kpis) {
    return (
      <div className="pantalla pantalla-stats">
        <p>Cargando...</p>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-stats">
      <div className="grid-kpis">
        <div className="tarjeta-kpi">
          <span className="etiqueta-kpi">Burn rate</span>
          <span className="valor-kpi">{formatoPesos(kpis.burnRate)}/mes</span>
        </div>
        <div className="tarjeta-kpi">
          <span className="etiqueta-kpi">Runway</span>
          <span className="valor-kpi">
            {Number.isFinite(kpis.runway) ? `${kpis.runway.toFixed(1)} meses` : "∞"}
          </span>
        </div>
        <div className="tarjeta-kpi">
          <span className="etiqueta-kpi">Avance al colchón</span>
          <span className="valor-kpi">{formatoPorcentaje(kpis.avanceColchon)}</span>
        </div>
        <div className="tarjeta-kpi">
          <span className="etiqueta-kpi">Tasa de ahorro</span>
          <span className="valor-kpi">{formatoPorcentaje(kpis.tasaAhorro)}</span>
        </div>
        <div className={`tarjeta-kpi ${kpis.rentaSobreIngreso.alerta ? "alerta" : ""}`}>
          <span className="etiqueta-kpi">Renta / ingreso</span>
          <span className="valor-kpi">
            {formatoPorcentaje(kpis.rentaSobreIngreso.proporcion)} {kpis.rentaSobreIngreso.alerta && "⚠"}
          </span>
        </div>
        <div className="tarjeta-kpi">
          <span className="etiqueta-kpi">Ritmo semanal (colchón)</span>
          <span className="valor-kpi">{formatoPesos(Math.max(0, kpis.ritmoSemanalColchon))}/sem</span>
        </div>
      </div>

      <div className="selector-mes">
        <label htmlFor="mes">Mes:</label>
        <select id="mes" value={mesSeleccionado} onChange={(evento) => setMesSeleccionado(evento.target.value)}>
          {meses.map((mes) => (
            <option key={mes} value={mes}>
              {mesLegible(mes)}
            </option>
          ))}
        </select>
      </div>

      <h2>Real vs plan</h2>
      <table className="tabla-real-vs-plan">
        <thead>
          <tr>
            <th>Categoría</th>
            <th>Real</th>
            <th>Plan</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {realVsPlan.map((fila) => (
            <tr key={fila.categoria}>
              <td>{fila.categoria}</td>
              <td>{formatoPesos(fila.real)}</td>
              <td>{formatoPesos(fila.plan)}</td>
              <td className={`semaforo semaforo-${fila.estado === "Excedido" ? "malo" : fila.estado === "En plan" ? "bueno" : "neutro"}`}>
                {SIMBOLO_ESTADO[fila.estado]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Gasto del mes por categoría</h2>
      <div className="grafica-barras">
        {Object.entries(gastoPorCategoria).map(([categoria, monto]) => (
          <div className="fila-barra" key={categoria}>
            <span className="etiqueta-barra">{categoria}</span>
            <div className="pista-barra">
              <div className="barra" style={{ width: `${(monto / maximoGastoCategoria) * 100}%` }} />
            </div>
            <span className="valor-barra">{formatoPesos(monto)}</span>
          </div>
        ))}
        {Object.keys(gastoPorCategoria).length === 0 && <p>Sin gastos registrados este mes.</p>}
      </div>
    </div>
  );
}
