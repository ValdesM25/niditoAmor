import { useEffect, useRef, useState } from "react";
import {
  actualizarItemSesionRemoto,
  obtenerSesionCompraRemota,
  terminarSesionCompraRemota,
} from "../api/cliente";
import { agruparConsumoPorArticulo } from "../calculos/calculos";
import type { ArticuloSuper } from "../calculos/tipos";
import type { Avisar } from "../componentes/Aviso";
import { Encabezado } from "../componentes/Encabezado";
import { Icono } from "../componentes/Icono";
import {
  encolarSync,
  eliminarArticulo,
  guardarArticulo,
  obtenerArticulos,
  obtenerRegistrosCompra,
} from "../almacenamiento/db";
import { alActualizarDatos, sincronizar } from "../sincronizacion/sync";
import { fechaLocalISO, formatoPesos, mesActualISO, pesosACentavos } from "../utilidades/formato";

// Mientras "Modo comprando" está abierto, ambos celulares consultan la
// sesión de compra en el backend cada POLL_MS — así, si Daya marca algo en
// el pasillo de junto, a Mau se le actualiza casi al instante sin
// necesitar WebSockets (con 2 usuarios, este polling es más que suficiente).
const POLL_MS = 3000;

interface EstadoItem {
  comprado: boolean;
  precio: string;
}

