interface Props<T extends string> {
  etiqueta: string;
  opciones: readonly T[];
  valor: T;
  alCambiar: (valor: T) => void;
  textos?: Partial<Record<T, string>>;
}

export function Selector<T extends string>({ etiqueta, opciones, valor, alCambiar, textos }: Props<T>) {
  return (
    <div className="selector" role="group" aria-label={etiqueta}>
      {opciones.map((opcion) => (
        <button type="button" key={opcion} aria-pressed={opcion === valor} onClick={() => alCambiar(opcion)}>
          {textos?.[opcion] ?? opcion}
        </button>
      ))}
    </div>
  );
}
