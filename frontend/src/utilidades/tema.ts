const CLAVE_TEMA = "nidito-tema";

export type Tema = "light" | "dark";

export function obtenerTema(): Tema {
  return localStorage.getItem(CLAVE_TEMA) === "dark" ? "dark" : "light";
}

export function aplicarTema(tema: Tema): void {
  document.documentElement.setAttribute("data-theme", tema);
  localStorage.setItem(CLAVE_TEMA, tema);
}

export function alternarTema(): Tema {
  const nuevo: Tema = obtenerTema() === "dark" ? "light" : "dark";
  aplicarTema(nuevo);
  return nuevo;
}