export function Super({ avisar }: { avisar: Avisar }) {
  const [articulos, setArticulos] = useState<ArticuloSuper[]>([]);
  const [consumo, setConsumo] = useState<Record<string, { total: number; veces: number }>>({});
  const [cargando, setCargando] = useState(true);
  const [modoComprando, setModoComprando] = useState(false);
  const [terminando, setTerminando] = useState(false);
  const [estado, setEstado] = useState<Record<string, EstadoItem>>({});
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [precioNuevo, setPrecioNuevo] = useState("");
  const intervaloRef = useRef<number | null>(null);

  async function recargar() {
    const [listaArticulos, registros] = await Promise.all([obtenerArticulos(), obtenerRegistrosCompra()]);
    setArticulos(listaArticulos.filter((a) => a.activo));
    setConsumo(agruparConsumoPorArticulo(registros, mesActualISO()));
    setCargando(false);
  }

  useEffect(() => {
    recargar();
    return alActualizarDatos(recargar);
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

  async function agregarArticulo(evento: React.FormEvent) {
    evento.preventDefault();
    if (!nombreNuevo.trim()) return;
    const articulo: ArticuloSuper = {
      id: crypto.randomUUID(),
      nombre: nombreNuevo.trim(),
      precioEstimado: pesosACentavos(precioNuevo),
      activo: true,
    };
    await encolarSync({ id: articulo.id, entidad: "articulo", payload: articulo });
    await guardarArticulo(articulo);
    void sincronizar();
    setNombreNuevo("");
    setPrecioNuevo("");
    await recargar();
  }

  async function restaurarArticulo(articulo: ArticuloSuper) {
    await encolarSync({ id: articulo.id, entidad: "articulo", payload: articulo });
    await guardarArticulo(articulo);
    void sincronizar();
    await recargar();
  }

  async function borrarArticulo(articulo: ArticuloSuper) {
    await encolarSync({ id: articulo.id, entidad: "articulo", operacion: "eliminar" });
    await eliminarArticulo(articulo.id);
    void sincronizar();
    await recargar();
    avisar(`${articulo.nombre} borrado`, { texto: "Deshacer", alTocar: () => void restaurarArticulo(articulo) });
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
      const { total } = await terminarSesionCompraRemota(fechaLocalISO());
      avisar(`Compra guardada: ${formatoPesos(total)}`);
    } catch {
      // El gasto lo registra el backend al cerrar: sin red hay que quedarse
      // aquí, porque salir haría creer que la compra ya quedó anotada.
      avisar("Sin conexión. Intenta terminar la compra en un momento.");
      setTerminando(false);
      return;
    }
    if (intervaloRef.current) window.clearInterval(intervaloRef.current);
    setModoComprando(false);
    setTerminando(false);
    void sincronizar();
    await recargar();
  }

  const comprados = Object.values(consumo).sort((a, b) => b.total - a.total);
  const enCarrito = articulos.filter((articulo) => estado[articulo.id]?.comprado);
  const totalCarrito = enCarrito.reduce((acc, articulo) => acc + pesosACentavos(estado[articulo.id].precio), 0);

  if (cargando) return <Encabezado titulo="Súper" />;

  if (modoComprando) {
    return (
      <>
        <Encabezado titulo="Comprando" alRegresar={() => setModoComprando(false)} />
        <section className="tarjeta menta carrito" aria-live="polite">
          <span>
            {enCarrito.length} de {articulos.length} en el carrito
          </span>
          <strong>{formatoPesos(totalCarrito)}</strong>
        </section>
        <p className="ayuda">Lo que marques aparece en el otro celular en unos segundos.</p>

        <ul className="lista">
          {articulos.map((articulo) => {
            const item = estado[articulo.id] ?? { comprado: false, precio: "" };
            return (
              <li className={item.comprado ? "item-comprando marcado" : "item-comprando"} key={articulo.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.comprado}
                    onChange={(e) => actualizarItem(articulo, { comprado: e.target.checked })}
                  />
                  <span className="casilla">
                    <Icono nombre="palomita" tamano={20} />
                  </span>
                  <span className="fila-titulo">{articulo.nombre}</span>
                </label>
                <input
                  className="campo campo-precio"
                  type="text"
                  inputMode="decimal"
                  aria-label={`Precio de ${articulo.nombre}`}
                  value={item.precio}
                  onChange={(e) => actualizarItem(articulo, { precio: e.target.value })}
                />
              </li>
            );
          })}
        </ul>

        <button type="button" className="boton-principal" onClick={terminarCompra} disabled={terminando || enCarrito.length === 0}>
          {terminando ? "Cerrando..." : "Terminar compra"}
        </button>
      </>
    );
  }

  return (
    <>
      <Encabezado titulo="Súper" />

      <form className="agregar-articulo" onSubmit={agregarArticulo}>
        <input
          className="campo"
          type="text"
          aria-label="Artículo"
          placeholder="¿Qué falta?"
          value={nombreNuevo}
          onChange={(e) => setNombreNuevo(e.target.value)}
        />
        <input
          className="campo campo-precio"
          type="text"
          inputMode="decimal"
          aria-label="Precio estimado"
          placeholder="$"
          value={precioNuevo}
          onChange={(e) => setPrecioNuevo(e.target.value)}
        />
        <button type="submit" className="boton-oscuro" aria-label="Agregar" disabled={!nombreNuevo.trim()}>
          <Icono nombre="mas" />
        </button>
      </form>

      {articulos.length === 0 && <p className="vacio">La lista está vacía. Anoten lo que vaya haciendo falta.</p>}
      <ul className="lista">
        {articulos.map((articulo) => (
          <li className="fila-recibo" key={articulo.id}>
            <span className="fila-texto fila-titulo">{articulo.nombre}</span>
            {articulo.precioEstimado > 0 && <span className="cifra">{formatoPesos(articulo.precioEstimado)}</span>}
            <button
              type="button"
              className="boton-icono"
              onClick={() => borrarArticulo(articulo)}
              aria-label={`Borrar ${articulo.nombre}`}
            >
              <Icono nombre="basura" tamano={20} />
            </button>
          </li>
        ))}
      </ul>

      {articulos.length > 0 && (
        <button type="button" className="boton-principal" onClick={iniciarCompra}>
          Empezar a comprar
        </button>
      )}

      {comprados.length > 0 && (
        <section className="bloque">
          <div className="titulo-con-accion">
            <h2>Comprado este mes</h2>
            <span className="total-dia">{formatoPesos(comprados.reduce((acc, c) => acc + c.total, 0))}</span>
          </div>
          <ul className="lista">
            {Object.entries(consumo)
              .sort(([, a], [, b]) => b.total - a.total)
              .map(([nombre, compra]) => (
                <li className="fila-recibo" key={nombre}>
                  <span className="fila-texto">
                    <span className="fila-titulo">{nombre}</span>
                    <span className="fila-detalle">{compra.veces === 1 ? "1 vez" : `${compra.veces} veces`}</span>
                  </span>
                  <span className="cifra">{formatoPesos(compra.total)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </>
  );
}
