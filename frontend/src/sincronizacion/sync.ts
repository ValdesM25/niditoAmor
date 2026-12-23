import {
  ErrorApi,
  crearArticuloRemoto,
  crearCongeladoRemoto,
  crearMovimientoRemoto,
  crearServicioRemoto,
  eliminarCongeladoRemoto,
  eliminarDeseoRemoto,
  eliminarArticuloRemoto,
  eliminarMovimientoRemoto,
  eliminarServicioRemoto,
  guardarConfigRemota,
  guardarDeseoRemoto,
  listarArticulosRemotos,
  listarComprasRemotas,
  listarCongeladosRemotos,
  listarDeseosRemotos,
  listarMovimientosRemotos,
  listarServiciosRemotos,
  obtenerConfigRemota,
  reaccionarRemoto,
  subirFotoRemota,
} from "../api/cliente";
import {
  guardarConfig,
  hayPendiente,
  idSinPrefijo,
  listarColaSync,
  obtenerFotoLocal,
  quitarDeColaSync,
  reemplazarConRemotos,
} from "../almacenamiento/db";
import type { ItemPendiente } from "../almacenamiento/db";
import { haySesion } from "../auth/sesion";
import type { ArticuloSuper, Config, Congelado, Deseo, Movimiento, Reaccion, Servicio } from "../calculos/tipos";
import { aBase64 } from "../utilidades/imagen";

const EVENTO_DATOS = "nidito:datos-actualizados";
const INTERVALO_SYNC_MS = 60_000;

let enCurso: Promise<void> | null = null;
let repetir = false;

// 404 = eso ya no existe allá (nunca se subió o el otro lo borró): no hay nada que hacer.
async function sinImportarSiFalta(peticion: Promise<unknown>): Promise<void> {
  try {
    await peticion;
  } catch (error) {
    if (!(error instanceof ErrorApi && error.estado === 404)) throw error;
  }
}

const ELIMINAR: Partial<Record<ItemPendiente["entidad"], (id: string) => Promise<void>>> = {
  movimiento: eliminarMovimientoRemoto,
  congelado: eliminarCongeladoRemoto,
  servicio: eliminarServicioRemoto,
  articulo: eliminarArticuloRemoto,
  deseo: eliminarDeseoRemoto,
};

async function subirItem(item: ItemPendiente): Promise<void> {
  if (item.operacion === "eliminar") {
    const eliminar = ELIMINAR[item.entidad];
    return eliminar && sinImportarSiFalta(eliminar(item.id));
  }
  switch (item.entidad) {
    case "movimiento":
      await crearMovimientoRemoto(item.payload as Movimiento);
      break;
    case "congelado":
      await crearCongeladoRemoto(item.payload as Congelado);
      break;
    case "servicio":
      await crearServicioRemoto(item.payload as Servicio);
      break;
    case "articulo":
      await crearArticuloRemoto(item.payload as ArticuloSuper);
      break;
    case "config":
      await guardarConfigRemota(item.payload as Config);
      break;
    case "deseo":
      await guardarDeseoRemoto(item.payload as Deseo);
      break;
    case "reaccion":
      await sinImportarSiFalta(reaccionarRemoto(idSinPrefijo(item.id), item.payload as Reaccion));
      break;
    case "foto": {
      const id = idSinPrefijo(item.id);
      const imagen = await obtenerFotoLocal(id);
      if (imagen) await subirFotoRemota(id, await aBase64(imagen));
      break;
    }
  }
}

// Empuja hacia el backend lo que se creó o borró localmente (offline u
// optimista) y todavía no se ha confirmado. Si falla (sin red, token vencido,
// etc.) el item se queda en la cola para el siguiente intento.
async function subirPendientes(): Promise<void> {
  for (const item of await listarColaSync()) {
    try {
      await subirItem(item);
      await quitarDeColaSync(item);
    } catch {
      // sin red o el backend no respondió — se reintenta en la próxima pasada
    }
  }
}

// Deja la copia local igual que el backend, incluyendo lo que la otra persona
// agregó o borró desde su celular. Lo pendiente de subir se respeta.
async function bajarRemotos(): Promise<void> {
  const [movimientos, congelados, servicios, articulos, compras, config, deseos] = await Promise.all([
    listarMovimientosRemotos(),
    listarCongeladosRemotos(),
    listarServiciosRemotos(),
    listarArticulosRemotos(),
    listarComprasRemotas(),
    obtenerConfigRemota(),
    // La app se publica unos minutos antes que el backend: mientras esta ruta
    // no exista, que lo demás se siga sincronizando.
    listarDeseosRemotos().catch(() => null),
  ]);
  if (deseos) await reemplazarConRemotos("deseos", deseos);
  await reemplazarConRemotos("movimientos", movimientos);
  await reemplazarConRemotos("congelados", congelados);
  await reemplazarConRemotos("servicios", servicios);
  await reemplazarConRemotos("articulos_super", articulos);
  await reemplazarConRemotos("registros_compra", compras);
  if (!(await hayPendiente("config"))) await guardarConfig(config);
}

async function ejecutar(): Promise<void> {
  do {
    repetir = false;
    try {
      await subirPendientes();
      await bajarRemotos();
      avisarDatosActualizados();
    } catch {
      // best-effort: la app sigue funcionando con lo que ya haya en IndexedDB
    }
  } while (repetir);
}

// Si ya hay una sincronización corriendo, pide otra vuelta al terminar: lo que
// se acaba de capturar pudo no alcanzar a entrar en la que va en curso.
export function sincronizar(): Promise<void> {
  if (!haySesion() || !navigator.onLine) return Promise.resolve();
  if (enCurso) {
    repetir = true;
    return enCurso;
  }
  enCurso = ejecutar().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

export function avisarDatosActualizados(): void {
  window.dispatchEvent(new Event(EVENTO_DATOS));
}

// Escucha los avisos de datos nuevos (locales o del otro celular). Devuelve la función para dejar de escuchar.
export function alActualizarDatos(recargar: () => unknown): () => void {
  const escuchar = () => void recargar();
  window.addEventListener(EVENTO_DATOS, escuchar);
  return () => window.removeEventListener(EVENTO_DATOS, escuchar);
}

// Sincroniza al abrir, al volver a la app, al recuperar la red y cada minuto
// mientras esté a la vista. Devuelve la función para detenerlo.
export function iniciarSincronizacion(): () => void {
  const siVisible = () => {
    if (document.visibilityState === "visible") void sincronizar();
  };
  const alVolverLaRed = () => void sincronizar();

  const alAvisar = (evento: MessageEvent<{ sincronizar?: boolean }>) => {
    if (evento.data?.sincronizar) void sincronizar();
  };

  void sincronizar();
  navigator.serviceWorker?.addEventListener("message", alAvisar);
  window.addEventListener("online", alVolverLaRed);
  document.addEventListener("visibilitychange", siVisible);
  const intervalo = window.setInterval(siVisible, INTERVALO_SYNC_MS);
  return () => {
    navigator.serviceWorker?.removeEventListener("message", alAvisar);
    window.removeEventListener("online", alVolverLaRed);
    document.removeEventListener("visibilitychange", siVisible);
    window.clearInterval(intervalo);
  };
}
