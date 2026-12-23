import { useState } from "react";
import type { Categoria, Servicio } from "../calculos/tipos";
import type { Avisar } from "../componentes/Aviso";
import { Encabezado } from "../componentes/Encabezado";
import { Icono } from "../componentes/Icono";
import { borrarMovimiento, borrarServicio, pagarServicio, registrarServicio } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { estiloDe } from "../utilidades/categorias";
import { diasLegibles, formatoPesos, pesosACentavos } from "../utilidades/formato";
import { ordenarRecibos } from "../utilidades/recibos";

interface Props {
  datos: Datos;
  alRegresar: () => void;
  avisar: Avisar;
}

export function Recibos({ datos, alRegresar, avisar }: Props) {
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("Servicios");
  const [monto, setMonto] = useState("");
  const [dia, setDia] = useState("");

  const diaNumero = Number(dia);
  const completo =
    nombre.trim() !== "" && pesosACentavos(monto) > 0 && Number.isInteger(diaNumero) && diaNumero >= 1 && diaNumero <= 31;

  async function agregar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!completo) return;
    await registrarServicio({
      id: crypto.randomUUID(),
      nombre: nombre.trim(),
      categoria,
      montoEstimado: pesosACentavos(monto),
      diaDePago: diaNumero,
    });
    avisar(`${nombre.trim()} agregado`);
    setNombre("");
    setMonto("");
    setDia("");
  }

  async function pagar(servicio: Servicio) {
    const pago = await pagarServicio(servicio);
    navigator.vibrate?.(20);
    avisar(`${servicio.nombre} pagado`, { texto: "Deshacer", alTocar: () => void borrarMovimiento(pago.id) });
  }

  async function borrar(servicio: Servicio) {
    await borrarServicio(servicio.id);
    avisar(`${servicio.nombre} borrado`, { texto: "Deshacer", alTocar: () => void registrarServicio(servicio) });
  }

  return (
    <>
      <Encabezado titulo="Recibos" alRegresar={alRegresar} />
      {datos.servicios.length === 0 && <p className="vacio">Agreguen aquí la renta, la luz, el internet y lo que paguen cada mes.</p>}

      <ul className="lista">
        {ordenarRecibos(datos.servicios, datos.movimientos).map(({ servicio, dias, pagado }) => {
          const estilo = estiloDe(servicio.categoria);
          return (
            <li className="fila-recibo" key={servicio.id}>
              <span className="insignia" style={{ background: estilo.color }}>
                <Icono nombre={estilo.icono} tamano={20} />
              </span>
              <span className="fila-texto">
                <span className="fila-titulo">{servicio.nombre}</span>
                <span className="fila-detalle">
                  {formatoPesos(servicio.montoEstimado)} ·{" "}
                  <span className={!pagado && dias <= 3 ? "excedido" : undefined}>
                    {pagado ? `día ${servicio.diaDePago}` : diasLegibles(dias)}
                  </span>
                </span>
              </span>
              {pagado ? (
                <span className="pagado">
                  <Icono nombre="palomita" tamano={18} /> Pagado
                </span>
              ) : (
                <button type="button" className="boton-oscuro" onClick={() => void pagar(servicio)}>
                  Ya pagué
                </button>
              )}
              <button type="button" className="boton-icono" onClick={() => void borrar(servicio)} aria-label={`Borrar ${servicio.nombre}`}>
                <Icono nombre="basura" tamano={20} />
              </button>
            </li>
          );
        })}
      </ul>

      <form className="bloque formulario" onSubmit={agregar}>
        <h2>Agregar recibo</h2>
        <input className="campo" aria-label="Nombre" placeholder="Nombre (ej. Internet)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <select className="campo" aria-label="Categoría" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {datos.config.categorias
            .filter((opcion) => opcion.activa || opcion.id === categoria)
            .map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.nombre}
              </option>
            ))}
        </select>
        <div className="fila-detalles">
          <input className="campo" aria-label="Monto" inputMode="decimal" placeholder="Monto" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <input className="campo" aria-label="Día de pago" inputMode="numeric" placeholder="Día (1-31)" value={dia} onChange={(e) => setDia(e.target.value)} />
        </div>
        <button type="submit" className="boton-principal" disabled={!completo}>
          Agregar
        </button>
      </form>
    </>
  );
}
