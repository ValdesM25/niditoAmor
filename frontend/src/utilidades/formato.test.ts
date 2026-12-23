import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diasParaElProximoPago, fechaLocalISO, mesActualISO } from "./formato";

beforeEach(() => {
  vi.stubEnv("TZ", "America/Mexico_City");
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("fechas locales", () => {
  it("un gasto a las 8 pm se queda en el día y el mes de hoy", () => {
    vi.setSystemTime(new Date("2026-08-01T02:00:00Z")); // 31 de julio, 8 pm en México
    expect(fechaLocalISO()).toBe("2026-07-31");
    expect(mesActualISO()).toBe("2026-07");
  });
});

describe("diasParaElProximoPago", () => {
  it("es 0 durante todo el día de pago", () => {
    expect(diasParaElProximoPago(15, new Date(2026, 6, 15, 20, 30))).toBe(0);
  });
  it("cuenta días de calendario, no horas", () => {
    expect(diasParaElProximoPago(16, new Date(2026, 6, 15, 20, 30))).toBe(1);
  });
  it("salta al mes siguiente si ya pasó", () => {
    expect(diasParaElProximoPago(5, new Date(2026, 11, 22))).toBe(14);
  });
  it("un pago el día 31 cae el último día en meses cortos", () => {
    expect(diasParaElProximoPago(31, new Date(2026, 1, 20))).toBe(8);
  });
});
