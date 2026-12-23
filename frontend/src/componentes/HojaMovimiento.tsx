import { useEffect, useMemo, useRef, useState } from "react";
import { leerTicketRemoto } from "../api/cliente";
import { personaLogueada } from "../auth/sesion";
import { calcularPresupuestoCategoria, obtenerMesISO, sumarEgresosPorCategoria } from "../calculos/calculos";
import { CATEGORIAS_INGRESO, PERSONAS } from "../calculos/tipos";
import type { Categoria, Movimiento, Persona, TipoMovimiento } from "../calculos/tipos";
import { borrarMovimiento, registrarMovimiento } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { useFotoElegida } from "../datos/useFotoElegida";
import { estiloDe } from "../utilidades/categorias";
import { centavosAPesos, fechaLegible, fechaLocalISO, formatoPesos, pesosACentavos, sumarDias } from "../utilidades/formato";
import { gastosFrecuentes } from "../utilidades/frecuentes";
import { aBase64 } from "../utilidades/imagen";
import { alTeclearMonto, montoLegible, teclear } from "../utilidades/monto";
import type { Tecla } from "../utilidades/monto";
import { BotonFoto } from "./CampoFoto";
import { Hoja } from "./Hoja";
import { Icono } from "./Icono";
import { Reacciones } from "./Reacciones";
import { Selector } from "./Selector";
import { Teclado } from "./Teclado";
import type { Avisar } from "./Aviso";

const TIPOS = ["Egreso", "Ingreso"] as const;
const DIAS_DE_SORPRESA = 7;
const CATEGORIAS_POR_FILA = 4;

interface Props {
  datos: Datos;
  editar?: Movimiento;
  inicial?: Partial<Movimiento>; // para abrirla ya con algo escrito
  alCerrar: () => void;
  avisar: Avisar;
}

