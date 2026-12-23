import { cancelarAvisosRemoto, llaveDeAvisosRemota, suscribirAvisosRemoto } from "../api/cliente";

export type TipoAviso = "actividad" | "recibos" | "resumen";
export const TIPOS_AVISO: TipoAviso[] = ["actividad", "recibos", "resumen"];

const CLAVE = "nidito-avisos"; // tipos prendidos en este celular

export function hayAvisos(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function tiposPrendidos(): TipoAviso[] {
  if (!hayAvisos() || Notification.permission !== "granted") return [];
  try {
    const guardados = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as TipoAviso[];
    return TIPOS_AVISO.filter((tipo) => guardados.includes(tipo));
  } catch {
    return [];
  }
}

async function obtenerSuscripcion(): Promise<PushSubscription> {
  const registro = await navigator.serviceWorker.ready;
  const actual = await registro.pushManager.getSubscription();
  if (actual) return actual;
  const { llave } = await llaveDeAvisosRemota();
  return registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave });
}

export async function apagarAvisos(): Promise<void> {
  localStorage.removeItem(CLAVE);
  if (!hayAvisos()) return;
  const registro = await navigator.serviceWorker.getRegistration();
  const suscripcion = await registro?.pushManager.getSubscription();
  if (!suscripcion) return;
  // Primero en este celular: aunque falle la red, ya no llega nada más.
  await suscripcion.unsubscribe();
  await cancelarAvisosRemoto(suscripcion.endpoint);
}

// Devuelve false si no dieron permiso en el celular.
export async function cambiarAvisos(tipos: TipoAviso[]): Promise<boolean> {
  if (tipos.length === 0) {
    await apagarAvisos();
    return true;
  }
  if ((await Notification.requestPermission()) !== "granted") return false;
  const suscripcion = await obtenerSuscripcion();
  await suscribirAvisosRemoto(suscripcion.toJSON(), tipos);
  localStorage.setItem(CLAVE, JSON.stringify(tipos));
  return true;
}

// Android puede cambiar la suscripción por su cuenta; al abrir la app se vuelve a registrar.
export async function renovarAvisos(): Promise<void> {
  const tipos = tiposPrendidos();
  if (tipos.length > 0) await suscribirAvisosRemoto((await obtenerSuscripcion()).toJSON(), tipos);
}
