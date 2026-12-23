import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api/cliente";
import {
  eliminarMovimiento,
  encolarSync,
  guardarConfig,
  guardarDeseo,
  guardarFotoLocal,
  guardarMovimiento,
  idPendienteFoto,
  idPendienteReaccion,
  listarColaSync,
  obtenerConfig,
  obtenerDeseos,
  obtenerMovimientos,
} from "../almacenamiento/db";
import type { Config, Deseo, Movimiento } from "../calculos/tipos";
import { alActualizarDatos, sincronizar } from "./sync";

vi.mock("../auth/sesion", () => ({ haySesion: () => true }));
vi.mock("../api/cliente", () => {
  class ErrorApi extends Error {
    estado: number;
    constructor(estado: number, mensaje: string) {
      super(mensaje);
      this.estado = estado;
    }
  }
  const vacia = () => vi.fn(async () => []);
  return {
    ErrorApi,
    crearMovimientoRemoto: vi.fn(),
    crearCongeladoRemoto: vi.fn(),
    crearServicioRemoto: vi.fn(),
    crearArticuloRemoto: vi.fn(),
    eliminarMovimientoRemoto: vi.fn(),
    eliminarServicioRemoto: vi.fn(),
    eliminarArticuloRemoto: vi.fn(),
    eliminarCongeladoRemoto: vi.fn(),
    eliminarDeseoRemoto: vi.fn(),
    guardarDeseoRemoto: vi.fn(),
    reaccionarRemoto: vi.fn(),
    subirFotoRemota: vi.fn(),
    listarDeseosRemotos: vi.fn(async () => []),
    guardarConfigRemota: vi.fn(),
    listarMovimientosRemotos: vi.fn(),
    listarCongeladosRemotos: vacia(),
    listarServiciosRemotos: vacia(),
    listarArticulosRemotos: vacia(),
    listarComprasRemotas: vacia(),
    obtenerConfigRemota: vi.fn(),
  };
});

const configCon = (ingresoMau: number): Config => ({
  ingresoMau,
  ingresoDaya: 0,
  reglaPresupuesto: {},
  metasCajitas: { "Colchón mudanza": 0, "Fondo de emergencia": 0, "Muebles/equipo depa": 0 },
  categorias: [],
  cajitas: [],
  semanasParaMudanza: 0,
});

const mov = (id: string): Movimiento => ({
  id,
  fecha: "2026-07-20",
  tipo: "Egreso",
  categoria: "Comida",
  quien: "Mau",
  monto: 5000,
  creadoPor: "Mau",
  creadoEn: "2026-07-20T12:00:00Z",
});

// Backend de mentiras: un Map que ambas "mitades" de la API comparten.
let servidor: Map<string, Movimiento>;

async function capturar(id: string) {
  await encolarSync({ id, entidad: "movimiento", payload: mov(id) });
  await guardarMovimiento(mov(id));
}

async function borrar(id: string) {
  await encolarSync({ id, entidad: "movimiento", operacion: "eliminar" });
  await eliminarMovimiento(id);
}

const idsLocales = async () => (await obtenerMovimientos()).map((m) => m.id).sort();

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { onLine: true });
  servidor = new Map();
  vi.mocked(api.crearMovimientoRemoto).mockImplementation(async (m) => {
    servidor.set(m.id, m);
    return m;
  });
  vi.mocked(api.eliminarMovimientoRemoto).mockImplementation(async (id) => {
    if (!servidor.delete(id)) throw new api.ErrorApi(404, "Movimiento no encontrado");
  });
  vi.mocked(api.listarMovimientosRemotos).mockImplementation(async () => [...servidor.values()]);
  vi.mocked(api.obtenerConfigRemota).mockImplementation(async () => configCon(1));
  vi.mocked(api.guardarConfigRemota).mockImplementation(async (c) => c);
});

