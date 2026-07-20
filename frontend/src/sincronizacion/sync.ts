import {
  crearCongeladoRemoto,
  crearMovimientoRemoto,
  listarCongeladosRemotos,
  listarMovimientosRemotos,
} from "../api/cliente";
import { guardarCongelado, guardarMovimiento, listarColaSync, quitarDeColaSync } from "../almacenamiento/db";
import { haySesion } from "../auth/sesion";
import type { Congelado, Movimiento } from "../calculos/tipos";

let sincronizando = false;

// Empuja hacia el backend lo que se creó localmente (offline u optimista)
// y todavía no se ha confirmado subido. Si falla (sin red, token vencido,
// etc.) el item se queda en la cola para el siguiente intento — no se
// pierde nada.
async function subirPendientes(): Promise<void> {
  const pendientes = await listarColaSync();
  for (const item of pendientes) {
    try {
      if (item.entidad === "movimiento") {
        await crearMovimientoRemoto(item.payload as Movimiento);
      } else {
        await crearCongeladoRemoto(item.payload as Congelado);
      }
      await quitarDeColaSync(item.id);
    } catch {
      // sin red o el backend no respondió — se reintenta en la próxima pasada
    }
  }
}

// Trae lo que el backend ya tiene (incluyendo lo que capturó la otra
// persona desde su propio celular) y lo mezcla en IndexedDB local. Como
// `put` usa el mismo id como key, esto no duplica nada — solo actualiza
// la copia local para que Captura/Stats vean los datos combinados.
async function bajarRemotos(): Promise<void> {
  const [movimientos, congelados] = await Promise.all([listarMovimientosRemotos(), listarCongeladosRemotos()]);
  await Promise.all(movimientos.map(guardarMovimiento));
  await Promise.all(congelados.map(guardarCongelado));
}

export async function sincronizar(): Promise<void> {
  if (sincronizando || !haySesion() || !navigator.onLine) return;
  sincronizando = true;
  try {
    await subirPendientes();
    await bajarRemotos();
  } catch {
    // best-effort: la app sigue funcionando con lo que ya haya en IndexedDB
  } finally {
    sincronizando = false;
  }
}
