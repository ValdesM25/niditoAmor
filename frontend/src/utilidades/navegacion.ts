import { useCallback, useEffect, useRef, useState } from "react";
import type { Cajita, Categoria, Deseo, Movimiento } from "../calculos/tipos";

export type Pantalla = "inicio" | "movimientos" | "metas" | "super" | "recibos" | "ajustes" | "wrapped";
export type Hoja =
  | { tipo: "movimiento"; editar?: Movimiento; inicial?: Partial<Movimiento> }
  | { tipo: "deposito"; cajita: Cajita }
  | { tipo: "cajita"; id?: Cajita }
  | { tipo: "categoria"; id?: Categoria }
  | { tipo: "deseo"; editar?: Deseo };

export interface Vista {
  pantalla: Pantalla;
  hoja: Hoja | null;
  seccion?: string; // parte de la pantalla que se abre: "resumen", "deseos", o el mes en el Wrapped
}

const INICIO: Vista = { pantalla: "inicio", hoja: null };

// A dónde llevan los atajos del ícono y los avisos ("/?ir=nuevo").
const DESTINOS: Record<string, Vista> = {
  nuevo: { pantalla: "inicio", hoja: { tipo: "movimiento" } },
  movimientos: { pantalla: "movimientos", hoja: null },
  metas: { pantalla: "metas", hoja: null },
  deseos: { pantalla: "metas", hoja: null, seccion: "deseos" },
  super: { pantalla: "super", hoja: null },
  recibos: { pantalla: "recibos", hoja: null },
  wrapped: { pantalla: "wrapped", hoja: null },
};

// La navegación vive en el historial para que el botón "atrás" de Android haga
// lo esperado: cierra la hoja, luego regresa a Inicio y luego sale de la app.
// Inicio es siempre la base; las demás pantallas van una entrada encima.
function prepararHistorial(): Vista {
  const destino = DESTINOS[new URLSearchParams(window.location.search).get("ir") ?? ""];
  if (destino) {
    history.replaceState(INICIO, "", "/");
    history.pushState(destino, "", "/");
    return destino;
  }
  const guardada = history.state as Vista | null;
  const vista: Vista = guardada?.pantalla ? { ...guardada, hoja: null } : INICIO;
  history.replaceState(vista, "", "/");
  return vista;
}

const vistaInicial = prepararHistorial();

export function useNavegacion() {
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const regresando = useRef(false);

  useEffect(() => {
    const alRegresar = (evento: PopStateEvent) => {
      regresando.current = false;
      setVista((evento.state as Vista | null) ?? INICIO);
    };
    window.addEventListener("popstate", alRegresar);
    return () => window.removeEventListener("popstate", alRegresar);
  }, []);

  // Con llaves a propósito: en Chrome reciente scrollTo devuelve una promesa, y
  // React tomaría lo que regrese el efecto como su función de limpieza.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [vista.pantalla]);

  // history.back() es asíncrono: sin este candado, dos toques seguidos regresarían dos veces.
  const regresar = useCallback(() => {
    if (regresando.current) return;
    regresando.current = true;
    history.back();
  }, []);

  const ir = useCallback(
    (pantalla: Pantalla, seccion?: string) => {
      const actual = history.state as Vista;
      if (regresando.current || (actual.pantalla === pantalla && actual.seccion === seccion)) return;
      if (pantalla === "inicio") return regresar();
      const nueva: Vista = { pantalla, hoja: null, seccion };
      if (actual.pantalla === "inicio") history.pushState(nueva, "", "/");
      else history.replaceState(nueva, "", "/");
      setVista(nueva);
    },
    [regresar],
  );

  const abrir = useCallback((hoja: Hoja) => {
    const actual = history.state as Vista;
    if (actual.hoja || regresando.current) return;
    const nueva: Vista = { ...actual, hoja };
    history.pushState(nueva, "", "/");
    setVista(nueva);
  }, []);

  const cerrarHoja = useCallback(() => {
    if ((history.state as Vista).hoja) regresar();
  }, [regresar]);

  // Tocaron un aviso con la app ya abierta: lo manda el service worker. Si hay
  // una hoja a medio llenar no se toca, para no perder lo escrito.
  useEffect(() => {
    const alRecibir = (evento: MessageEvent<{ ir?: string }>) => {
      const destino = DESTINOS[evento.data?.ir ?? ""];
      if (destino && !(history.state as Vista).hoja) ir(destino.pantalla, destino.seccion);
    };
    navigator.serviceWorker?.addEventListener("message", alRecibir);
    return () => navigator.serviceWorker?.removeEventListener("message", alRecibir);
  }, [ir]);

  return { vista, ir, abrir, cerrarHoja, regresar };
}
