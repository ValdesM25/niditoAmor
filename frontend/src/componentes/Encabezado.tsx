import { Icono } from "./Icono";

export function Encabezado({ titulo, alRegresar }: { titulo: string; alRegresar?: () => void }) {
  return (
    <header className="encabezado">
      {alRegresar && (
        <button type="button" className="boton-icono" onClick={alRegresar} aria-label="Regresar">
          <Icono nombre="atras" tamano={24} />
        </button>
      )}
      <h1>{titulo}</h1>
    </header>
  );
}
