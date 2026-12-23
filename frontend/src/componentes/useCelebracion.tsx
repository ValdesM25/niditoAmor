import { useCallback, useState } from "react";
import { Celebracion } from "./Celebracion";
import type { Festejo } from "./Celebracion";

export type Celebrar = (festejo: Festejo) => void;

export function useCelebracion() {
  const [festejo, setFestejo] = useState<Festejo | null>(null);
  const celebrar = useCallback<Celebrar>((nuevo) => setFestejo(nuevo), []);
  const elemento = festejo && <Celebracion festejo={festejo} alCerrar={() => setFestejo(null)} />;
  return { celebrar, elemento };
}
