import { PALETA } from "../utilidades/configuracion";

export function ElegirColor({ color, alCambiar }: { color: string; alCambiar: (color: string) => void }) {
  return (
    <div className="muestras" role="group" aria-label="Color">
      {PALETA.map((opcion, i) => (
        <button
          type="button"
          key={opcion}
          aria-label={`Color ${i + 1}`}
          aria-pressed={opcion === color}
          onClick={() => alCambiar(opcion)}
        >
          <i style={{ background: opcion }} />
        </button>
      ))}
    </div>
  );
}
