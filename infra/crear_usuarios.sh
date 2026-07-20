#!/usr/bin/env bash
set -euo pipefail

# Crea los dos usuarios de Nidito de Amor en el User Pool de Cognito.
# El registro público está deshabilitado a propósito — estos son los
# únicos dos usuarios que va a tener la app, siempre.
#
# Uso (después de `cdk deploy`, con el UserPoolId que aparece en el output):
#   USER_POOL_ID=us-east-1_XXXXXXX ./crear_usuarios.sh
#
# Se puede correr más de una vez sin problema: si el usuario ya existe,
# solo se le (re)establece la contraseña.
#
# Pide la contraseña de forma interactiva (no queda en el historial de la
# shell ni en la lista de procesos). Requiere sesión de AWS CLI activa.
#
# Política de contraseña del User Pool (por defecto de Cognito): mínimo 8
# caracteres, con mayúscula, minúscula, número y símbolo.

if [ -z "${USER_POOL_ID:-}" ]; then
  echo "Falta USER_POOL_ID. Sácalo del output de 'cdk deploy' (UserPoolId)." >&2
  exit 1
fi

crear_usuario() {
  local username="$1"

  if aws cognito-idp admin-get-user --user-pool-id "$USER_POOL_ID" --username "$username" >/dev/null 2>&1; then
    echo "Usuario $username ya existe, solo le pongo la contraseña."
  else
    echo "Creando usuario: $username"
    aws cognito-idp admin-create-user \
      --user-pool-id "$USER_POOL_ID" \
      --username "$username" \
      --message-action SUPPRESS
  fi

  echo "Requisitos: mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo."
  read -rsp "Contraseña permanente para $username: " password
  echo
  aws cognito-idp admin-set-user-password \
    --user-pool-id "$USER_POOL_ID" \
    --username "$username" \
    --password "$password" \
    --permanent
}

crear_usuario "Mau"
crear_usuario "Daya"

echo "Listo. Ambos pueden loguearse ya con usuario + esa contraseña."
