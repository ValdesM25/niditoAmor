import {
  eliminarCongelado,
  eliminarDeseo,
  eliminarMovimiento,
  eliminarServicio,
  encolarSync,
  guardarConfig,
  guardarCongelado,
  guardarDeseo,
  guardarFotoLocal,
  guardarMovimiento,
  guardarServicio,
  idPendienteFoto,
  idPendienteReaccion,
  obtenerConfig,
} from "../almacenamiento/db";
import { personaLogueada } from "../auth/sesion";
import type { Config, Congelado, Deseo, Movimiento, Reaccion, Servicio } from "../calculos/tipos";
import { avisarDatosActualizados, sincronizar } from "../sincronizacion/sync";
import { fechaLocalISO } from "../utilidades/formato";
import { notaDePago } from "../utilidades/recibos";

// Todo cambio sigue el mismo camino: se encola, se guarda local, se refrescan
// las pantallas y se intenta subir de fondo. Funciona igual con o sin red.
function terminar(): void {
  avisarDatosActualizados();
  void sincronizar();
}

// Sirve para crear y para editar: el id manda.
export async function registrarMovimiento(movimiento: Movimiento): Promise<void> {
  await encolarSync({ id: movimiento.id, entidad: "movimiento", payload: movimiento });
  await guardarMovimiento(movimiento);
  terminar();
}

export async function borrarMovimiento(id: string): Promise<void> {
  await encolarSync({ id, entidad: "movimiento", operacion: "eliminar" });
  await eliminarMovimiento(id);
  terminar();
}

// Sin emoji ni texto = quitar la reacción.
export async function reaccionar(movimiento: Movimiento, reaccion: Reaccion): Promise<void> {
  const reacciones = { ...movimiento.reacciones };
  if (reaccion.emoji || reaccion.texto) reacciones[personaLogueada()] = reaccion;
  else delete reacciones[personaLogueada()];
  await encolarSync({ id: idPendienteReaccion(movimiento.id), entidad: "reaccion", payload: reaccion });
  await guardarMovimiento({ ...movimiento, reacciones });
  terminar();
}

// Devuelve el id que hay que guardar en lo que use la foto.
export async function registrarFoto(imagen: Blob): Promise<string> {
  const id = crypto.randomUUID();
  await guardarFotoLocal(id, imagen);
  await encolarSync({ id: idPendienteFoto(id), entidad: "foto" });
  return id;
}

// Siempre sobre la config más reciente, para no pisar lo que cambió el otro.
export async function cambiarConfig(cambio: (actual: Config) => Config): Promise<void> {
  const nueva = cambio(await obtenerConfig());
  await encolarSync({ id: "config", entidad: "config", payload: nueva });
  await guardarConfig(nueva);
  terminar();
}

export async function registrarDeseo(deseo: Deseo): Promise<void> {
  await encolarSync({ id: deseo.id, entidad: "deseo", payload: deseo });
  await guardarDeseo(deseo);
  terminar();
}

export async function borrarDeseo(id: string): Promise<void> {
  await encolarSync({ id, entidad: "deseo", operacion: "eliminar" });
  await eliminarDeseo(id);
  terminar();
}

export async function borrarDeposito(id: string): Promise<void> {
  await encolarSync({ id, entidad: "congelado", operacion: "eliminar" });
  await eliminarCongelado(id);
  terminar();
}

export async function registrarDeposito(congelado: Congelado): Promise<void> {
  await encolarSync({ id: congelado.id, entidad: "congelado", payload: congelado });
  await guardarCongelado(congelado);
  terminar();
}

export async function registrarServicio(servicio: Servicio): Promise<void> {
  await encolarSync({ id: servicio.id, entidad: "servicio", payload: servicio });
  await guardarServicio(servicio);
  terminar();
}

export async function borrarServicio(id: string): Promise<void> {
  await encolarSync({ id, entidad: "servicio", operacion: "eliminar" });
  await eliminarServicio(id);
  terminar();
}

export async function pagarServicio(servicio: Servicio): Promise<Movimiento> {
  const movimiento: Movimiento = {
    id: crypto.randomUUID(),
    fecha: fechaLocalISO(),
    tipo: "Egreso",
    categoria: servicio.categoria,
    quien: personaLogueada(),
    monto: servicio.montoEstimado,
    nota: notaDePago(servicio),
    creadoPor: personaLogueada(),
    creadoEn: new Date().toISOString(),
  };
  await registrarMovimiento(movimiento);
  return movimiento;
}
