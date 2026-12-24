# Infra

AWS CDK en Python. `cdk deploy` levanta la tabla DynamoDB, el bucket de
fotos, los Lambdas (backend, avisos y resumen semanal), la tarea diaria de avisos, el User Pool de Cognito y la API Gateway HTTP API.

## Cómo correr local

```bash
cd infra
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Sintetiza el CloudFormation sin tocar AWS — sirve para validar cambios
export JSII_SILENCE_WARNING_UNTESTED_NODE_VERSION=1
npx aws-cdk@2 synth
```

`cdk synth` **no necesita credenciales de AWS** — solo genera y valida la
plantilla localmente. Las credenciales recién hacen falta para `cdk deploy`.

## Cómo deployar

1. Confirma que tienes sesión de AWS CLI activa: `aws sts get-caller-identity`.
2. La primera vez en la cuenta/región: `npx aws-cdk@2 bootstrap`.
3. `npx aws-cdk@2 deploy` — pide confirmación antes de crear/cambiar recursos
   en tu cuenta real de AWS.
4. Del output, guarda `ApiUrl`, `UserPoolId` y `UserPoolClientId` — el
   frontend los necesita (ver `frontend/.env`).

## Cómo crear los usuarios en Cognito

El registro público está deshabilitado a propósito — la app siempre va a
tener exactamente dos usuarios: Mau y Daya. Después del primer deploy:

```bash
USER_POOL_ID=<el UserPoolId del output> ./crear_usuarios.sh
```

Te va a pedir la contraseña de cada quien de forma interactiva (no queda en
el historial de la shell). Antes de correrlo hay que decidir esas dos
contraseñas.

**Si alguien olvida su contraseña:** como el recovery automático está
deshabilitado (`AccountRecovery.NONE`), solo se puede resetear a mano:

```bash
aws cognito-idp admin-set-user-password \
  --user-pool-id <UserPoolId> \
  --username Mau \
  --password "nueva-contraseña" \
  --permanent
```

## Access patterns de DynamoDB

Tabla single-table, `pk` fijo siempre en `"PAREJA#nidito"` (solo hay una
pareja usando la app):

| Qué se guarda | `sk` |
|---|---|
| Movimiento | `MOV#<fecha ISO>#<id>` |
| Congelado (depósito a cajita) | `CONG#<fecha ISO>#<id>` |
| Config (singleton) | `CONFIG` |
| Servicio (calendario de pagos) | `SERVICIO#<id>` |
| Artículo del súper | `ARTICULO#<id>` |
| Registro de compra real | `COMPRA#<fecha ISO>#<id>` |
| Sesión de compra en vivo (singleton) | `SESION_COMPRA` |
| Deseo (cita, viaje o cosa) | `DESEO#<id>` |
| Celular suscrito a los avisos | `AVISO#<id>` |

- **Movimientos por rango de fechas:** `Query` con `sk BETWEEN "MOV#<desde>" AND "MOV#<hasta>~"` (o `begins_with("MOV#")` si no se filtra). Como el `sk` empieza con la fecha ISO, el orden lexicográfico coincide con el orden cronológico.
- **Congelados por cajita:** se traen todos con `begins_with("CONG#")` y se filtra por `cajita` en el Lambda. El volumen de datos de una pareja (un puñado de depósitos a 3 cajitas) no justifica un GSI — así lo pide el spec.
- **Eliminar un movimiento:** el `DELETE /movimientos/{id}` solo trae el `id`, no la fecha, así que primero se hace un `Query` con `FilterExpression id=:id` sobre el rango `MOV#` para encontrar su `sk` real, y luego se borra con `pk`+`sk`. Un query extra es aceptable a esta escala.
- **Sesión de compra en vivo:** documento singleton con un mapa `items: {articuloId: {comprado, precio, quien}}`. Se actualiza con `UpdateExpression` sobre un solo `items.#id` a la vez (no reescribe el documento completo), así que si Mau y Daya marcan artículos distintos al mismo tiempo no se pisan entre sí. Ambos celulares hacen `GET /sesion-compra` cada ~3s mientras el "Modo comprando" está abierto — con 2 usuarios, ese polling reemplaza sin problema a un WebSocket real y no agrega infraestructura nueva.
- Sin GSI. Si el volumen crece mucho (no debería, es una app de 2 personas), el primer candidato sería un GSI por `cajita` para congelados o por `articuloId` para compras.

## Resumen semanal para Remo

`GET /resumen-semanal?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` lo atiende un Lambda
aparte que solo puede leer la tabla. No usa Cognito: pide
`Authorization: Bearer <token>`. Mientras no haya token, responde 401 a todo.

El token es el parámetro `TokenResumenSemanal` del stack. Se pone después del
primer deploy que lo incluye, y los siguientes lo conservan. No hay que editar
la variable de entorno directo en el Lambda: CloudFormation la puede pisar.

```bash
TOKEN=$(openssl rand -hex 32)   # guárdalo también en la configuración de Remo
aws cloudformation update-stack --region us-east-1 --stack-name NiditoAmorStack \
  --use-previous-template --capabilities CAPABILITY_NAMED_IAM \
  --parameters ParameterKey=TokenResumenSemanal,ParameterValue="$TOKEN" \
               ParameterKey=BootstrapVersion,UsePreviousValue=true
```

Para cambiarlo se repite lo mismo con otro token. El límite de la ruta es de 5
peticiones por minuto (API Gateway lo aplica de forma aproximada).

## Costo esperado

`PAY_PER_REQUEST` en Dynamo + Lambda + API Gateway HTTP API caben cómodos en
el free tier de AWS para ~300 requests/mes de 2 usuarios. Nada de NAT
gateways, RDS, ni servicios con costo fijo. Leer un ticket con Textract cuesta
cerca de US$0.01; las fotos en S3, centavos. Las llaves de los avisos viven en
SSM (`/nidito-amor/llaves-avisos`).

## Auth (Cognito) — notas para quien no lo ha usado

- **User Pool:** `self_sign_up_enabled=False` — nadie se puede registrar solo, únicamente Mau crea usuarios (con el script de arriba o desde la consola de AWS).
- **User Pool Client:** sin secret (`generate_secret=False`) porque el frontend es una SPA en el navegador — un secret ahí no se puede proteger, así que Cognito recomienda clientes públicos para este caso.
- **Auth flow:** `ALLOW_USER_PASSWORD_AUTH` — el frontend manda usuario+contraseña directo a la API de Cognito (sin Hosted UI, para que el login se sienta parte de la app y no un redirect a una pantalla genérica de AWS).
- **Refresh token de 90 días:** para que Daya no tenga que loguearse cada semana (requisito del spec). El frontend debe usar ese refresh token para renovar el access token silenciosamente antes de que expire (1 hora).
- **JWT authorizer en API Gateway:** valida el `access token` de Cognito en cada request — si el token es inválido o expiró, API Gateway responde 401 antes de que el Lambda se entere.
- **CORS:** habilitado para `https://nidito.mauvaldes.dev` (producción, Vercel) y `http://localhost:5173` (desarrollo).
