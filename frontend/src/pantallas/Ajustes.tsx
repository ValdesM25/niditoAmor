import { useState } from "react";
import { hayPendiente } from "../almacenamiento/db";
import { exportarCsvRemoto } from "../api/cliente";
import { REGLAS_DE_AHORRO } from "../calculos/tipos";
import type { Config } from "../calculos/tipos";
import { AjustesAvisos } from "../componentes/AjustesAvisos";
import type { Avisar } from "../componentes/Aviso";
import { Encabezado } from "../componentes/Encabezado";
import { Icono } from "../componentes/Icono";
import { Selector } from "../componentes/Selector";
import { cambiarConfig } from "../datos/acciones";
import { sincronizar } from "../sincronizacion/sync";
import { estiloDe } from "../utilidades/categorias";
import { centavosAPesos, fechaLocalISO, pesosACentavos } from "../utilidades/formato";
import type { Hoja } from "../utilidades/navegacion";
import { aplicarTema, obtenerTema } from "../utilidades/tema";
import type { Tema } from "../utilidades/tema";

const NOMBRE_AHORRO: Record<string, string> = {
  "Ahorro/patrimonio": "Ahorro",
  "Fondo de emergencia": "Fondo de emergencia",
};

interface Props {
  config: Config;
  abrir: (hoja: Hoja) => void;
  alRegresar: () => void;
  alSalir: () => void;
  avisar: Avisar;
}

