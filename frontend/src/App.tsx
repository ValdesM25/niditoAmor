import { useEffect, useState } from "react";
import "./App.css";
import { inicializarDatosMock } from "./almacenamiento/semilla";
import { Captura } from "./pantallas/Captura";
import { Stats } from "./pantallas/Stats";

type Pantalla = "captura" | "stats";

function App() {
  const [pantalla, setPantalla] = useState<Pantalla>("captura");
  const [listo, setListo] = useState(false);

  useEffect(() => {
    inicializarDatosMock().then(() => setListo(true));
  }, []);

  if (!listo) {
    return (
      <div className="app-cargando">
        <div className="girador" aria-hidden="true" />
        <p>Cargando Nidito de Amor...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="encabezado-app">
        <h1>Nidito de Amor</h1>
      </header>

      <main className="contenido-app">{pantalla === "captura" ? <Captura /> : <Stats />}</main>

      <nav className="nav-inferior">
        <button
          type="button"
          className={pantalla === "captura" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("captura")}
        >
          <span className="icono-nav" aria-hidden="true">
            ✏️
          </span>
          Registrar
        </button>
        <button
          type="button"
          className={pantalla === "stats" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("stats")}
        >
          <span className="icono-nav" aria-hidden="true">
            📊
          </span>
          Resumen
        </button>
      </nav>
    </div>
  );
}

export default App;
