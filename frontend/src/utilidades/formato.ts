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

export function mesActualISO(): string {
  return new Date().toISOString().slice(0, 7);
}

export function centavosAPesos(centavos: number): number {
  return centavos / 100;
}
