import {
  crearArticuloRemoto,
  crearCongeladoRemoto,
  crearMovimientoRemoto,
  crearServicioRemoto,
  listarArticulosRemotos,
  listarComprasRemotas,
  listarCongeladosRemotos,
  listarMovimientosRemotos,
  listarServiciosRemotos,
  obtenerConfigRemota,
} from "../api/cliente";
import {
  guardarArticulo,
  guardarCongelado,
  guardarConfig,
  guardarMovimiento,
  guardarRegistroCompra,
  guardarServicio,
  listarColaSync,
  quitarDeColaSync,
} from "../almacenamiento/db";
import { haySesion } from "../auth/sesion";
import type { ArticuloSuper, Congelado, Movimiento, Servicio } from "../calculos/tipos";

let sincronizando = false;

// Empuja hacia el backend lo que se creó localmente (offline u optimista)
// y todavía no se ha confirmado subido. Si falla (sin red, token vencido,
// etc.) el item se queda en la cola para el siguiente intento — no se
// pierde nada.
async function subirPendientes(): Promise<void> {
  const pendientes = await listarColaSync();
  for (const item of pendientes) {
    try {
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
// la copia local para que las pantallas vean los datos combinados.
async function bajarRemotos(): Promise<void> {
  const [movimientos, congelados, servicios, articulos, compras, config] = await Promise.all([
    listarMovimientosRemotos(),
    listarCongeladosRemotos(),
    listarServiciosRemotos(),
    listarArticulosRemotos(),
    listarComprasRemotas(),
    obtenerConfigRemota(),
  ]);
  await Promise.all(movimientos.map(guardarMovimiento));
  await Promise.all(congelados.map(guardarCongelado));
  await Promise.all(servicios.map(guardarServicio));
  await Promise.all(articulos.map(guardarArticulo));
  await Promise.all(compras.map(guardarRegistroCompra));
  await guardarConfig(config);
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
