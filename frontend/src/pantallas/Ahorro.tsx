import { useEffect, useState } from "react";
import { calcularAvanceCajita, calcularRitmoSemanalCajita, sumarCongeladoPorCajita } from "../calculos/calculos";
import { CAJITAS, PERSONAS } from "../calculos/tipos";
import type { Cajita, Config, Congelado, Persona } from "../calculos/tipos";
import { encolarSync, guardarCongelado, obtenerCongelados, obtenerConfig } from "../almacenamiento/db";
import { usuarioActual } from "../auth/sesion";
import { sincronizar } from "../sincronizacion/sync";
import { formatoPesos } from "../utilidades/formato";

function personaLogueada(): Persona {
  const usuario = usuarioActual();
  return usuario === "Daya" ? "Daya" : "Mau";
}

export function Ahorro() {
  const [config, setConfig] = useState<Config | null>(null);
  const [congelados, setCongelados] = useState<Congelado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cajitaAbierta, setCajitaAbierta] = useState<Cajita | null>(null);
  const [monto, setMonto] = useState("");
  const [quien, setQuien] = useState<Persona>(() => personaLogueada());
  const [nota, setNota] = useState("");
  const [versionDatos, setVersionDatos] = useState(0);

  useEffect(() => {
    Promise.all([obtenerConfig(), obtenerCongelados()]).then(([config, congelados]) => {
      setConfig(config);
      setCongelados(congelados);
      setCargando(false);
    });
  }, [versionDatos]);

  function abrirFormulario(cajita: Cajita) {
    setCajitaAbierta(cajita === cajitaAbierta ? null : cajita);
    setMonto("");
    setNota("");
  }

  async function congelarDinero(cajita: Cajita) {
    const centavos = Math.round(Number.parseFloat(monto.replace(",", ".")) * 100);
    if (!centavos || centavos <= 0) return;

    const congelado: Congelado = {
      id: crypto.randomUUID(),
      fecha: new Date().toISOString().slice(0, 10),
      cajita,
      quien,
      monto: centavos,
      nota: nota.trim() || undefined,
    };

    await guardarCongelado(congelado);
    await encolarSync({ id: congelado.id, entidad: "congelado", payload: congelado });
    setCajitaAbierta(null);
    setVersionDatos((v) => v + 1);
    void sincronizar();
  }

  if (cargando || !config) {
    return (
      <div className="pantalla pantalla-ahorro pantalla-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando...</p>
      </div>
    );
  }

  return (
    <div className="pantalla pantalla-ahorro">
      <h2 className="seccion-titulo">Nuestras cajitas</h2>
      <p className="ajustes-nota">Espejo de las cajitas de Nu — registra aquí cada vez que congeles dinero.</p>

      <div className="lista-cajitas">
        {CAJITAS.map((cajita) => {
          const ahorrado = sumarCongeladoPorCajita(congelados, cajita);
          const meta = config.metasCajitas[cajita];
          const avance = calcularAvanceCajita(ahorrado, meta);
          const falta = Math.max(0, meta - ahorrado);
          const ritmo = calcularRitmoSemanalCajita(meta, ahorrado, config.semanasParaMudanza);

          return (
            <div className="tarjeta-cajita" key={cajita}>
              <div className="tarjeta-cajita-encabezado">
                <span className="tarjeta-cajita-nombre">{cajita}</span>
                <span className="tarjeta-cajita-porcentaje">{Math.round(avance * 100)}%</span>
              </div>

              <div className="pista-presupuesto">
                <div className="relleno" style={{ width: `${Math.min(1, avance) * 100}%` }} />
              </div>

              <div className="tarjeta-cajita-montos">
                <span>
                  Ahorrado: <strong>{formatoPesos(ahorrado)}</strong>
                </span>
                <span>
                  Meta: <strong>{formatoPesos(meta)}</strong>
                </span>
              </div>
              <div className="tarjeta-cajita-montos">
                <span>Falta: {formatoPesos(falta)}</span>
                <span>Ritmo: {formatoPesos(Math.max(0, ritmo))}/sem</span>
              </div>

              <button type="button" className="boton-secundario" onClick={() => abrirFormulario(cajita)}>
                {cajitaAbierta === cajita ? "Cancelar" : "Congelé dinero"}
              </button>

              {cajitaAbierta === cajita && (
                <div className="formulario-congelar">
                  <input
                    className="entrada-nota"
                    type="text"
                    inputMode="decimal"
                    placeholder="$0"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    autoFocus
                  />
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
                  <input
                    className="entrada-nota"
                    type="text"
                    placeholder="Nota (opcional)"
                    value={nota}
                    onChange={(e) => setNota(e.target.value)}
                  />
                  <button type="button" className="boton-guardar" onClick={() => congelarDinero(cajita)}>
                    Guardar depósito
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
