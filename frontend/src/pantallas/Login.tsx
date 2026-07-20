import { useState } from "react";
import { iniciarSesion } from "../auth/sesion";

interface Props {
  alIniciarSesion: () => void;
}

export function Login({ alIniciarSesion }: Props) {
  const [usuario, setUsuario] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await iniciarSesion(usuario.trim(), contrasena);
      alIniciarSesion();
    } catch {
      setError("Usuario o contraseña incorrectos.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pantalla-login">
      <h1>Nidito de Amor</h1>
      <p className="login-subtitulo">Inicia sesión para seguir registrando juntos.</p>

      <form className="formulario-login" onSubmit={enviar}>
        <input
          className="entrada-nota"
          type="text"
          placeholder="Usuario"
          autoComplete="username"
          value={usuario}
          onChange={(evento) => setUsuario(evento.target.value)}
          autoFocus
        />
        <input
          className="entrada-nota"
          type="password"
          placeholder="Contraseña"
          autoComplete="current-password"
          value={contrasena}
          onChange={(evento) => setContrasena(evento.target.value)}
        />

        {error && <p className="login-error">{error}</p>}

        <button type="submit" className="boton-guardar" disabled={enviando || !usuario || !contrasena}>
          {enviando ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}
