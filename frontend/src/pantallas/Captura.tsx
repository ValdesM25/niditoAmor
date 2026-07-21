import { useEffect, useMemo, useState } from "react";
import { calcularPresupuestoCategoria, sumarEgresosPorCategoria } from "../calculos/calculos";
import { CATEGORIAS_EGRESO, CATEGORIAS_INGRESO, PERSONAS } from "../calculos/tipos";
import type { Categoria, Config, Movimiento, Persona, TipoMovimiento } from "../calculos/tipos";
import { encolarSync, guardarMovimiento, obtenerConfig, obtenerMovimientos } from "../almacenamiento/db";
import { usuarioActual } from "../auth/sesion";
import { sincronizar } from "../sincronizacion/sync";
import { formatoPesos, mesActualISO, pesosACentavos } from "../utilidades/formato";

function personaLogueada(): Persona {
  const usuario = usuarioActual();
  return usuario === "Daya" ? "Daya" : "Mau";
}

export function Captura() {
  const [tipo, setTipo] = useState<TipoMovimiento>("Egreso");
  const [categoria, setCategoria] = useState<Categoria>("Comida");
  const [quien, setQuien] = useState<Persona>(() => personaLogueada());
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [config, setConfig] = useState<Config | null>(null);
  const [gastoCategoriaMes, setGastoCategoriaMes] = useState(0);
  const [versionDatos, setVersionDatos] = useState(0);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);

  const categorias: Categoria[] = tipo === "Egreso" ? CATEGORIAS_EGRESO : CATEGORIAS_INGRESO;

  useEffect(() => {
    if (!categorias.includes(categoria)) setCategoria(categorias[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo]);

  useEffect(() => {
    obtenerConfig().then(setConfig);
  }, [versionDatos]);

  useEffect(() => {
    obtenerMovimientos().then((movimientos) => {
      const totales = sumarEgresosPorCategoria(movimientos, mesActualISO());
      setGastoCategoriaMes(totales[categoria] ?? 0);
    });
  }, [categoria, versionDatos]);

  const presupuestoCategoria = useMemo(() => {
    if (!config || tipo !== "Egreso") return null;
    const porcentaje = config.reglaPresupuesto[categoria];
    if (porcentaje === undefined) return null;
    const ingresoTotal = config.ingresoMau + config.ingresoDaya;
    return calcularPresupuestoCategoria(porcentaje, ingresoTotal);
  }, [config, categoria, tipo]);

  const montoEnCentavos = pesosACentavos(monto);
  const montoValido = montoEnCentavos > 0;

  const excedido = presupuestoCategoria !== null && gastoCategoriaMes > presupuestoCategoria;
  const progresoPresupuesto =
    presupuestoCategoria !== null && presupuestoCategoria > 0
      ? Math.min(1, gastoCategoriaMes / presupuestoCategoria)
      : 0;

  async function guardar() {
    if (!montoValido) return;

    const movimiento: Movimiento = {
      id: crypto.randomUUID(),
      fecha: new Date().toISOString().slice(0, 10),
      tipo,
      categoria,
      quien,
      monto: montoEnCentavos,
      nota: nota.trim() || undefined,
      creadoPor: personaLogueada(),
      creadoEn: new Date().toISOString(),
    };

    // Optimistic UI: confirmamos al toque y limpiamos el formulario sin esperar
    // a que termine de escribirse ni de subir al backend. IndexedDB es local,
    // así que esto funciona igual con o sin red — lo que falte por subir queda
    // en la cola y se sincroniza solo quien recupere la conexión.
    setMostrarConfirmacion(true);
    setMonto("");
    setNota("");
    setTimeout(() => setMostrarConfirmacion(false), 1400);

    await guardarMovimiento(movimiento);
    await encolarSync({ id: movimiento.id, entidad: "movimiento", payload: movimiento });
    setVersionDatos((v) => v + 1);
    void sincronizar();
  }

  return (
    <div className="pantalla pantalla-captura">
      <div className="selector-tipo">
        <button
          type="button"
          className={tipo === "Egreso" ? "boton-tipo activo egreso" : "boton-tipo"}
          onClick={() => setTipo("Egreso")}
        >
          Gasto
        </button>
        <button
          type="button"
          className={tipo === "Ingreso" ? "boton-tipo activo ingreso" : "boton-tipo"}
          onClick={() => setTipo("Ingreso")}
        >
          Ingreso
        </button>
      </div>

      <span className="etiqueta">Categoría</span>
      <div className="grid-categorias">
        {categorias.map((cat) => (
          <button
            type="button"
            key={cat}
            className={cat === categoria ? "boton-categoria activo" : "boton-categoria"}
            onClick={() => setCategoria(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {presupuestoCategoria !== null && (
        <div className={excedido ? "contexto-presupuesto excedido" : "contexto-presupuesto"}>
          <p>
            {categoria} este mes:{" "}
            <strong className={excedido ? "monto-excedido" : undefined}>{formatoPesos(gastoCategoriaMes)}</strong> de{" "}
            {formatoPesos(presupuestoCategoria)} presupuestados
          </p>
          <div className="pista-presupuesto">
            <div
              className={excedido ? "relleno excedido" : "relleno"}
              style={{ width: `${progresoPresupuesto * 100}%` }}
            />
          </div>
        </div>
      )}

      <input
        className="entrada-monto"
        type="text"
        inputMode="decimal"
        placeholder="$0"
        value={monto}
        onChange={(evento) => setMonto(evento.target.value)}
        aria-label="Monto"
      />

      <div className="selector-quien">
        <span className="etiqueta">¿Quién pagó?</span>
        <div className="grid-quien">
          {PERSONAS.map((persona) => (
            <button
              type="button"
              key={persona}
              className={persona === quien ? "boton-quien activo" : "boton-quien"}
              onClick={() => setQuien(persona)}
            >
              {persona}
            </button>
          ))}
        </div>
      </div>

      <input
        className="entrada-nota"
        type="text"
        placeholder="Nota (opcional)"
        value={nota}
        onChange={(evento) => setNota(evento.target.value)}
      />

      <button type="button" className="boton-guardar" onClick={guardar} disabled={!montoValido}>
        Guardar
      </button>

      {mostrarConfirmacion && <div className="confirmacion">¡Guardado! ✓</div>}
    </div>
  );
}
