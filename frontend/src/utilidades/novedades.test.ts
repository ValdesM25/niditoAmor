import { describe, expect, it } from "vitest";
import { semanasParaCajita } from "../calculos/calculos";
import type { Congelado, Movimiento } from "../calculos/tipos";
import { calcularWrapped, mesAnterior } from "../calculos/wrapped";
import { completarConfig, idNuevo } from "./configuracion";
import { enlaceSeguro } from "./deseos";
import { gastosFrecuentes } from "./frecuentes";
import { aBase64, desdeBase64 } from "./imagen";

const mov = (datos: Partial<Movimiento>): Movimiento => ({
  id: crypto.randomUUID(),
  fecha: "2026-11-10",
  tipo: "Egreso",
  categoria: "Comida",
  quien: "Mau",
  monto: 6500,
  creadoPor: "Mau",
  creadoEn: "2026-11-10T12:00:00Z",
  ...datos,
});

describe("gastosFrecuentes", () => {
  const hoy = "2026-12-01";

  it("junta por nota sin importar mayúsculas y usa el último monto", () => {
    const lista = [mov({ nota: "Uber", monto: 8000 }), mov({ nota: "uber ", monto: 9000, fecha: "2026-11-20" })];
    expect(gastosFrecuentes(lista, hoy).map((m) => m.monto)).toEqual([9000]);
  });

  it("sin nota, solo si cuesta igual", () => {
    expect(gastosFrecuentes([mov({}), mov({ monto: 1 })], hoy)).toHaveLength(0);
    expect(gastosFrecuentes([mov({}), mov({})], hoy)).toHaveLength(1);
  });

  it("no propone recibos, súper, sorpresas, ingresos ni cosas viejas", () => {
    const doble = (datos: Partial<Movimiento>) => [mov(datos), mov(datos)];
    const lista = [
      ...doble({ nota: "Pago: Renta" }),
      ...doble({ nota: "Súper (3 artículos)" }),
      ...doble({ nota: "Anillo", sorpresaHasta: "2026-12-24" }),
      ...doble({ categoria: "Sorpresa", oculto: true }),
      ...doble({ tipo: "Ingreso", nota: "Venta" }),
      ...doble({ nota: "Cine", fecha: "2026-08-01" }),
    ];
    expect(gastosFrecuentes(lista, hoy)).toEqual([]);
  });
});

describe("calcularWrapped", () => {
  const movimientos = [
    mov({ nota: "Pago: Renta", categoria: "Renta", monto: 700000, fecha: "2026-11-01" }),
    mov({ nota: "Café", fecha: "2026-11-03", reacciones: { Daya: { emoji: "❤️" } } }),
    mov({ nota: "café", fecha: "2026-11-04", reacciones: { Daya: { emoji: "❤️" }, Mau: { emoji: "😂" } } }),
    mov({ nota: "Concierto", categoria: "Salidas", monto: 98000, fecha: "2026-11-14" }),
    mov({ monto: 500000, fecha: "2026-10-05" }),
    mov({ tipo: "Ingreso", categoria: "Sueldo", monto: 1200000 }),
  ];
  const congelados: Congelado[] = [
    { id: "a", fecha: "2026-11-02", cajita: "x", quien: "Mau", monto: 50000 },
    { id: "b", fecha: "2026-11-09", cajita: "x", quien: "Mau", monto: -20000 },
    { id: "c", fecha: "2026-10-09", cajita: "x", quien: "Mau", monto: 99 },
  ];

  it("cuenta el mes sin que la renta gane todo", () => {
    expect(calcularWrapped(movimientos, congelados, "2026-11")).toEqual({
      gastado: 811000,
      gastadoAntes: 500000,
      categoria: { id: "Salidas", total: 98000 },
      favorito: { nota: "Café", veces: 2, total: 13000 },
      diaMasCaro: { fecha: "2026-11-14", total: 98000 },
      guardado: 30000,
      reaccion: { de: "Daya", emoji: "❤️", veces: 2 },
    });
  });

  it("aguanta un mes vacío y el cambio de año", () => {
    expect(calcularWrapped([], [], "2026-11")).toMatchObject({ gastado: 0, categoria: null, favorito: null, reaccion: null });
    expect(mesAnterior("2027-01")).toBe("2026-12");
  });
});

describe("configuración", () => {
  it("le pone categorías y cajitas a una config de antes, sin tocar lo suyo", () => {
    const vieja = { ingresoMau: 5, metasCajitas: { "Colchón mudanza": 9 } };
    const config = completarConfig(vieja);
    expect(config.ingresoMau).toBe(5);
    expect(config.metasCajitas["Colchón mudanza"]).toBe(9);
    expect(config.categorias).toHaveLength(8);
    expect(config.cajitas).toHaveLength(3);
  });

  it("no repite ids ni choca con las reglas de ahorro", () => {
    expect(idNuevo("Mascota", ["Comida"])).toBe("Mascota");
    expect(idNuevo("comida", ["Comida", "comida 2"])).toBe("comida 3");
    expect(idNuevo("Fondo de emergencia", [])).toBe("Fondo de emergencia 2");
  });

  it("calcula las semanas de una cajita con o sin fecha", () => {
    expect(semanasParaCajita("2026-12-15", "2026-12-01", 9)).toBe(2);
    expect(semanasParaCajita("2026-11-01", "2026-12-01", 9)).toBe(0);
    expect(semanasParaCajita(null, "2026-12-01", 9)).toBe(9);
  });
});

describe("enlaceSeguro", () => {
  it("solo deja abrir páginas web", () => {
    expect(enlaceSeguro("amazon.com.mx/x")).toBe("https://amazon.com.mx/x");
    expect(enlaceSeguro("http://a.mx/")).toBe("http://a.mx/");
    expect(enlaceSeguro("javascript:alert(1)")).toBeNull();
    expect(enlaceSeguro("")).toBeNull();
  });
});

it("una foto grande sobrevive el viaje en base64", async () => {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
  const vuelta = desdeBase64(await aBase64(new Blob([bytes])));
  expect(new Uint8Array(await vuelta.arrayBuffer())).toEqual(bytes);
});
