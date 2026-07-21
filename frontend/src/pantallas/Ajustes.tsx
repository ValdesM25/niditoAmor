import { useEffect, useState } from "react";
import { eliminarServicioRemoto, exportarCsvRemoto, guardarConfigRemota } from "../api/cliente";
import {
  encolarSync,
  eliminarServicio,
  guardarConfig,
  guardarMovimiento,
  guardarServicio,
  obtenerConfig,
  obtenerServicios,
} from "../almacenamiento/db";
import { CATEGORIAS_EGRESO } from "../calculos/tipos";
import type { Cajita, CategoriaEgreso, Config, Movimiento, Servicio } from "../calculos/tipos";
import { usuarioActual } from "../auth/sesion";
import { sincronizar } from "../sincronizacion/sync";
import { centavosAPesos, formatoPesos, pesosACentavos } from "../utilidades/formato";

// Nombres de categorías más largos que no caben en una sola línea junto al %.
const ETIQUETAS_REGLA: Record<string, string> = {
  "Ahorro/patrimonio": "Ahorro / patrimonio",
  "Fondo de emergencia": "Fondo de emergencia",
  "Personal/Imprevistos": "Personal / imprevistos",
};

// Días que faltan hasta el próximo día-de-pago de este mes (o del que sigue,
// si ya pasó este mes).
function diasParaElProximoPago(diaDePago: number): number {
  const hoy = new Date();
  let objetivo = new Date(hoy.getFullYear(), hoy.getMonth(), diaDePago);
  if (objetivo < hoy) objetivo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, diaDePago);
  return Math.round((objetivo.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}

export function Ajustes() {
  const [ingresoMau, setIngresoMau] = useState("");
  const [ingresoDaya, setIngresoDaya] = useState("");
  const [reglaPresupuesto, setReglaPresupuesto] = useState<Record<string, string>>({});
  const [metasCajitas, setMetasCajitas] = useState<Record<string, string>>({});
  const [semanasParaMudanza, setSemanasParaMudanza] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [nombreServicio, setNombreServicio] = useState("");
  const [categoriaServicio, setCategoriaServicio] = useState<CategoriaEgreso>("Servicios");
  const [montoServicio, setMontoServicio] = useState("");
  const [diaServicio, setDiaServicio] = useState("");

  async function cargarServicios() {
    const lista = await obtenerServicios();
    setServicios(lista.sort((a, b) => diasParaElProximoPago(a.diaDePago) - diasParaElProximoPago(b.diaDePago)));
  }

  useEffect(() => {
    obtenerConfig().then((config) => {
      setIngresoMau(String(centavosAPesos(config.ingresoMau)));
      setIngresoDaya(String(centavosAPesos(config.ingresoDaya)));
      setReglaPresupuesto(
        Object.fromEntries(Object.entries(config.reglaPresupuesto).map(([cat, pct]) => [cat, String(pct)])),
      );
      setMetasCajitas(
        Object.fromEntries(Object.entries(config.metasCajitas).map(([caj, monto]) => [caj, String(centavosAPesos(monto))])),
      );
      setSemanasParaMudanza(String(config.semanasParaMudanza));
      setCargando(false);
    });
    cargarServicios();
  }, []);

  async function agregarServicio() {
    const dia = Number(diaServicio);
    if (!nombreServicio.trim() || dia < 1 || dia > 31) return;
    const servicio: Servicio = {
      id: crypto.randomUUID(),
      nombre: nombreServicio.trim(),
      categoria: categoriaServicio,
      montoEstimado: pesosACentavos(montoServicio),
      diaDePago: dia,
    };
    await guardarServicio(servicio);
    await encolarSync({ id: servicio.id, entidad: "servicio", payload: servicio });
    void sincronizar();
    setNombreServicio("");
    setMontoServicio("");
    setDiaServicio("");
    await cargarServicios();
  }

  async function marcarPagado(servicio: Servicio) {
    const movimiento: Movimiento = {
      id: crypto.randomUUID(),
      fecha: new Date().toISOString().slice(0, 10),
      tipo: "Egreso",
      categoria: servicio.categoria,
      quien: usuarioActual() === "Daya" ? "Daya" : "Mau",
      monto: servicio.montoEstimado,
      nota: `Pago: ${servicio.nombre}`,
      creadoPor: usuarioActual() ?? "desconocido",
      creadoEn: new Date().toISOString(),
    };
    await guardarMovimiento(movimiento);
    await encolarSync({ id: movimiento.id, entidad: "movimiento", payload: movimiento });
    void sincronizar();
    setMensaje(`Registrado: pagaste ${servicio.nombre}.`);
    setTimeout(() => setMensaje(null), 3000);
  }

  async function borrarServicio(servicio: Servicio) {
    try {
      await eliminarServicioRemoto(servicio.id);
    } catch {
      setMensaje("No se pudo borrar — revisa tu conexión e intenta de nuevo.");
      return;
    }
    await eliminarServicio(servicio.id);
    await cargarServicios();
  }

  const sumaPorcentajes = Object.values(reglaPresupuesto).reduce((acc, v) => acc + (Number(v) || 0), 0);

  function construirConfig(): Config {
    return {
      ingresoMau: pesosACentavos(ingresoMau),
      ingresoDaya: pesosACentavos(ingresoDaya),
      reglaPresupuesto: Object.fromEntries(
        Object.entries(reglaPresupuesto).map(([cat, pct]) => [cat, Number(pct) || 0]),
      ),
      metasCajitas: Object.fromEntries(
        Object.entries(metasCajitas).map(([caj, monto]) => [caj, pesosACentavos(monto)]),
      ) as Record<Cajita, number>,
      semanasParaMudanza: Number(semanasParaMudanza) || 0,
    };
  }

  async function guardar() {
    setGuardando(true);
    setMensaje(null);
    const config = construirConfig();

    // Local siempre funciona (offline-first); el remoto es best-effort — si
    // no hay red ahora, se intentará de nuevo la próxima vez que se guarde.
    await guardarConfig(config);
    try {
      await guardarConfigRemota(config);
      setMensaje("Guardado y sincronizado.");
    } catch {
      setMensaje("Guardado en este celular. Sin conexión para sincronizar todavía.");
    } finally {
      setGuardando(false);
      setTimeout(() => setMensaje(null), 3000);
    }
  }

  async function exportarCsv() {
    setExportando(true);
    setMensaje(null);
    try {
      const csv = await exportarCsvRemoto();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `nidito-movimientos-${new Date().toISOString().slice(0, 10)}.csv`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch {
      setMensaje("No se pudo exportar — revisa tu conexión.");
    } finally {
      setExportando(false);
    }
  }

  if (cargando) {
    return (
      <div className="pantalla pantalla-ajustes pantalla-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando...</p>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-ajustes">
      <h2 className="seccion-titulo">Ingresos mensuales</h2>
      <p className="ajustes-nota">De aquí sale el reparto proporcional de gastos entre Mau y Daya.</p>
      <div className="grid-2col">
        <label className="campo-ajuste">
          <span className="etiqueta">Mau</span>
          <input
            className="entrada-nota"
            type="text"
            inputMode="decimal"
            value={ingresoMau}
            onChange={(e) => setIngresoMau(e.target.value)}
          />
        </label>
        <label className="campo-ajuste">
          <span className="etiqueta">Daya</span>
          <input
            className="entrada-nota"
            type="text"
            inputMode="decimal"
            value={ingresoDaya}
            onChange={(e) => setIngresoDaya(e.target.value)}
          />
        </label>
      </div>

      <h2 className="seccion-titulo">Regla de presupuesto (%)</h2>
      <p className={sumaPorcentajes === 100 ? "ajustes-nota" : "ajustes-nota ajustes-advertencia"}>
        Suma actual: {sumaPorcentajes}% {sumaPorcentajes !== 100 && "— debería sumar 100%"}
      </p>
      <div className="lista-ajustes">
        {Object.entries(reglaPresupuesto).map(([categoria, porcentaje]) => (
          <label className="campo-ajuste-fila" key={categoria}>
            <span className="etiqueta">{ETIQUETAS_REGLA[categoria] ?? categoria}</span>
            <input
              className="entrada-nota entrada-corta"
              type="text"
              inputMode="decimal"
              value={porcentaje}
              onChange={(e) => setReglaPresupuesto({ ...reglaPresupuesto, [categoria]: e.target.value })}
            />
          </label>
        ))}
      </div>

      <h2 className="seccion-titulo">Metas de cajitas</h2>
      <div className="lista-ajustes">
        {Object.entries(metasCajitas).map(([cajita, monto]) => (
          <label className="campo-ajuste-fila" key={cajita}>
            <span className="etiqueta">{cajita}</span>
            <input
              className="entrada-nota entrada-corta"
              type="text"
              inputMode="decimal"
              value={monto}
              onChange={(e) => setMetasCajitas({ ...metasCajitas, [cajita]: e.target.value })}
            />
          </label>
        ))}
      </div>

      <h2 className="seccion-titulo">Semanas para la mudanza</h2>
      <input
        className="entrada-nota"
        type="text"
        inputMode="numeric"
        value={semanasParaMudanza}
        onChange={(e) => setSemanasParaMudanza(e.target.value)}
      />

      <button type="button" className="boton-guardar" onClick={guardar} disabled={guardando}>
        {guardando ? "Guardando..." : "Guardar"}
      </button>

      <button type="button" className="boton-secundario" onClick={exportarCsv} disabled={exportando}>
        {exportando ? "Exportando..." : "Exportar CSV"}
      </button>

      {mensaje && <p className="ajustes-mensaje">{mensaje}</p>}

      <h2 className="seccion-titulo">Calendario de servicios</h2>
      <p className="ajustes-nota">Cuándo toca pagar cada recibo.</p>

      <div className="lista-cajitas">
        {servicios.map((servicio) => {
          const dias = diasParaElProximoPago(servicio.diaDePago);
          return (
            <div className="tarjeta-cajita" key={servicio.id}>
              <div className="tarjeta-cajita-encabezado">
                <div>
                  <span className="tarjeta-cajita-nombre">{servicio.nombre}</span>{" "}
                  <span className={dias <= 5 ? "valor-egreso" : "tarjeta-cajita-porcentaje"}>
                    {dias === 0 ? "Hoy" : `${dias} días`}
                  </span>
                </div>
                <button
                  type="button"
                  className="boton-borrar"
                  onClick={() => borrarServicio(servicio)}
                  aria-label="Borrar servicio"
                >
                  🗑️
                </button>
              </div>
              <div className="tarjeta-cajita-montos">
                <span>Día de pago: {servicio.diaDePago}</span>
                <span>{formatoPesos(servicio.montoEstimado)}</span>
              </div>
              <button type="button" className="boton-secundario" onClick={() => marcarPagado(servicio)}>
                Ya pagué
              </button>
            </div>
          );
        })}
        {servicios.length === 0 && <p className="sin-datos">Todavía no tienes servicios registrados.</p>}
      </div>

      <div className="formulario-congelar">
        <input
          className="entrada-nota"
          type="text"
          placeholder="Nombre (ej. Internet)"
          value={nombreServicio}
          onChange={(e) => setNombreServicio(e.target.value)}
        />
        <select
          className="entrada-nota"
          value={categoriaServicio}
          onChange={(e) => setCategoriaServicio(e.target.value as CategoriaEgreso)}
        >
          {CATEGORIAS_EGRESO.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <div className="grid-2col">
          <input
            className="entrada-nota"
            type="text"
            inputMode="decimal"
            placeholder="Monto estimado"
            value={montoServicio}
            onChange={(e) => setMontoServicio(e.target.value)}
          />
          <input
            className="entrada-nota"
            type="text"
            inputMode="numeric"
            placeholder="Día de pago (1-31)"
            value={diaServicio}
            onChange={(e) => setDiaServicio(e.target.value)}
          />
        </div>
        <button type="button" className="boton-secundario" onClick={agregarServicio}>
          Agregar servicio
        </button>
      </div>
    </div>
  );
}
