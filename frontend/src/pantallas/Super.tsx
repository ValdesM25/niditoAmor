import { useEffect, useMemo, useState } from "react";
import { agruparConsumoPorArticulo } from "../calculos/calculos";
import type { ArticuloSuper, Movimiento } from "../calculos/tipos";
import {
  encolarSync,
  guardarArticulo,
  guardarMovimiento,
  guardarRegistroCompra,
  obtenerArticulos,
  obtenerRegistrosCompra,
} from "../almacenamiento/db";
import { usuarioActual } from "../auth/sesion";
import { sincronizar } from "../sincronizacion/sync";
import { formatoPesos, mesActualISO, pesosACentavos } from "../utilidades/formato";

export function Super() {
  const [articulos, setArticulos] = useState<ArticuloSuper[]>([]);
  const [consumo, setConsumo] = useState<Record<string, { total: number; veces: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [modoComprando, setModoComprando] = useState(false);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [comprados, setComprados] = useState<Record<string, boolean>>({});
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [precioNuevo, setPrecioNuevo] = useState("");

  async function recargar() {
    const [listaArticulos, registros] = await Promise.all([obtenerArticulos(), obtenerRegistrosCompra()]);
    setArticulos(listaArticulos.filter((a) => a.activo));
    setConsumo(agruparConsumoPorArticulo(registros, mesActualISO()));
    setCargando(false);
  }

  useEffect(() => {
    recargar();
  }, []);

  async function agregarArticulo() {
    if (!nombreNuevo.trim()) return;
    const articulo: ArticuloSuper = {
      id: crypto.randomUUID(),
      nombre: nombreNuevo.trim(),
      precioEstimado: pesosACentavos(precioNuevo),
      activo: true,
    };
    await guardarArticulo(articulo);
    setNombreNuevo("");
    setPrecioNuevo("");
    await recargar();
  }

  function iniciarCompra() {
    const inicial: Record<string, string> = {};
    for (const articulo of articulos) inicial[articulo.id] = String(articulo.precioEstimado / 100);
    setPrecios(inicial);
    setComprados({});
    setModoComprando(true);
  }

  async function terminarCompra() {
    const fecha = new Date().toISOString().slice(0, 10);
    const items = articulos.filter((a) => comprados[a.id]);
    if (items.length === 0) {
      setModoComprando(false);
      return;
    }

    let total = 0;
    for (const articulo of items) {
      const precio = pesosACentavos(precios[articulo.id] ?? "0");
      if (precio <= 0) continue;
      total += precio;

      await guardarRegistroCompra({
        id: crypto.randomUUID(),
        articuloId: articulo.id,
        articuloNombre: articulo.nombre,
        fecha,
        precio,
        cantidad: 1,
      });
      await guardarArticulo({ ...articulo, precioEstimado: precio });
    }

    if (total > 0) {
      const movimiento: Movimiento = {
        id: crypto.randomUUID(),
        fecha,
        tipo: "Egreso",
        categoria: "Comida",
        quien: usuarioActual() === "Daya" ? "Daya" : "Mau",
        monto: total,
        nota: `Súper (${items.length} artículos)`,
        creadoPor: usuarioActual() ?? "desconocido",
        creadoEn: new Date().toISOString(),
      };
      await guardarMovimiento(movimiento);
      await encolarSync({ id: movimiento.id, entidad: "movimiento", payload: movimiento });
      void sincronizar();
    }

    setModoComprando(false);
    await recargar();
  }

  const totalConsumoMes = useMemo(
    () => Object.values(consumo).reduce((acc, c) => acc + c.total, 0),
    [consumo],
  );

  if (cargando) {
    return (
      <div className="pantalla pantalla-super pantalla-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando...</p>
      </div>
    );
  }

  if (modoComprando) {
    return (
      <div className="pantalla pantalla-super">
        <h2 className="seccion-titulo">Comprando 🛒</h2>
        <p className="ajustes-nota">Marca lo que vayas metiendo al carrito y ajusta el precio real.</p>

        <div className="lista-comprando">
          {articulos.map((articulo) => (
            <label className={comprados[articulo.id] ? "item-comprando marcado" : "item-comprando"} key={articulo.id}>
              <input
                type="checkbox"
                checked={!!comprados[articulo.id]}
                onChange={(e) => setComprados({ ...comprados, [articulo.id]: e.target.checked })}
              />
              <span className="item-comprando-nombre">{articulo.nombre}</span>
              <input
                className="entrada-nota entrada-corta"
                type="text"
                inputMode="decimal"
                value={precios[articulo.id] ?? ""}
                onChange={(e) => setPrecios({ ...precios, [articulo.id]: e.target.value })}
              />
            </label>
          ))}
          {articulos.length === 0 && <p className="sin-datos">Agrega artículos a tu lista primero.</p>}
        </div>

        <button type="button" className="boton-guardar" onClick={terminarCompra}>
          Terminar compra
        </button>
        <button type="button" className="boton-secundario" onClick={() => setModoComprando(false)}>
          Cancelar
        </button>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-super">
      <h2 className="seccion-titulo">Lista del súper</h2>

      <button type="button" className="boton-guardar" onClick={iniciarCompra} disabled={articulos.length === 0}>
        🛒 Empezar a comprar
      </button>

      <div className="lista-ajustes lista-super">
        {articulos.map((articulo) => (
          <div className="campo-ajuste-fila" key={articulo.id}>
            <span className="etiqueta">{articulo.nombre}</span>
            <span className="valor-articulo">{formatoPesos(articulo.precioEstimado)}</span>
          </div>
        ))}
        {articulos.length === 0 && <p className="sin-datos">Todavía no hay artículos en tu lista.</p>}
      </div>

      <div className="formulario-congelar">
        <input
          className="entrada-nota"
          type="text"
          placeholder="Nuevo artículo (ej. Leche)"
          value={nombreNuevo}
          onChange={(e) => setNombreNuevo(e.target.value)}
        />
        <input
          className="entrada-nota"
          type="text"
          inputMode="decimal"
          placeholder="Precio estimado"
          value={precioNuevo}
          onChange={(e) => setPrecioNuevo(e.target.value)}
        />
        <button type="button" className="boton-secundario" onClick={agregarArticulo}>
          Agregar a la lista
        </button>
      </div>

      <h2 className="seccion-titulo">Consumo este mes</h2>
      {totalConsumoMes === 0 && <p className="sin-datos">Todavía no has comprado nada este mes.</p>}
      {totalConsumoMes > 0 && (
        <div className="lista-ajustes">
          {Object.entries(consumo)
            .sort(([, a], [, b]) => b.total - a.total)
            .map(([nombre, datos]) => (
              <div className="campo-ajuste-fila" key={nombre}>
                <span className="etiqueta">
                  {nombre} <span className="fila-porcentaje">· {datos.veces}x</span>
                </span>
                <span className="valor-articulo">{formatoPesos(datos.total)}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
