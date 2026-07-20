// Cliente mínimo de Cognito Identity Provider vía fetch directo — la API de
// Cognito es JSON plano sobre HTTPS, no hace falta el SDK de Amplify (que
// pesa mucho) para un login simple de usuario+contraseña.

const URL_COGNITO = `https://cognito-idp.${import.meta.env.VITE_AWS_REGION}.amazonaws.com/`;
const CLIENT_ID = import.meta.env.VITE_USER_POOL_CLIENT_ID;

interface ResultadoAutenticacion {
  AccessToken: string;
  IdToken: string;
  RefreshToken?: string;
  ExpiresIn: number;
}

async function llamarCognito(accion: string, cuerpo: Record<string, unknown>): Promise<ResultadoAutenticacion> {
  const respuesta = await fetch(URL_COGNITO, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `AWSCognitoIdentityProviderService.${accion}`,
    },
    body: JSON.stringify(cuerpo),
  });

  const datos = await respuesta.json();

  if (!respuesta.ok) {
    const mensaje = datos.message || datos.__type || "No se pudo iniciar sesión";
    throw new Error(mensaje);
  }

  return datos.AuthenticationResult as ResultadoAutenticacion;
}

export async function iniciarSesion(usuario: string, contrasena: string): Promise<ResultadoAutenticacion> {
  return llamarCognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: usuario, PASSWORD: contrasena },
  });
}

export async function refrescarSesion(refreshToken: string): Promise<ResultadoAutenticacion> {
  return llamarCognito("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    ClientId: CLIENT_ID,
    AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
}
