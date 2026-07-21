import { useEffect, useState } from "react";
import { eliminarServicioRemoto } from "../api/cliente";
import {
  encolarSync,
  eliminarServicio,
  guardarMovimiento,
  guardarServicio,
  obtenerServicios,
} from "../almacenamiento/db";
import { CATEGORIAS_EGRESO } from "../calculos/tipos";
import type { CategoriaEgreso, Movimiento, Servicio } from "../calculos/tipos";
import { usuarioActual } from "../auth/sesion";
import { sincronizar } from "../sincronizacion/sync";
import { formatoPesos, pesosACentavos } from "../utilidades/formato";

// Días que faltan hasta el próximo día-de-pago de este mes (o del que sigue,
// si ya pasó este mes).
function diasParaElProximoPago(diaDePago: number): number {
  const hoy = new Date();
  let objetivo = new Date(hoy.getFullYear(), hoy.getMonth(), diaDePago);
  if (objetivo < hoy) objetivo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, diaDePago);
  return Math.round((objetivo.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}

export function Servicios() {
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [nombreServicio, setNombreServicio] = useState("");
  const [categoriaServicio, setCategoriaServicio] = useState<CategoriaEgreso>("Servicios");
  const [montoServicio, setMontoServicio] = useState("");
  const [diaServicio, setDiaServicio] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargarServicios() {
    const lista = await obtenerServicios();
    setServicios(lista.sort((a, b) => diasParaElProximoPago(a.diaDePago) - diasParaElProximoPago(b.diaDePago)));
    setCargando(false);
  }

  useEffect(() => {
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

  if (cargando) {
    return (
      <div className="pantalla pantalla-servicios pantalla-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando...</p>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-servicios">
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

      {mensaje && <p className="ajustes-mensaje">{mensaje}</p>}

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