export function Ajustes({ config, abrir, alRegresar, alSalir, avisar }: Props) {
  const [tema, setTema] = useState(obtenerTema);
  // Solo lo que se ha tocado: lo demás se lee de la config, que puede cambiar
  // mientras tanto (el otro celular, o al editar una categoría desde aquí).
  const [ingresos, setIngresos] = useState<{ mau?: string; daya?: string }>({});
  const [porcentajes, setPorcentajes] = useState<Record<string, string>>({});
  const [semanas, setSemanas] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState(false);

  const activas = config.categorias.filter((categoria) => categoria.activa);
  const archivadas = config.categorias.filter((categoria) => !categoria.activa);
  const reglas = [...activas.map((categoria) => categoria.id), ...REGLAS_DE_AHORRO];
  const porcentajeDe = (id: string) => porcentajes[id] ?? String(config.reglaPresupuesto[id] ?? 0);
  const suma = reglas.reduce((acc, id) => acc + (Number(porcentajeDe(id)) || 0), 0);
  const hayCambios = semanas !== null || Object.keys(ingresos).length > 0 || Object.keys(porcentajes).length > 0;

  async function guardar() {
    setGuardando(true);
    try {
      await cambiarConfig((actual) => ({
        ...actual,
        ingresoMau: ingresos.mau === undefined ? actual.ingresoMau : pesosACentavos(ingresos.mau),
        ingresoDaya: ingresos.daya === undefined ? actual.ingresoDaya : pesosACentavos(ingresos.daya),
        reglaPresupuesto: {
          ...actual.reglaPresupuesto,
          ...Object.fromEntries(Object.entries(porcentajes).map(([id, pct]) => [id, Number(pct) || 0])),
        },
        semanasParaMudanza: semanas === null ? actual.semanasParaMudanza : Number(semanas) || 0,
      }));
      await sincronizar();
      setIngresos({});
      setPorcentajes({});
      setSemanas(null);
      avisar((await hayPendiente("config")) ? "Guardado aquí. Se sincroniza al volver la red." : "Guardado y sincronizado.");
    } catch {
      avisar("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  async function recuperar(id: string, nombre: string) {
    await cambiarConfig((actual) => ({
      ...actual,
      categorias: actual.categorias.map((c) => (c.id === id ? { ...c, activa: true } : c)),
      reglaPresupuesto: { ...actual.reglaPresupuesto, [id]: 0 },
    }));
    avisar(`${nombre} está de vuelta`);
  }

  async function exportarCsv() {
    setExportando(true);
    try {
      const csv = await exportarCsvRemoto();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `nidito-movimientos-${fechaLocalISO()}.csv`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch {
      avisar("No se pudo exportar. Revisa tu conexión.");
    } finally {
      setExportando(false);
    }
  }

  const campoPorcentaje = (id: string, nombre: string) => (
    <input
      className="campo"
      inputMode="decimal"
      aria-label={`Porcentaje de ${nombre}`}
      value={porcentajeDe(id)}
      onChange={(evento) => setPorcentajes({ ...porcentajes, [id]: evento.target.value })}
    />
  );

  return (
    <>
      <Encabezado titulo="Ajustes" alRegresar={alRegresar} />

      <div className="fila-quien">
        <span>Tema</span>
        <Selector<Tema>
          etiqueta="Tema"
          opciones={["light", "dark"]}
          textos={{ light: "Claro", dark: "Oscuro" }}
          valor={tema}
          alCambiar={(nuevo) => {
            aplicarTema(nuevo);
            setTema(nuevo);
          }}
        />
      </div>

      <AjustesAvisos avisar={avisar} />

      <section className="bloque">
        <h2>Lo que ganan al mes</h2>
        <p className="ayuda">Con esto se calcula cuánto le toca poner a cada quien.</p>
        <label className="fila-ajuste">
          <span>Mau</span>
          <input
            className="campo"
            inputMode="decimal"
            value={ingresos.mau ?? centavosAPesos(config.ingresoMau)}
            onChange={(evento) => setIngresos({ ...ingresos, mau: evento.target.value })}
          />
        </label>
        <label className="fila-ajuste">
          <span>Daya</span>
          <input
            className="campo"
            inputMode="decimal"
            value={ingresos.daya ?? centavosAPesos(config.ingresoDaya)}
            onChange={(evento) => setIngresos({ ...ingresos, daya: evento.target.value })}
          />
        </label>
      </section>

      <section className="bloque">
        <h2>Categorías y cómo se reparte (%)</h2>
        <p className={suma === 100 ? "ayuda" : "ayuda excedido"}>
          {suma === 100 ? "Suma 100%, perfecto." : `Suma ${suma}% y debería sumar 100%.`} Toca una para cambiarle el
          nombre, el ícono o el color.
        </p>
        {activas.map(({ id, nombre }) => {
          const estilo = estiloDe(id);
          return (
            <div className="fila-ajuste" key={id}>
              <button type="button" className="fila-categoria-ajuste" onClick={() => abrir({ tipo: "categoria", id })}>
                <span className="insignia" style={{ background: estilo.color }}>
                  <Icono nombre={estilo.icono} tamano={20} />
                </span>
                {nombre}
              </button>
              {campoPorcentaje(id, nombre)}
            </div>
          );
        })}
        {REGLAS_DE_AHORRO.map((id) => (
          <div className="fila-ajuste" key={id}>
            <span>{NOMBRE_AHORRO[id]}</span>
            {campoPorcentaje(id, NOMBRE_AHORRO[id])}
          </div>
        ))}
        <button type="button" className="boton-agregar" onClick={() => abrir({ tipo: "categoria" })}>
          <Icono nombre="mas" /> Nueva categoría
        </button>
        {archivadas.map(({ id, nombre }) => (
          <div className="fila-ajuste" key={id}>
            <span className="ayuda">{nombre} (archivada)</span>
            <button type="button" className="boton-texto" onClick={() => void recuperar(id, nombre)}>
              Recuperar
            </button>
          </div>
        ))}
      </section>

      <section className="bloque">
        <h2>Mudanza</h2>
        <label className="fila-ajuste">
          <span>Semanas que faltan</span>
          <input
            className="campo"
            inputMode="numeric"
            value={semanas ?? config.semanasParaMudanza}
            onChange={(evento) => setSemanas(evento.target.value)}
          />
        </label>
        <p className="ayuda">Es para las cajitas que no tienen fecha propia. Las metas se cambian en la pestaña Metas.</p>
      </section>

      <button type="button" className="boton-principal" onClick={guardar} disabled={guardando || !hayCambios}>
        {guardando ? "Guardando..." : "Guardar cambios"}
      </button>

      <div className="fila-detalles">
        <button type="button" className="boton-secundario" onClick={exportarCsv} disabled={exportando}>
          {exportando ? "Exportando..." : "Exportar CSV"}
        </button>
        <button type="button" className="boton-secundario" onClick={alSalir}>
          Cerrar sesión
        </button>
      </div>
    </>
  );
}
