import { describe, expect, it } from "vitest";
import type { Movimiento, Servicio } from "../calculos/tipos";
import { fechaLegible, sumarDias } from "./formato";
import { montoLegible, teclear } from "./monto";
import type { Tecla } from "./monto";
import { agruparPorDia } from "./movimientos";
import { estadoDelRecibo, notaDePago, ordenarRecibos } from "./recibos";

const escribir = (teclas: string) => [...teclas].reduce((monto, tecla) => teclear(monto, tecla as Tecla), "");

describe("teclado de montos", () => {
  it("arma montos con centavos y no pasa de dos decimales", () => {
    expect(escribir("805.509")).toBe("805.50");
    expect(montoLegible("1805.5")).toBe("$1,805.5");
  });
  it("ignora ceros a la izquierda y puntos repetidos", () => {
    expect(escribir("0080")).toBe("80");
    expect(escribir(".5.5")).toBe("0.55");
  });
  it("tiene un tope de dígitos y borra", () => {
    expect(escribir("123456789")).toBe("1234567");
    expect(teclear("80", "borrar")).toBe("8");
    expect(teclear("", "borrar")).toBe("");
  });
});

const mov = (datos: Partial<Movimiento>): Movimiento => ({
  id: crypto.randomUUID(),
  fecha: "2026-07-10",
  tipo: "Egreso",
  categoria: "Servicios",
  quien: "Mau",
  monto: 100,
  creadoPor: "Mau",
  creadoEn: "2026-07-10T12:00:00Z",
  ...datos,
});

describe("recibos", () => {
  const internet: Servicio = { id: "s1", nombre: "Internet", categoria: "Servicios", montoEstimado: 60000, diaDePago: 15 };
  const pago = (fecha: string) => mov({ fecha, nota: notaDePago(internet) });

  it("un pago adelantado cubre el recibo que viene", () => {
    expect(estadoDelRecibo(internet, [pago("2026-07-10")], new Date(2026, 6, 14))).toMatchObject({ dias: 1, pagado: true });
  });
  it("el pago del mes pasado no cubre el de este mes", () => {
    expect(estadoDelRecibo(internet, [pago("2026-06-15")], new Date(2026, 6, 14)).pagado).toBe(false);
  });
  it("pone primero lo que falta por pagar", () => {
    const luz: Servicio = { ...internet, id: "s2", nombre: "Luz", diaDePago: 28 };
    const orden = ordenarRecibos([internet, luz], [pago("2026-07-10")], new Date(2026, 6, 14));
    expect(orden.map((r) => r.servicio.nombre)).toEqual(["Luz", "Internet"]);
  });
});

describe("agruparPorDia", () => {
  it("ordena lo más nuevo arriba y suma solo egresos", () => {
    const dias = agruparPorDia([
      mov({ id: "a", fecha: "2026-07-09" }),
      mov({ id: "b", creadoEn: "2026-07-10T08:00:00Z" }),
      mov({ id: "c", creadoEn: "2026-07-10T20:00:00Z", tipo: "Ingreso", monto: 900 }),
    ]);
    expect(dias.map((d) => [d.fecha, d.gastado, d.movimientos.map((m) => m.id)])).toEqual([
      ["2026-07-10", 100, ["c", "b"]],
      ["2026-07-09", 100, ["a"]],
    ]);
  });
});

describe("fechas legibles", () => {
  it("dice Hoy, Ayer o la fecha corta", () => {
    expect(fechaLegible("2026-08-01", "2026-08-01")).toBe("Hoy");
    expect(fechaLegible("2026-07-31", "2026-08-01")).toBe("Ayer");
    expect(fechaLegible("2026-07-20", "2026-08-01")).toBe("lun 20 jul");
    expect(sumarDias("2026-02-28", 1)).toBe("2026-03-01");
  });
});
