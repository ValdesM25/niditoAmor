import { iniciarSesion as iniciarSesionCognito, refrescarSesion } from "./cognito";

const CLAVE_STORAGE = "nidito-sesion";

// Margen de seguridad: refrescamos el access token un poco antes de que
// expire de verdad, para no arriesgarnos a que una petición falle por unos
// segundos de diferencia de reloj.
const MARGEN_EXPIRACION_MS = 60_000;

interface Sesion {
  usuario: string;
  accessToken: string;
  idToken: string;
  refreshToken: string;
  expiraEn: number; // epoch ms
}

let promesaRefresco: Promise<string> | null = null;

function leerSesion(): Sesion | null {
  const crudo = localStorage.getItem(CLAVE_STORAGE);
  if (!crudo) return null;
  try {
    return JSON.parse(crudo) as Sesion;
  } catch {
    return null;
  }
}

function guardarSesion(sesion: Sesion): void {
  localStorage.setItem(CLAVE_STORAGE, JSON.stringify(sesion));
}

export function cerrarSesion(): void {
  localStorage.removeItem(CLAVE_STORAGE);
}

export function haySesion(): boolean {
  return leerSesion() !== null;
}

export function usuarioActual(): string | null {
  return leerSesion()?.usuario ?? null;
}

// Cognito no distingue mayúsculas en el usuario, así que aquí tampoco.
export function personaLogueada(): "Mau" | "Daya" {
  return usuarioActual()?.toLowerCase() === "daya" ? "Daya" : "Mau";
}

export async function iniciarSesion(usuario: string, contrasena: string): Promise<void> {
  const resultado = await iniciarSesionCognito(usuario, contrasena);
  if (!resultado.RefreshToken) {
    throw new Error("Cognito no devolvió refresh token — revisa la configuración del User Pool Client.");
  }
  guardarSesion({
    usuario,
    accessToken: resultado.AccessToken,
    idToken: resultado.IdToken,
    refreshToken: resultado.RefreshToken,
    expiraEn: Date.now() + resultado.ExpiresIn * 1000,
  });
}

// Devuelve un access token vigente, refrescándolo primero si ya expiró (o
// está por expirar). Si el refresh token también expiró, limpia la sesión
// y devuelve null para que la app regrese a la pantalla de login.
export async function obtenerAccessTokenValido(): Promise<string | null> {
  const sesion = leerSesion();
  if (!sesion) return null;

  if (Date.now() < sesion.expiraEn - MARGEN_EXPIRACION_MS) {
    return sesion.accessToken;
  }

  if (!promesaRefresco) {
    promesaRefresco = (async () => {
      try {
        const resultado = await refrescarSesion(sesion.refreshToken);
        guardarSesion({
          ...sesion,
          accessToken: resultado.AccessToken,
          idToken: resultado.IdToken,
          expiraEn: Date.now() + resultado.ExpiresIn * 1000,
        });
        return resultado.AccessToken;
      } catch {
        cerrarSesion();
        return "";
      } finally {
        promesaRefresco = null;
      }
    })();
  }

  const token = await promesaRefresco;
  return token || null;
}
