import type { Cajita, Config, Congelado, Movimiento } from "../calculos/tipos";

const NOMBRE_DB = "nidito-amor";
const VERSION_DB = 1;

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

export async function obtenerCongelados(): Promise<Congelado[]> {
  return conTransaccion<Congelado[]>("congelados", "readonly", (store) => store.getAll());
}

const CLAVE_CONFIG = "config";

const CONFIG_POR_DEFECTO: Config = {
  ingresoMau: 0,
  ingresoDaya: 0,
  reglaPresupuesto: {
    Renta: 32,
    Servicios: 8,
    Comida: 20,
    Transporte: 7,
    Salidas: 8,
    "Ahorro/patrimonio": 15,
    "Fondo de emergencia": 5,
    "Personal/Imprevistos": 5,
  },
  metasCajitas: {
    "Colchón mudanza": 0,
    "Fondo de emergencia": 0,
    "Muebles/equipo depa": 0,
  } satisfies Record<Cajita, number>,
  semanasParaMudanza: 0,
};

export async function obtenerConfig(): Promise<Config> {
  const registro = await conTransaccion<{ clave: string; valor: Config } | undefined>(
    "config",
    "readonly",
    (store) => store.get(CLAVE_CONFIG),
  );
  return registro?.valor ?? CONFIG_POR_DEFECTO;
}

export async function guardarConfig(config: Config): Promise<void> {
  await conTransaccion("config", "readwrite", (store) => store.put({ clave: CLAVE_CONFIG, valor: config }));
}
