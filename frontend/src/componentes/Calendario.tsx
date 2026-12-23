import type { Movimiento } from "../calculos/tipos";
import { fechaLegible, fechaLocalISO, formatoPesos } from "../utilidades/formato";

const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const NIVELES = 4;

interface Props {
  mes: string;
  movimientos: Movimiento[]; // solo los de ese mes
  dia: string | null;
  alElegir: (fecha: string) => void;
}

// Del 0 (nada) al 4. Se compara el lugar que ocupa cada día y no el monto: si
// no, el día de la renta dejaría a todos los demás igual de claritos.
function calcularNiveles(totales: Map<string, number>): Map<string, number> {
  const orden = [...totales.entries()].sort(([, a], [, b]) => a - b);
  return new Map(orden.map(([fecha], i) => [fecha, Math.ceil(((i + 1) / orden.length) * NIVELES)]));
}

export function Calendario({ mes, movimientos, dia, alElegir }: Props) {
  const totales = new Map<string, number>();
  for (const mov of movimientos) {
    if (mov.tipo === "Egreso") totales.set(mov.fecha, (totales.get(mov.fecha) ?? 0) + mov.monto);
  }
  const niveles = calcularNiveles(totales);
  const hoy = fechaLocalISO();
  const [anio, numero] = mes.split("-").map(Number);
  const cuantos = new Date(anio, numero, 0).getDate();
  const huecos = (new Date(anio, numero - 1, 1).getDay() + 6) % 7; // la semana empieza en lunes

  return (
    <section>
      <div className="calendario" role="group" aria-label="Gasto por día">
        {DIAS.map((letra, i) => (
          <span key={i} aria-hidden="true">
            {letra}
          </span>
        ))}
        {Array.from({ length: cuantos }, (_, i) => {
          const fecha = `${mes}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              type="button"
              key={fecha}
              data-nivel={niveles.get(fecha) ?? 0}
              data-hoy={fecha === hoy}
              aria-pressed={fecha === dia}
              aria-label={`${fechaLegible(fecha)}: ${formatoPesos(totales.get(fecha) ?? 0)}`}
              disabled={fecha > hoy}
              style={i === 0 ? { gridColumnStart: huecos + 1 } : undefined}
              onClick={() => alElegir(fecha)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="calendario-guia" aria-hidden="true">
        Menos
        {[1, 2, 3, 4].map((nivel) => (
          <i key={nivel} data-nivel={nivel} />
        ))}
        Más
      </p>
    </section>
  );
}
