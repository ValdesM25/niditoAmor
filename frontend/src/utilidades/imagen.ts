const LADO_MAXIMO = 1600; // suficiente para que se lea un ticket
const CALIDAD = 0.8;

// Las fotos del celular pesan varios MB; así quedan en unos 300 KB.
export async function reducirFoto(archivo: Blob): Promise<Blob> {
  const original = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(original.width, original.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(original.width * escala);
  lienzo.height = Math.round(original.height * escala);
  const contexto = lienzo.getContext("2d")!;
  contexto.fillStyle = "#ffffff"; // los PNG transparentes saldrían en negro
  contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  contexto.drawImage(original, 0, 0, lienzo.width, lienzo.height);
  original.close();
  return new Promise((resolve, reject) => {
    lienzo.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo procesar la foto"))),
      "image/jpeg",
      CALIDAD,
    );
  });
}

export async function aBase64(imagen: Blob): Promise<string> {
  const bytes = new Uint8Array(await imagen.arrayBuffer());
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

export function desdeBase64(texto: string): Blob {
  return new Blob([Uint8Array.from(atob(texto), (letra) => letra.charCodeAt(0))], { type: "image/jpeg" });
}
