import { useEffect, useMemo, useRef, useState } from "react";
import {
  actualizarItemSesionRemoto,
  eliminarArticuloRemoto,
  obtenerSesionCompraRemota,
  terminarSesionCompraRemota,
} from "../api/cliente";
import { agruparConsumoPorArticulo } from "../calculos/calculos";
import type { ArticuloSuper } from "../calculos/tipos";
import {
  encolarSync,
  eliminarArticulo,
  guardarArticulo,
  obtenerArticulos,
  obtenerRegistrosCompra,
} from "../almacenamiento/db";
import { sincronizar } from "../sincronizacion/sync";
import { formatoPesos, mesActualISO, pesosACentavos } from "../utilidades/formato";

// Mientras "Modo comprando" está abierto, ambos celulares consultan la
// sesión de compra en el backend cada POLL_MS — así, si Daya marca algo en
// el pasillo de junto, a Mau se le actualiza casi al instante sin
// necesitar WebSockets (con 2 usuarios, este polling es más que suficiente).
const POLL_MS = 3000;

interface EstadoItem {
  comprado: boolean;
  precio: string;
}

export function Super() {
  const [articulos, setArticulos] = useState<ArticuloSuper[]>([]);
  const [consumo, setConsumo] = useState<Record<string, { total: number; veces: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [modoComprando, setModoComprando] = useState(false);
  const [terminando, setTerminando] = useState(false);
  const [estado, setEstado] = useState<Record<string, EstadoItem>>({});
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [precioNuevo, setPrecioNuevo] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const intervaloRef = useRef<number | null>(null);

  async function recargar() {
    const [listaArticulos, registros] = await Promise.all([obtenerArticulos(), obtenerRegistrosCompra()]);
    setArticulos(listaArticulos.filter((a) => a.activo));
    setConsumo(agruparConsumoPorArticulo(registros, mesActualISO()));
    setCargando(false);
  }

  useEffect(() => {
    recargar();
  }, []);

  // Polling de la sesión en vivo mientras se está comprando.
  useEffect(() => {
    if (!modoComprando) return;

    async function consultar() {
      try {
        const sesion = await obtenerSesionCompraRemota();
        setEstado((actual) => {
          const combinado = { ...actual };
          for (const [articuloId, item] of Object.entries(sesion.items)) {
            combinado[articuloId] = { comprado: item.comprado, precio: String(item.precio / 100) };
          }
          return combinado;
        });
      } catch {
        // sin red — se sigue viendo el estado local, se reintenta en el próximo tick
      }
    }

    consultar();
    intervaloRef.current = window.setInterval(consultar, POLL_MS);
    return () => {
      if (intervaloRef.current) window.clearInterval(intervaloRef.current);
    };
  }, [modoComprando]);

  async function agregarArticulo() {
    if (!nombreNuevo.trim()) return;
    const articulo: ArticuloSuper = {
      id: crypto.randomUUID(),
      nombre: nombreNuevo.trim(),
      precioEstimado: pesosACentavos(precioNuevo),
      activo: true,
    };
    await guardarArticulo(articulo);
    await encolarSync({ id: articulo.id, entidad: "articulo", payload: articulo });
    void sincronizar();
    setNombreNuevo("");
    setPrecioNuevo("");
    await recargar();
  }

  async function borrarArticulo(articulo: ArticuloSuper) {
    try {
      await eliminarArticuloRemoto(articulo.id);
    } catch {
      setMensaje("No se pudo borrar — revisa tu conexión e intenta de nuevo.");
      setTimeout(() => setMensaje(null), 3000);
      return;
    }
    await eliminarArticulo(articulo.id);
    await recargar();
  }

  function iniciarCompra() {
    const inicial: Record<string, EstadoItem> = {};
    for (const articulo of articulos) {
      inicial[articulo.id] = { comprado: false, precio: String(articulo.precioEstimado / 100) };
    }
    setEstado(inicial);
    setModoComprando(true);
  }

  function actualizarItem(articulo: ArticuloSuper, cambios: Partial<EstadoItem>) {
    const nuevo = { ...(estado[articulo.id] ?? { comprado: false, precio: "" }), ...cambios };
    setEstado({ ...estado, [articulo.id]: nuevo });

    // Optimista: se manda al toque, sin esperar. Si falla (sin red), el
    // check ya se ve local y se reintenta en el próximo cambio o poll.
    void actualizarItemSesionRemoto(articulo.id, {
      comprado: nuevo.comprado,
      precio: pesosACentavos(nuevo.precio),
      nombre: articulo.nombre,
    }).catch(() => {});
  }

  async function terminarCompra() {
    setTerminando(true);
    try {
      await terminarSesionCompraRemota();
    } catch {
      // sin red: no se pudo cerrar la sesión remota, pero no se pierde nada —
      // los checks ya mandados quedan ahí para cuando alguien vuelva a entrar
    }
    if (intervaloRef.current) window.clearInterval(intervaloRef.current);
    setModoComprando(false);
    setTerminando(false);
    void sincronizar();
    await recargar();
  }

  const totalConsumoMes = useMemo(() => Object.values(consumo).reduce((acc, c) => acc + c.total, 0), [consumo]);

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
        <p className="ajustes-nota">
          Marca lo que vayas metiendo al carrito — se ve casi al instante en el celular del otro.
        </p>

        <div className="lista-comprando">
          {articulos.map((articulo) => {
            const item = estado[articulo.id] ?? { comprado: false, precio: "" };
            return (
              <label className={item.comprado ? "item-comprando marcado" : "item-comprando"} key={articulo.id}>
                <input
                  type="checkbox"
                  checked={item.comprado}
                  onChange={(e) => actualizarItem(articulo, { comprado: e.target.checked })}
                />
                <span className="item-comprando-nombre">{articulo.nombre}</span>
                <input
                  className="entrada-nota entrada-corta"
                  type="text"
                  inputMode="decimal"
                  value={item.precio}
                  onChange={(e) => actualizarItem(articulo, { precio: e.target.value })}
                />
              </label>
            );
          })}
          {articulos.length === 0 && <p className="sin-datos">Agrega artículos a tu lista primero.</p>}
        </div>

        <button type="button" className="boton-guardar" onClick={terminarCompra} disabled={terminando}>
          {terminando ? "Cerrando..." : "Terminar compra"}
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
            <button
              type="button"
              className="boton-borrar"
              onClick={() => borrarArticulo(articulo)}
              aria-label="Borrar artículo"
            >
              🗑️
            </button>
          </div>
        ))}
        {articulos.length === 0 && <p className="sin-datos">Todavía no hay artículos en tu lista.</p>}
      </div>
      {mensaje && <p className="ajustes-mensaje">{mensaje}</p>}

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
