import { useState } from "react";
import { personaLogueada } from "../auth/sesion";
import { cambiarAvisos, hayAvisos, tiposPrendidos } from "../datos/avisos";
import type { TipoAviso } from "../datos/avisos";
import type { Avisar } from "./Aviso";

export function AjustesAvisos({ avisar }: { avisar: Avisar }) {
  const [prendidos, setPrendidos] = useState(tiposPrendidos);
  const [cambiando, setCambiando] = useState(false);
  const laOtra = personaLogueada() === "Mau" ? "Daya" : "Mau";
  const opciones: [TipoAviso, string][] = [
    ["actividad", `Lo que anote o reaccione ${laOtra}`],
    ["recibos", "Recibos que vencen hoy o mañana"],
    ["resumen", "Resumen del mes"],
  ];

  async function alternar(tipo: TipoAviso) {
    const nuevos = prendidos.includes(tipo) ? prendidos.filter((t) => t !== tipo) : [...prendidos, tipo];
    setCambiando(true);
    try {
      if (await cambiarAvisos(nuevos)) setPrendidos(nuevos);
      else avisar("Falta dar permiso de notificaciones a Nidito en los ajustes del celular.");
    } catch {
      avisar("No se pudo cambiar. Revisa tu conexión.");
      setPrendidos(tiposPrendidos());
    } finally {
      setCambiando(false);
    }
  }

  return (
    <section className="bloque">
      <h2>Avisos en este celular</h2>
      {!hayAvisos() ? (
        <p className="ayuda">Este navegador no puede recibir avisos.</p>
      ) : (
        opciones.map(([tipo, texto]) => (
          <label className="fila-ajuste" key={tipo}>
            <span>{texto}</span>
            <input
              type="checkbox"
              role="switch"
              className="interruptor"
              checked={prendidos.includes(tipo)}
              disabled={cambiando}
              onChange={() => void alternar(tipo)}
            />
          </label>
        ))
      )}
    </section>
  );
}