export function HojaMovimiento({ datos, editar: alAbrir, inicial, alCerrar, avisar }: Props) {
  // Mientras está abierta puede cambiar (una reacción nueva, por ejemplo).
  const editar = alAbrir && (datos.movimientos.find((mov) => mov.id === alAbrir.id) ?? alAbrir);
  const base = editar ?? inicial;
  const hoy = fechaLocalISO();
  const activas = datos.config.categorias.filter((c) => c.activa || c.id === base?.categoria).map((c) => c.id);

  const [tipo, setTipo] = useState<TipoMovimiento>(base?.tipo ?? "Egreso");
  const [categoria, setCategoria] = useState<Categoria>(base?.categoria ?? activas[0]);
  const [quien, setQuien] = useState<Persona>(base?.quien ?? personaLogueada());
  const [monto, setMonto] = useState(base?.monto ? String(centavosAPesos(base.monto)) : "");
  const montoIntacto = useRef(monto !== "");
  const [nota, setNota] = useState(base?.nota ?? "");
  const [fecha, setFecha] = useState(base?.fecha ?? hoy);
  const [sorpresaHasta, setSorpresaHasta] = useState(base?.sorpresaHasta ?? "");
  const foto = useFotoElegida(base?.foto);
  const [viendoFoto, setViendoFoto] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const categoriaElegida = useRef<HTMLButtonElement>(null);
  const [guardando, setGuardando] = useState(false);

  const categorias = tipo === "Egreso" ? activas : CATEGORIAS_INGRESO;
  const frecuentes = useMemo(
    () => (alAbrir || inicial ? [] : gastosFrecuentes(datos.movimientos, fechaLocalISO())),
    [datos.movimientos, alAbrir, inicial],
  );
  const laOtra = personaLogueada() === "Mau" ? "Daya" : "Mau";
  const centavos = pesosACentavos(monto);

  // Con muchas categorías la cuadrícula se recorre de lado: que siempre se vea la elegida.
  useEffect(() => {
    categoriaElegida.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [categoria]);

  // Al editar, el primer número reemplaza el monto guardado en vez de agregarse al final.
  function tocar(tecla: Tecla) {
    const reemplaza = montoIntacto.current && tecla !== "borrar";
    montoIntacto.current = false;
    setMonto((actual) => teclear(reemplaza ? "" : actual, tecla));
  }

  // Lo que quedaría en la categoría contando lo que se está escribiendo.
  const presupuesto = useMemo(() => {
    const { config, movimientos } = datos;
    const porcentaje = config.reglaPresupuesto[categoria];
    const plan = calcularPresupuestoCategoria(porcentaje ?? 0, config.ingresoMau + config.ingresoDaya);
    if (tipo !== "Egreso" || plan <= 0) return null;
    const otros = movimientos.filter((mov) => mov.id !== editar?.id);
    const gastado = sumarEgresosPorCategoria(otros, obtenerMesISO(fecha))[categoria] ?? 0;
    return plan - gastado - centavos;
  }, [datos, categoria, tipo, fecha, centavos, editar]);

  function cambiarTipo(nuevo: TipoMovimiento) {
    setTipo(nuevo);
    setCategoria(nuevo === "Egreso" ? activas[0] : "Sueldo");
    setSorpresaHasta("");
  }

  // La foto se queda guardada y, si el gasto es nuevo, sirve para llenarlo. Solo
  // se llena lo que siga vacío, por si algo ya lo escribieron a mano.
  async function elegirFoto(imagen: Blob) {
    foto.elegir(imagen);
    if (editar || monto !== "" || !navigator.onLine) return;
    setLeyendo(true);
    try {
      const ticket = await leerTicketRemoto(await aBase64(imagen));
      if (ticket.monto) {
        const leido = String(centavosAPesos(ticket.monto));
        montoIntacto.current = true;
        setMonto((actual) => actual || leido);
      }
      if (ticket.fecha) setFecha((actual) => (actual === hoy ? ticket.fecha! : actual));
      if (ticket.lugar) {
        const { lugar } = ticket;
        setNota((actual) => actual || lugar);
        const anterior = datos.movimientos.find((mov) => mov.nota?.toLowerCase() === lugar.toLowerCase());
        if (anterior && activas.includes(anterior.categoria)) setCategoria(anterior.categoria);
      }
      avisar(ticket.monto ? "Listo. Revisa que el total esté bien." : "No le entendí al total. Escríbelo tú.");
    } catch {
      avisar("No se pudo leer el ticket, pero la foto sí se guarda.");
    } finally {
      setLeyendo(false);
    }
  }

  // Un toque y ya quedó: si no era, está "Deshacer".
  async function repetir(frecuente: Movimiento) {
    if (guardando) return;
    setGuardando(true);
    const nuevo: Movimiento = {
      id: crypto.randomUUID(),
      fecha: hoy,
      tipo: "Egreso",
      categoria: frecuente.categoria,
      quien: personaLogueada(),
      monto: frecuente.monto,
      nota: frecuente.nota || undefined,
      creadoPor: personaLogueada(),
      creadoEn: new Date().toISOString(),
    };
    await registrarMovimiento(nuevo);
    navigator.vibrate?.(20);
    avisar(`${nuevo.nota || estiloDe(nuevo.categoria).corto} ${formatoPesos(nuevo.monto)}`, {
      texto: "Deshacer",
      alTocar: () => void borrarMovimiento(nuevo.id),
    });
    alCerrar();
  }

  async function guardar() {
    if (centavos <= 0 || !fecha || guardando) return;
    setGuardando(true);
    try {
      await registrarMovimiento({
        id: editar?.id ?? crypto.randomUUID(),
        fecha,
        tipo,
        categoria,
        quien,
        monto: centavos,
        nota: nota.trim() || undefined,
        creadoPor: editar?.creadoPor ?? personaLogueada(),
        creadoEn: editar?.creadoEn ?? new Date().toISOString(),
        foto: await foto.guardar(),
        sorpresaHasta: sorpresaHasta || null,
        reacciones: editar?.reacciones,
      });
    } catch {
      avisar("No se pudo guardar. Intenta de nuevo.");
      setGuardando(false);
      return;
    }
    navigator.vibrate?.(20);
    avisar(editar ? "Cambios guardados" : `${formatoPesos(centavos)} en ${estiloDe(categoria).corto}`);
    alCerrar();
  }

  async function borrar(movimiento: Movimiento) {
    await borrarMovimiento(movimiento.id);
    avisar("Movimiento borrado", { texto: "Deshacer", alTocar: () => void registrarMovimiento(movimiento) });
    alCerrar();
  }

  const titulo = `${editar ? "Editar" : "Nuevo"} ${tipo === "Egreso" ? "gasto" : "ingreso"}`;

  return (
    <Hoja titulo={titulo} alCerrar={alCerrar} alTeclear={alTeclearMonto(tocar)}>
      {editar ? (
        <Reacciones movimiento={editar} />
      ) : (
        <Selector
          etiqueta="Tipo"
          opciones={TIPOS}
          valor={tipo}
          alCambiar={cambiarTipo}
          textos={{ Egreso: "Gasto", Ingreso: "Ingreso" }}
        />
      )}

      {frecuentes.length > 0 && tipo === "Egreso" && (
        <div className="frecuentes" role="group" aria-label="Frecuentes: se anotan con un toque">
          {frecuentes.map((frecuente) => (
            <button type="button" key={frecuente.id} onClick={() => void repetir(frecuente)}>
              <Icono nombre={estiloDe(frecuente.categoria).icono} tamano={18} />
              {frecuente.nota || estiloDe(frecuente.categoria).corto}
              <strong>{formatoPesos(frecuente.monto)}</strong>
            </button>
          ))}
        </div>
      )}

      <div className="monto-grande" aria-live="polite" data-vacio={monto === ""}>
        {montoLegible(monto)}
      </div>
      <p className={presupuesto !== null && presupuesto < 0 ? "pista-plan excedido" : "pista-plan"}>
        {leyendo
          ? "Leyendo el ticket…"
          : presupuesto === null
            ? "\u00a0"
            : presupuesto >= 0
              ? `Quedarían ${formatoPesos(presupuesto)} para ${estiloDe(categoria).corto}`
              : `Se pasan por ${formatoPesos(-presupuesto)} en ${estiloDe(categoria).corto}`}
      </p>

      <div
        className={
          tipo === "Ingreso"
            ? "grid-categorias tres"
            : categorias.length > CATEGORIAS_POR_FILA * 2
              ? "grid-categorias muchas"
              : "grid-categorias"
        }
        role="group"
        aria-label="Categoría"
      >
        {categorias.map((opcion) => {
          const estilo = estiloDe(opcion);
          return (
            <button
              type="button"
              key={opcion}
              ref={opcion === categoria ? categoriaElegida : undefined}
              aria-pressed={opcion === categoria}
              style={{ "--color-categoria": estilo.color } as React.CSSProperties}
              onClick={() => setCategoria(opcion)}
            >
              <Icono nombre={estilo.icono} />
              {estilo.corto}
            </button>
          );
        })}
      </div>

      <div className="fila-quien">
        <span>{tipo === "Egreso" ? "¿Quién pagó?" : "¿De quién?"}</span>
        <Selector etiqueta="Persona" opciones={PERSONAS} valor={quien} alCambiar={setQuien} />
      </div>

      <div className="fila-detalles">
        <label className="campo campo-fecha">
          {fecha ? fechaLegible(fecha) : "Fecha"}
          <input
            type="date"
            aria-label="Fecha"
            value={fecha}
            max={hoy}
            onClick={(evento) => evento.currentTarget.showPicker?.()}
            onChange={(evento) => setFecha(evento.target.value)}
          />
        </label>
        <input
          type="text"
          className="campo"
          aria-label="Nota"
          placeholder="Nota (opcional)"
          value={nota}
          onChange={(evento) => setNota(evento.target.value)}
        />
        {foto.hay ? (
          <button
            type="button"
            className="boton-extra"
            aria-label="Ver la foto"
            aria-pressed={viendoFoto}
            style={foto.url ? { backgroundImage: `url(${foto.url})` } : undefined}
            onClick={() => setViendoFoto(!viendoFoto)}
          >
            {!foto.url && <Icono nombre="camara" />}
          </button>
        ) : (
          <BotonFoto
            etiqueta="Foto del ticket"
            className="boton-extra"
            alElegir={(imagen) => void elegirFoto(imagen)}
            avisar={avisar}
          >
            <Icono nombre="camara" />
          </BotonFoto>
        )}
        {tipo === "Egreso" && (
          <button
            type="button"
            className="boton-extra"
            aria-label={`Que sea sorpresa para ${laOtra}`}
            aria-pressed={sorpresaHasta !== ""}
            onClick={() => setSorpresaHasta(sorpresaHasta ? "" : sumarDias(hoy, DIAS_DE_SORPRESA))}
          >
            <Icono nombre="regalo" />
          </button>
        )}
      </div>

      {sorpresaHasta && (
        <label className="fila-sorpresa">
          <span>{laOtra} solo verá el monto hasta el</span>
          <input
            type="date"
            className="campo"
            value={sorpresaHasta}
            min={sumarDias(hoy, 1)}
            onChange={(evento) => setSorpresaHasta(evento.target.value)}
          />
        </label>
      )}

      {viendoFoto && foto.hay ? (
        <div className="foto-ticket">
          {foto.url ? <img src={foto.url} alt="Foto del ticket" /> : <p className="vacio">Todavía no llega la foto.</p>}
          <button
            type="button"
            className="boton-secundario"
            onClick={() => {
              foto.quitar();
              setViendoFoto(false);
            }}
          >
            Quitar foto
          </button>
        </div>
      ) : (
        <Teclado alTocar={tocar} />
      )}

      <div className="hoja-acciones">
        {editar && (
          <button type="button" className="boton-secundario peligro" onClick={() => void borrar(editar)} aria-label="Borrar movimiento">
            <Icono nombre="basura" />
          </button>
        )}
        <button type="button" className="boton-principal" onClick={guardar} disabled={centavos <= 0 || !fecha || guardando}>
          {editar ? "Guardar cambios" : `Guardar en ${estiloDe(categoria).corto}`}
        </button>
      </div>
    </Hoja>
  );
}
