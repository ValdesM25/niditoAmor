import { useEffect, useState } from "react";
import "./App.css";
import { cerrarSesion, haySesion } from "./auth/sesion";
import { useAviso } from "./componentes/Aviso";
import { useCelebracion } from "./componentes/useCelebracion";
import { HojaCajita } from "./componentes/HojaCajita";
import { HojaCategoria } from "./componentes/HojaCategoria";
import { HojaDeposito } from "./componentes/HojaDeposito";
import { HojaDeseo } from "./componentes/HojaDeseo";
import { HojaMovimiento } from "./componentes/HojaMovimiento";
import { Icono } from "./componentes/Icono";
import type { NombreIcono } from "./componentes/Icono";
import { apagarAvisos, renovarAvisos } from "./datos/avisos";
import { useDatos } from "./datos/useDatos";
import { Ajustes } from "./pantallas/Ajustes";
import { Inicio } from "./pantallas/Inicio";
import { Login } from "./pantallas/Login";
import { Metas } from "./pantallas/Metas";
import { Movimientos } from "./pantallas/Movimientos";
import { Recibos } from "./pantallas/Recibos";
import { Super } from "./pantallas/Super";
import { Wrapped } from "./pantallas/Wrapped";
import { iniciarSincronizacion } from "./sincronizacion/sync";
import { fechaLegible } from "./utilidades/formato";
import { useNavegacion } from "./utilidades/navegacion";
import type { Hoja, Pantalla } from "./utilidades/navegacion";

const PESTANAS: { pantalla: Pantalla; texto: string; icono: NombreIcono }[] = [
  { pantalla: "inicio", texto: "Inicio", icono: "casa" },
  { pantalla: "movimientos", texto: "Movimientos", icono: "lista" },
  { pantalla: "metas", texto: "Metas", icono: "metas" },
  { pantalla: "super", texto: "Súper", icono: "super" },
];

function App() {
  const [autenticado, setAutenticado] = useState(() => haySesion());

  if (!autenticado) return <Login alIniciarSesion={() => setAutenticado(true)} />;

  return (
    <Principal
      alSalir={async () => {
        // Antes de cerrar sesión, porque quitar los avisos la necesita. Si no
        // hay red no importa: en este celular ya quedaron apagados.
        await apagarAvisos().catch(() => {});
        cerrarSesion();
        setAutenticado(false);
      }}
    />
  );
}

function Principal({ alSalir }: { alSalir: () => Promise<void> }) {
  const datos = useDatos();
  const { vista, ir, abrir: abrirHoja, cerrarHoja, regresar } = useNavegacion();
  const { celebrar, elemento: celebracion } = useCelebracion();
  const { avisar, elemento: aviso } = useAviso();
  const { pantalla, hoja } = vista;

  useEffect(() => iniciarSincronizacion(), []);
  useEffect(() => {
    renovarAvisos().catch(() => {
      // sin red: se renueva la próxima vez que abran la app
    });
  }, []);

  function abrir(nueva: Hoja) {
    if (nueva.tipo === "movimiento" && nueva.editar?.oculto && nueva.editar.sorpresaHasta) {
      avisar(`Es una sorpresa. Se abre el ${fechaLegible(nueva.editar.sorpresaHasta)}.`);
      return;
    }
    abrirHoja(nueva);
  }

  if (!datos) {
    return (
      <div className="cargando" role="status" aria-label="Cargando">
        <div className="girador" />
      </div>
    );
  }

  if (pantalla === "wrapped") {
    return <Wrapped datos={datos} mes={vista.seccion} alCerrar={regresar} />;
  }

  const pestana = ({ pantalla: destino, texto, icono }: (typeof PESTANAS)[number]) => (
    <button
      type="button"
      key={destino}
      className="boton-nav"
      aria-current={pantalla === destino ? "page" : undefined}
      onClick={() => ir(destino)}
    >
      <Icono nombre={icono} />
      {texto}
    </button>
  );

  return (
    <div className="app">
      <main className="pantalla" key={`${pantalla}-${vista.seccion ?? ""}`}>
        {pantalla === "inicio" && <Inicio datos={datos} ir={ir} abrir={abrir} avisar={avisar} />}
        {pantalla === "movimientos" && (
          <Movimientos datos={datos} seccion={vista.seccion} ir={ir} abrir={abrir} avisar={avisar} />
        )}
        {pantalla === "metas" && <Metas datos={datos} seccion={vista.seccion} abrir={abrir} />}
        {pantalla === "super" && <Super avisar={avisar} />}
        {pantalla === "recibos" && <Recibos datos={datos} alRegresar={regresar} avisar={avisar} />}
        {pantalla === "ajustes" && (
          <Ajustes
            config={datos.config}
            abrir={abrir}
            alRegresar={regresar}
            alSalir={() => void alSalir()}
            avisar={avisar}
          />
        )}
      </main>

      <nav className="nav-inferior" aria-label="Principal">
        {PESTANAS.slice(0, 2).map(pestana)}
        <button type="button" className="boton-nuevo" aria-label="Nuevo gasto" onClick={() => abrir({ tipo: "movimiento" })}>
          <Icono nombre="mas" tamano={28} />
        </button>
        {PESTANAS.slice(2).map(pestana)}
      </nav>

      {hoja?.tipo === "movimiento" && (
        <HojaMovimiento
          datos={datos}
          editar={hoja.editar}
          inicial={hoja.inicial}
          alCerrar={cerrarHoja}
          avisar={avisar}
        />
      )}
      {hoja?.tipo === "deposito" && (
        <HojaDeposito
          datos={datos}
          cajita={hoja.cajita}
          alCerrar={cerrarHoja}
          avisar={avisar}
          celebrar={celebrar}
        />
      )}
      {hoja?.tipo === "cajita" && <HojaCajita datos={datos} id={hoja.id} alCerrar={cerrarHoja} avisar={avisar} />}
      {hoja?.tipo === "categoria" && (
        <HojaCategoria config={datos.config} id={hoja.id} alCerrar={cerrarHoja} avisar={avisar} />
      )}
      {hoja?.tipo === "deseo" && (
        <HojaDeseo
          editar={hoja.editar}
          alCerrar={cerrarHoja}
          alAnotarGasto={(inicial) => abrir({ tipo: "movimiento", inicial })}
          avisar={avisar}
          celebrar={celebrar}
        />
      )}
      {celebracion}
      {aviso}
    </div>
  );
}

export default App;
