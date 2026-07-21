import { useEffect, useState } from "react";
import "./App.css";
import { Ahorro } from "./pantallas/Ahorro";
import { Ajustes } from "./pantallas/Ajustes";
import { cerrarSesion, haySesion } from "./auth/sesion";
import { Captura } from "./pantallas/Captura";
import { Login } from "./pantallas/Login";
import { Servicios } from "./pantallas/Servicios";
import { Stats } from "./pantallas/Stats";
import { Super } from "./pantallas/Super";
import { sincronizar } from "./sincronizacion/sync";
import { alternarTema, obtenerTema } from "./utilidades/tema";

type Pantalla = "captura" | "stats" | "super" | "ahorro" | "servicios" | "ajustes";

function App() {
  const [pantalla, setPantalla] = useState<Pantalla>("captura");
  const [autenticado, setAutenticado] = useState(() => haySesion());
  const [tema, setTema] = useState(() => obtenerTema());

  useEffect(() => {
    if (!autenticado) return;
    void sincronizar();
    window.addEventListener("online", sincronizar);
    return () => window.removeEventListener("online", sincronizar);
  }, [autenticado]);

  if (!autenticado) {
    return <Login alIniciarSesion={() => setAutenticado(true)} />;
  }

  function salir() {
    cerrarSesion();
    setAutenticado(false);
  }

  return (
    <div className="app">
      <header className="encabezado-app">
        <button type="button" className="boton-tema" onClick={() => setTema(alternarTema())}>
          {tema === "dark" ? "☀️" : "🌙"}
        </button>
        <h1>Nidito de Amor</h1>
        <button type="button" className="boton-salir" onClick={salir}>
          Salir
        </button>
      </header>

      <main className="contenido-app">
        {pantalla === "captura" && <Captura />}
        {pantalla === "stats" && <Stats />}
        {pantalla === "super" && <Super />}
        {pantalla === "ahorro" && <Ahorro />}
        {pantalla === "servicios" && <Servicios />}
        {pantalla === "ajustes" && <Ajustes />}
      </main>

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
        <button
          type="button"
          className={pantalla === "super" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("super")}
        >
          <span className="icono-nav" aria-hidden="true">
            🛒
          </span>
          Súper
        </button>
        <button
          type="button"
          className={pantalla === "ahorro" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("ahorro")}
        >
          <span className="icono-nav" aria-hidden="true">
            📦
          </span>
          Ahorro
        </button>
        <button
          type="button"
          className={pantalla === "servicios" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("servicios")}
        >
          <span className="icono-nav" aria-hidden="true">
            📅
          </span>
          Servicios
        </button>
        <button
          type="button"
          className={pantalla === "ajustes" ? "boton-nav activo" : "boton-nav"}
          onClick={() => setPantalla("ajustes")}
        >
          <span className="icono-nav" aria-hidden="true">
            ⚙️
          </span>
          Ajustes
        </button>
      </nav>
    </div>
  );
}

export default App;
