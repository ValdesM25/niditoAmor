import { useEffect, useState } from "react";
import { obtenerConfig, obtenerCongelados, obtenerDeseos, obtenerMovimientos, obtenerServicios } from "../almacenamiento/db";
import type { Config, Congelado, Deseo, Movimiento, Servicio } from "../calculos/tipos";
import { alActualizarDatos } from "../sincronizacion/sync";
import { usarCategorias } from "../utilidades/categorias";

export interface Datos {
  movimientos: Movimiento[];
  congelados: Congelado[];
  servicios: Servicio[];
  deseos: Deseo[];
  config: Config;
}

// Datos locales, siempre al día: se recargan cuando algo cambia aquí o llega del otro celular.
export function useDatos(): Datos | null {
  const [datos, setDatos] = useState<Datos | null>(null);

  useEffect(() => {
    let vigente = 0;
    async function cargar() {
      const turno = ++vigente;
      const [movimientos, congelados, servicios, deseos, config] = await Promise.all([
        obtenerMovimientos(),
        obtenerCongelados(),
        obtenerServicios(),
        obtenerDeseos(),
        obtenerConfig(),
      ]);
      // Si mientras tanto se pidió otra carga, esta ya es vieja.
      if (turno !== vigente) return;
      usarCategorias(config.categorias);
      setDatos({ movimientos, congelados, servicios, deseos, config });
    }
    void cargar();
    const parar = alActualizarDatos(cargar);
    return () => {
      vigente = -1;
      parar();
    };
  }, []);

  return datos;
}
