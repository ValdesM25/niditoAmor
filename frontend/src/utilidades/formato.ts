const formateadorPesos = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
});

export function formatoPesos(centavos: number): string {
  return formateadorPesos.format(centavos / 100);
}

export function pesosACentavos(texto: string): number {
  const numero = Number.parseFloat(texto.replace(",", "."));
  if (Number.isNaN(numero)) return 0;
  return Math.round(numero * 100);
}

// Fecha de HOY según el reloj del celular. No usar toISOString() para esto:
// da la fecha en UTC, y en México después de las 6 pm eso ya es "mañana".
export function fechaLocalISO(fecha: Date = new Date()): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

export function mesActualISO(): string {
  return fechaLocalISO().slice(0, 7);
}

function fechaDePago(anio: number, mes: number, diaDePago: number): Date {
  const ultimoDiaDelMes = new Date(anio, mes + 1, 0).getDate();
  return new Date(anio, mes, Math.min(diaDePago, ultimoDiaDelMes));
}

// Días de calendario hasta el próximo pago: 0 si es hoy. Un día 31 se paga el
// último día en los meses más cortos.
export function diasParaElProximoPago(diaDePago: number, ahora: Date = new Date()): number {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  let objetivo = fechaDePago(hoy.getFullYear(), hoy.getMonth(), diaDePago);
  if (objetivo < hoy) objetivo = fechaDePago(hoy.getFullYear(), hoy.getMonth() + 1, diaDePago);
  return Math.round((objetivo.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}

export function centavosAPesos(centavos: number): number {
  return centavos / 100;
}

export function sumarDias(fechaISO: string, dias: number): string {
  const [anio, mes, dia] = fechaISO.split("-").map(Number);
  return fechaLocalISO(new Date(anio, mes - 1, dia + dias));
}

export function diasEntre(desdeISO: string, hastaISO: string): number {
  return Math.round((Date.parse(hastaISO) - Date.parse(desdeISO)) / (1000 * 60 * 60 * 24));
}

// "Hoy", "Ayer" o "lun 15 dic"
export function fechaLegible(fechaISO: string, hoy: string = fechaLocalISO()): string {
  if (fechaISO === hoy) return "Hoy";
  if (fechaISO === sumarDias(hoy, -1)) return "Ayer";
  const [anio, mes, dia] = fechaISO.split("-").map(Number);
  return new Date(anio, mes - 1, dia)
    .toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" })
    .replace(/[.,]| de(?= )/g, "");
}

export function mesLegible(mesISO: string): string {
  const [anio, mes] = mesISO.split("-").map(Number);
  const nombre = new Date(anio, mes - 1, 1).toLocaleDateString("es-MX", { month: "long" });
  const conMayuscula = nombre[0].toUpperCase() + nombre.slice(1);
  return anio === new Date().getFullYear() ? conMayuscula : `${conMayuscula} ${anio}`;
}

export function diasLegibles(dias: number): string {
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  return `en ${dias} días`;
}
