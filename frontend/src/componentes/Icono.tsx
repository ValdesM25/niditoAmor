const TRAZOS = {
  comida: "M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1-3 4-3 7h3v11",
  salidas: "M5 4h14l-7 8zM12 12v8M8 20h8",
  transporte: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2",
  casa: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6",
  servicios: "M13 3L5 14h6l-1 7 8-11h-6z",
  mudanza: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9",
  personal: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  otro: "M6 12h.01M12 12h.01M18 12h.01",
  dinero: "M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M6 12h.01M18 12h.01",
  super: "M3 4h2l2.500 11h10L20 7H6M9 20h.01M17 20h.01",
  lista: "M5 7h14M5 12h14M5 17h9",
  metas: "M6 21V4M6 5h11l-2 4 2 4H6",
  recibo: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  mas: "M12 5v14M5 12h14",
  cerrar: "M6 6l12 12M18 6L6 18",
  atras: "M15 5l-7 7 7 7",
  adelante: "M9 5l7 7-7 7",
  borrar: "M9 5h11v14H9l-6-7zM12 9.500l5 5M17 9.500l-5 5",
  basura: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  palomita: "M5 13l4 4L19 7",
  cafe: "M5 8h12v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 10h1.500a2.500 2.500 0 0 1 0 5H17M8 3v2M12 3v2",
  salud: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
  ropa: "M8 4l4 3 4-3 5 4-3 4-1-1v9H7v-9l-1 1-3-4z",
  avion: "M3 13l18-8-7 16-3-7z",
  juego:
    "M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.500 1.500L14 14h-4l-1.500 1.500A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4zM8 10v3M6.500 11.500h3M16 11.500h.01",
  libro: "M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6",
  musica:
    "M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0",
  mascota: "M12 12c-3 0-5 3-5 5s2 3 5 3 5-1 5-3-2-5-5-5M5.500 10.500h.01M9.500 6.500h.01M14.500 6.500h.01M18.500 10.500h.01",
  celular: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
  regalo: "M5 11h14v9H5zM4 7h16v4H4zM12 7v13M12 7c-5 0-5-4-2.500-4S12 7 12 7s0-4 2.500-4S17 7 12 7",
  camara: "M4 8h4l1.500-3h5L16 8h4v11H4zM12 16.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  calendario: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  editar: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  estrella: "M12 4l2.500 5 5.500.8-4 3.900 1 5.500-5-2.700-5 2.700 1-5.500-4-3.900 5.500-.8z",
  enviar: "M12 20V5M6 11l6-6 6 6",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, tamano = 22 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg
      className="icono"
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