describe("sincronizar", () => {
  it("quita lo que se borró desde el otro celular", async () => {
    await capturar("a");
    await capturar("b");
    await sincronizar();
    servidor.delete("a");
    await sincronizar();
    expect(await idsLocales()).toEqual(["b"]);
  });

  it("conserva lo que todavía no se pudo subir", async () => {
    await capturar("a");
    vi.mocked(api.crearMovimientoRemoto).mockRejectedValue(new Error("sin red"));
    await sincronizar();
    expect(await idsLocales()).toEqual(["a"]);
    expect(await listarColaSync()).toHaveLength(1);
  });

  it("un borrado sin red no revive y se manda después", async () => {
    await capturar("a");
    await sincronizar();
    vi.mocked(api.eliminarMovimientoRemoto).mockRejectedValueOnce(new Error("sin red"));
    await borrar("a");
    await sincronizar();
    expect(await idsLocales()).toEqual([]);
    expect(servidor.has("a")).toBe(true);
    await sincronizar();
    expect(servidor.has("a")).toBe(false);
    expect(await listarColaSync()).toHaveLength(0);
  });

  it("borrar algo que nunca se subió no deja la cola atorada", async () => {
    await capturar("a");
    await borrar("a");
    await sincronizar();
    expect(servidor.size).toBe(0);
    expect(await listarColaSync()).toHaveLength(0);
  });

  it("si se borra mientras se está subiendo, termina borrado", async () => {
    await capturar("a");
    vi.mocked(api.crearMovimientoRemoto).mockImplementationOnce(async (m) => {
      servidor.set(m.id, m);
      await borrar("a");
      void sincronizar();
      return m;
    });
    await sincronizar();
    expect(servidor.size).toBe(0);
    expect(await idsLocales()).toEqual([]);
  });

  it("lo capturado a media sincronización se conserva y se sube en la misma", async () => {
    vi.mocked(api.listarMovimientosRemotos).mockImplementationOnce(async () => {
      await capturar("nuevo");
      void sincronizar();
      return [];
    });
    await sincronizar();
    expect(await idsLocales()).toEqual(["nuevo"]);
    expect(servidor.has("nuevo")).toBe(true);
  });

  it("los ajustes guardados sin red no se pisan con los remotos", async () => {
    await encolarSync({ id: "config", entidad: "config", payload: configCon(99) });
    await guardarConfig(configCon(99));
    vi.mocked(api.guardarConfigRemota).mockRejectedValueOnce(new Error("sin red"));
    await sincronizar();
    expect((await obtenerConfig()).ingresoMau).toBe(99);
  });

  it("no toca nada local si falla la bajada", async () => {
    await capturar("a");
    await sincronizar();
    vi.mocked(api.listarMovimientosRemotos).mockRejectedValueOnce(new Error("500"));
    await sincronizar();
    expect(await idsLocales()).toEqual(["a"]);
  });

  it("avisa a la pantalla abierta, hasta que deja de escuchar", async () => {
    const recargar = vi.fn();
    const parar = alActualizarDatos(recargar);
    await sincronizar();
    parar();
    await sincronizar();
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});

describe("reacciones, fotos y deseos", () => {
  const reaccion = { emoji: "❤️", texto: "" };

  it("una reacción sin subir no se pierde al bajar lo del servidor", async () => {
    servidor.set("a", mov("a"));
    await encolarSync({ id: idPendienteReaccion("a"), entidad: "reaccion", payload: reaccion });
    await guardarMovimiento({ ...mov("a"), reacciones: { Mau: reaccion } });
    vi.mocked(api.reaccionarRemoto).mockRejectedValueOnce(new Error("sin red"));
    await sincronizar();
    expect((await obtenerMovimientos())[0].reacciones).toEqual({ Mau: reaccion });

    await sincronizar();
    expect(api.reaccionarRemoto).toHaveBeenLastCalledWith("a", reaccion);
    expect(await listarColaSync()).toEqual([]);
  });

  it("reaccionar a algo que el otro ya borró no se queda atorado", async () => {
    await encolarSync({ id: idPendienteReaccion("x"), entidad: "reaccion", payload: reaccion });
    vi.mocked(api.reaccionarRemoto).mockRejectedValueOnce(new api.ErrorApi(404, "no existe"));
    await sincronizar();
    expect(await listarColaSync()).toEqual([]);
  });

  it("sube la foto en base64", async () => {
    await guardarFotoLocal("f1", new Blob(["hola"]));
    await encolarSync({ id: idPendienteFoto("f1"), entidad: "foto" });
    await sincronizar();
    expect(api.subirFotoRemota).toHaveBeenCalledWith("f1", btoa("hola"));
  });

  it("si el backend todavía no tiene deseos, lo demás se sincroniza y los de aquí siguen", async () => {
    const deseo: Deseo = { id: "d", nombre: "Playa", tipo: "viaje", monto: 0, creadoPor: "Mau", creadoEn: "" };
    await guardarDeseo(deseo);
    servidor.set("a", mov("a"));
    vi.mocked(api.listarDeseosRemotos).mockRejectedValueOnce(new api.ErrorApi(404, "Not Found"));
    await sincronizar();
    expect(await idsLocales()).toEqual(["a"]);
    expect(await obtenerDeseos()).toEqual([deseo]);
  });
});
