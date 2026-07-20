import type { Config, Congelado, Movimiento } from "../calculos/tipos";
import { guardarCongelado, guardarConfig, guardarMovimiento, obtenerMovimientos } from "./db";

// Datos de ejemplo para que la app se sienta bien en Fase 1, sin backend todavía.
// Se cargan una sola vez: si ya hay movimientos guardados, no se vuelve a sembrar.

const CONFIG_MOCK: Config = {
  ingresoMau: 1_200_000, // $12,000.00
  ingresoDaya: 700_000, // $7,000.00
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
    "Colchón mudanza": 2_000_000,
    "Fondo de emergencia": 3_000_000,
    "Muebles/equipo depa": 1_000_000,
  },
  semanasParaMudanza: 10,
};

function formatoFecha(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

function haceNMeses(meses: number, dia: number): string {
  const fecha = new Date();
  fecha.setDate(dia);
  fecha.setMonth(fecha.getMonth() - meses);
  return formatoFecha(fecha);
}

function movimientoMock(parcial: Omit<Movimiento, "id" | "creadoPor" | "creadoEn">): Movimiento {
  return {
    id: crypto.randomUUID(),
    creadoPor: "semilla",
    creadoEn: new Date().toISOString(),
    ...parcial,
  };
}

function generarMovimientosMock(): Movimiento[] {
  return [
    // Mes anterior
    movimientoMock({ tipo: "Ingreso", categoria: "Sueldo", quien: "Mau", monto: 1_200_000, fecha: haceNMeses(1, 1) }),
    movimientoMock({ tipo: "Ingreso", categoria: "Sueldo", quien: "Daya", monto: 700_000, fecha: haceNMeses(1, 1) }),
    movimientoMock({ tipo: "Egreso", categoria: "Renta", quien: "Ambos", monto: 600_000, fecha: haceNMeses(1, 3) }),
    movimientoMock({ tipo: "Egreso", categoria: "Servicios", quien: "Mau", monto: 120_000, fecha: haceNMeses(1, 5) }),
    movimientoMock({ tipo: "Egreso", categoria: "Comida", quien: "Daya", monto: 250_000, fecha: haceNMeses(1, 10), nota: "Súper de la quincena" }),
    movimientoMock({ tipo: "Egreso", categoria: "Transporte", quien: "Mau", monto: 80_000, fecha: haceNMeses(1, 12) }),
    movimientoMock({ tipo: "Egreso", categoria: "Salidas", quien: "Ambos", monto: 60_000, fecha: haceNMeses(1, 18), nota: "Cine" }),
    // Mes actual
    movimientoMock({ tipo: "Ingreso", categoria: "Sueldo", quien: "Mau", monto: 1_200_000, fecha: haceNMeses(0, 1) }),
    movimientoMock({ tipo: "Ingreso", categoria: "Sueldo", quien: "Daya", monto: 700_000, fecha: haceNMeses(0, 1) }),
    movimientoMock({ tipo: "Egreso", categoria: "Renta", quien: "Ambos", monto: 600_000, fecha: haceNMeses(0, 3) }),
    movimientoMock({ tipo: "Egreso", categoria: "Servicios", quien: "Daya", monto: 110_000, fecha: haceNMeses(0, 4) }),
    movimientoMock({ tipo: "Egreso", categoria: "Comida", quien: "Mau", monto: 90_000, fecha: haceNMeses(0, 6), nota: "Súper del estacionamiento" }),
    movimientoMock({ tipo: "Egreso", categoria: "Comida", quien: "Ambos", monto: 145_000, fecha: haceNMeses(0, 14) }),
    movimientoMock({ tipo: "Egreso", categoria: "Transporte", quien: "Daya", monto: 70_000, fecha: haceNMeses(0, 9) }),
  ];
}

function generarCongeladosMock(): Congelado[] {
  return [
    { id: crypto.randomUUID(), fecha: haceNMeses(1, 2), cajita: "Colchón mudanza", quien: "Mau", monto: 300_000 },
    { id: crypto.randomUUID(), fecha: haceNMeses(0, 2), cajita: "Colchón mudanza", quien: "Daya", monto: 200_000 },
    { id: crypto.randomUUID(), fecha: haceNMeses(0, 2), cajita: "Fondo de emergencia", quien: "Ambos", monto: 150_000 },
  ];
}

export async function inicializarDatosMock(): Promise<void> {
  const existentes = await obtenerMovimientos();
  if (existentes.length > 0) return;

  await guardarConfig(CONFIG_MOCK);
  await Promise.all(generarMovimientosMock().map(guardarMovimiento));
  await Promise.all(generarCongeladosMock().map(guardarCongelado));
}
