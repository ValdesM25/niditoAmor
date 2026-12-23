import type {
  ArticuloSuper,
  Config,
  Congelado,
  Deseo,
  Movimiento,
  Reaccion,
  RegistroCompra,
  Servicio,
} from "../calculos/tipos";
import { completarConfig } from "../utilidades/configuracion";

const NOMBRE_DB = "nidito-amor";
const VERSION_DB = 4;

function abrirDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const solicitud = indexedDB.open(NOMBRE_DB, VERSION_DB);
    solicitud.onupgradeneeded = () => {
      const db = solicitud.result;
      if (!db.objectStoreNames.contains("movimientos")) {
        db.createObjectStore("movimientos", { keyPath: "id" }).createIndex("fecha", "fecha");
      }
      if (!db.objectStoreNames.contains("congelados")) {
        db.createObjectStore("congelados", { keyPath: "id" }).createIndex("cajita", "cajita");
      }
      if (!db.objectStoreNames.contains("config")) {
        db.createObjectStore("config", { keyPath: "clave" });
      }
      if (!db.objectStoreNames.contains("cola_sync")) {
        db.createObjectStore("cola_sync", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("servicios")) {
        db.createObjectStore("servicios", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("articulos_super")) {
        db.createObjectStore("articulos_super", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("registros_compra")) {
        db.createObjectStore("registros_compra", { keyPath: "id" }).createIndex("articuloId", "articuloId");
      }
      if (!db.objectStoreNames.contains("deseos")) {
        db.createObjectStore("deseos", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("fotos")) {
        db.createObjectStore("fotos", { keyPath: "id" });
      }
    };
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error);
  });
}

async function conTransaccion<T>(
  nombreStore: string,
  modo: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(nombreStore, modo);
    const store = tx.objectStore(nombreStore);
    const solicitud = fn(store);
    tx.oncomplete = () => db.close();
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error);
  });
}

export async function guardarMovimiento(movimiento: Movimiento): Promise<void> {
  await conTransaccion("movimientos", "readwrite", (store) => store.put(movimiento));
}

export async function obtenerMovimientos(): Promise<Movimiento[]> {
  return conTransaccion<Movimiento[]>("movimientos", "readonly", (store) => store.getAll());
}

export async function eliminarMovimiento(id: string): Promise<void> {
  await conTransaccion("movimientos", "readwrite", (store) => store.delete(id));
}

export async function guardarCongelado(congelado: Congelado): Promise<void> {
  await conTransaccion("congelados", "readwrite", (store) => store.put(congelado));
}

export async function eliminarCongelado(id: string): Promise<void> {
  await conTransaccion("congelados", "readwrite", (store) => store.delete(id));
}

export async function obtenerCongelados(): Promise<Congelado[]> {
  return conTransaccion<Congelado[]>("congelados", "readonly", (store) => store.getAll());
}

const CLAVE_CONFIG = "config";

export async function obtenerConfig(): Promise<Config> {
  const registro = await conTransaccion<{ clave: string; valor: Config } | undefined>(
    "config",
    "readonly",
    (store) => store.get(CLAVE_CONFIG),
  );
  return completarConfig(registro?.valor);
}

export async function guardarConfig(config: Config): Promise<void> {
  await conTransaccion("config", "readwrite", (store) => store.put({ clave: CLAVE_CONFIG, valor: config }));
}

// ---- Cola de sincronización offline ----
// Encolar SIEMPRE antes de escribir en el store local: así una sincronización
// a medias no confunde lo recién capturado con algo borrado en el otro celular.
// Cuando se crea o borra algo sin red (o antes de que la
// sincronización alcance a correr), queda encolado aquí hasta que se pueda
// subir al backend. Guardar localmente en IndexedDB ya funciona sin red;
// esta cola es solo lo que falta por empujar hacia arriba.

export type EntidadPendiente =
  | "movimiento"
  | "congelado"
  | "servicio"
  | "articulo"
  | "config"
  | "deseo"
  | "foto"
  | "reaccion";

// Una reacción se encola aparte del movimiento, pero también lo protege: hasta
// que suba, la copia del servidor no debe pisar la de aquí.
const PREFIJO_REACCION = "reaccion:";
const PREFIJO_FOTO = "foto:";

export const idPendienteReaccion = (idMovimiento: string) => `${PREFIJO_REACCION}${idMovimiento}`;
export const idPendienteFoto = (idFoto: string) => `${PREFIJO_FOTO}${idFoto}`;
export const idSinPrefijo = (id: string) => id.replace(PREFIJO_REACCION, "").replace(PREFIJO_FOTO, "");

export interface ItemPendiente {
  id: string;
  entidad: EntidadPendiente;
  operacion?: "guardar" | "eliminar"; // sin valor = "guardar"
  payload?: Movimiento | Congelado | Servicio | ArticuloSuper | Config | Deseo | Reaccion;
  version?: string; // la pone encolarSync; distingue un cambio nuevo del que ya se subió
}

