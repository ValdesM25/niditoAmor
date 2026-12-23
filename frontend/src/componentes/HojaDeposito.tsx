import { useState } from "react";
import { personaLogueada } from "../auth/sesion";
import { sumarCongeladoPorCajita } from "../calculos/calculos";
import { PERSONAS } from "../calculos/tipos";
import type { Cajita, Persona } from "../calculos/tipos";
import { registrarDeposito } from "../datos/acciones";
import type { Datos } from "../datos/useDatos";
import { fechaLocalISO, formatoPesos, pesosACentavos } from "../utilidades/formato";
import { alTeclearMonto, montoLegible, teclear } from "../utilidades/monto";
import type { Tecla } from "../utilidades/monto";
import type { Avisar } from "./Aviso";
import type { Celebrar } from "./useCelebracion";
import { Hoja } from "./Hoja";
import { Selector } from "./Selector";
import { Teclado } from "./Teclado";

const HITOS = [1, 0.75, 0.5, 0.25];
const MOVIDAS = ["Guardar", "Sacar"] as const;

interface Props {
  datos: Datos;
  cajita: Cajita;
  alCerrar: () => void;
  avisar: Avisar;
  celebrar: Celebrar;
}

export function HojaDeposito({ datos, cajita, alCerrar, avisar, celebrar }: Props) {
  const nombre = datos.config.cajitas.find((c) => c.id === cajita)?.nombre ?? cajita;
  const meta = datos.config.metasCajitas[cajita] ?? 0;
  const saldo = sumarCongeladoPorCajita(datos.congelados, cajita);
  const [movida, setMovida] = useState<(typeof MOVIDAS)[number]>("Guardar");
  const [monto, setMonto] = useState("");
  const [quien, setQuien] = useState<Persona>(personaLogueada);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const centavos = pesosACentavos(monto);
  const sacando = movida === "Sacar";
  const alcanza = !sacando || centavos <= saldo;
  const tocar = (tecla: Tecla) => setMonto((actual) => teclear(actual, tecla));

  async function guardar() {
    if (centavos <= 0 || !alcanza || guardando) return;
    setGuardando(true);
    try {
      await registrarDeposito({
        id: crypto.randomUUID(),
        fecha: fechaLocalISO(),
        cajita,
        quien,
        monto: sacando ? -centavos : centavos,
        nota: nota.trim() || undefined,
      });
    } catch {
      avisar("No se pudo guardar. Intenta de nuevo.");
      setGuardando(false);
      return;
    }
    navigator.vibrate?.(20);
    alCerrar();
    const nuevo = saldo + centavos;
    const hito = !sacando && meta > 0 && HITOS.find((h) => saldo < meta * h && nuevo >= meta * h);
    if (!hito) avisar(`${formatoPesos(centavos)} ${sacando ? "menos en" : "más para"} ${nombre}`);
    else if (hito === 1) celebrar({ titulo: "¡Lo lograron!", texto: `Ya juntaron ${formatoPesos(nuevo)} para ${nombre}.` });
    else celebrar({ titulo: `¡Ya van al ${hito * 100}%!`, texto: `Solo faltan ${formatoPesos(meta - nuevo)} para ${nombre}.` });
  }

  return (
    <Hoja titulo={nombre} alCerrar={alCerrar} alTeclear={alTeclearMonto(tocar)}>
      {saldo > 0 && <Selector etiqueta="Movimiento" opciones={MOVIDAS} valor={movida} alCambiar={setMovida} />}
      <div className="monto-grande" aria-live="polite" data-vacio={monto === ""}>
        {montoLegible(monto)}
      </div>
      <p className={alcanza ? "pista-plan" : "pista-plan excedido"}>
        {sacando ? `Hay ${formatoPesos(saldo)} en esta cajita` : "Anota aquí lo que ya congelaron en Nu"}
      </p>
      <div className="fila-quien">
        <span>{sacando ? "¿Quién lo sacó?" : "¿Quién lo puso?"}</span>
        <Selector etiqueta="Persona" opciones={PERSONAS} valor={quien} alCambiar={setQuien} />
      </div>
      <input
        type="text"
        className="campo"
        aria-label="Nota"
        placeholder="Nota (opcional)"
        value={nota}
        onChange={(evento) => setNota(evento.target.value)}
      />
      <Teclado alTocar={tocar} />
      <div className="hoja-acciones">
        <button type="button" className="boton-principal" onClick={guardar} disabled={centavos <= 0 || !alcanza || guardando}>
          {movida}
        </button>
      </div>
    </Hoja>
  );
}
