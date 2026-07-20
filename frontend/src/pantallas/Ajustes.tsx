import { useEffect, useState } from "react";
import { exportarCsvRemoto, guardarConfigRemota } from "../api/cliente";
import { guardarConfig, obtenerConfig } from "../almacenamiento/db";
import type { Cajita, Config } from "../calculos/tipos";
import { centavosAPesos, pesosACentavos } from "../utilidades/formato";

// Nombres de categorías más largos que no caben en una sola línea junto al %.
const ETIQUETAS_REGLA: Record<string, string> = {
  "Ahorro/patrimonio": "Ahorro / patrimonio",
  "Fondo de emergencia": "Fondo de emergencia",
  "Personal/Imprevistos": "Personal / imprevistos",
};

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
  }, []);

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
    </div>
  );
}