export async function encolarSync(item: ItemPendiente): Promise<void> {
  await conTransaccion("cola_sync", "readwrite", (store) => store.put({ ...item, version: crypto.randomUUID() }));
}

export async function listarColaSync(): Promise<ItemPendiente[]> {
  return conTransaccion<ItemPendiente[]>("cola_sync", "readonly", (store) => store.getAll());
}

export async function hayPendiente(id: string): Promise<boolean> {
  return (await conTransaccion("cola_sync", "readonly", (store) => store.count(id))) > 0;
}

// Quita un pendiente ya subido, salvo que mientras se subía haya entrado otro
// cambio con el mismo id (ej. lo borraron): ese todavía falta por subir.
export async function quitarDeColaSync(subido: ItemPendiente): Promise<void> {
  const db = await abrirDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("cola_sync", "readwrite");
    const store = tx.objectStore("cola_sync");
    const actual = store.get(subido.id);
    actual.onsuccess = () => {
      if (actual.result?.version === subido.version) store.delete(subido.id);
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => reject(tx.error);
  });
}

export type StoreSincronizado =
  | "movimientos"
  | "congelados"
  | "servicios"
  | "articulos_super"
  | "registros_compra"
  | "deseos";

// Deja el store igual que el backend: agrega, actualiza y también quita lo que
// se borró desde el otro celular. Lo que sigue en la cola no se toca, porque
// ahí lo local es más nuevo que lo remoto. Todo va en una sola transacción
// para que una captura simultánea no se pierda.
export async function reemplazarConRemotos(nombreStore: StoreSincronizado, remotos: { id: string }[]): Promise<void> {
  const db = await abrirDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([nombreStore, "cola_sync"], "readwrite");
    const store = tx.objectStore(nombreStore);
    const pendientes = tx.objectStore("cola_sync").getAllKeys();
    pendientes.onsuccess = () => {
      const idsPendientes = new Set<IDBValidKey>(pendientes.result.map((id) => idSinPrefijo(String(id))));
      const idsRemotos = new Set<IDBValidKey>(remotos.map((remoto) => remoto.id));
      const locales = store.getAllKeys();
      locales.onsuccess = () => {
        for (const id of locales.result) {
          if (!idsRemotos.has(id) && !idsPendientes.has(id)) store.delete(id);
        }
        for (const remoto of remotos) {
          if (!idsPendientes.has(remoto.id)) store.put(remoto);
        }
      };
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => reject(tx.error);
  });
}

// ---- Fase 6: servicios (calendario de pagos) y súper — local-first, sin sync todavía ----

export async function guardarServicio(servicio: Servicio): Promise<void> {
  await conTransaccion("servicios", "readwrite", (store) => store.put(servicio));
}

export async function obtenerServicios(): Promise<Servicio[]> {
  return conTransaccion<Servicio[]>("servicios", "readonly", (store) => store.getAll());
}

export async function eliminarServicio(id: string): Promise<void> {
  await conTransaccion("servicios", "readwrite", (store) => store.delete(id));
}

export async function guardarArticulo(articulo: ArticuloSuper): Promise<void> {
  await conTransaccion("articulos_super", "readwrite", (store) => store.put(articulo));
}

export async function obtenerArticulos(): Promise<ArticuloSuper[]> {
  return conTransaccion<ArticuloSuper[]>("articulos_super", "readonly", (store) => store.getAll());
}

export async function eliminarArticulo(id: string): Promise<void> {
  await conTransaccion("articulos_super", "readwrite", (store) => store.delete(id));
}

export async function guardarRegistroCompra(registro: RegistroCompra): Promise<void> {
  await conTransaccion("registros_compra", "readwrite", (store) => store.put(registro));
}

export async function obtenerRegistrosCompra(): Promise<RegistroCompra[]> {
  return conTransaccion<RegistroCompra[]>("registros_compra", "readonly", (store) => store.getAll());
}

// ---- Deseos ----

export async function guardarDeseo(deseo: Deseo): Promise<void> {
  await conTransaccion("deseos", "readwrite", (store) => store.put(deseo));
}

export async function obtenerDeseos(): Promise<Deseo[]> {
  return conTransaccion<Deseo[]>("deseos", "readonly", (store) => store.getAll());
}

export async function eliminarDeseo(id: string): Promise<void> {
  await conTransaccion("deseos", "readwrite", (store) => store.delete(id));
}

// ---- Fotos: las tomadas aquí y las del otro celular que ya se vieron ----

export async function guardarFotoLocal(id: string, imagen: Blob): Promise<void> {
  await conTransaccion("fotos", "readwrite", (store) => store.put({ id, imagen }));
}

export async function obtenerFotoLocal(id: string): Promise<Blob | null> {
  const registro = await conTransaccion<{ imagen: Blob } | undefined>("fotos", "readonly", (store) => store.get(id));
  return registro?.imagen ?? null;
}
