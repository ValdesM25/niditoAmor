# Backend

Un Lambda principal (Python 3.12) con un router interno detrás de API Gateway
HTTP API. Sin dependencias externas — solo usa `boto3`, que ya viene
incluido en el runtime de Lambda, así que el deploy es simplemente
empaquetar `src/` tal cual (sin Docker ni `pip install` en el asset).

## Estructura

- `src/calculos.py` — mismas fórmulas que `frontend/src/calculos/calculos.ts`, portadas a Python. Usadas por `GET /resumen`.
- `src/almacenamiento.py` — acceso a la tabla DynamoDB single-table (ver `infra/README.md` para los access patterns).
- `src/fotos.py` — fotos en S3 y lectura de tickets con Textract.
- `src/avisos.py` — qué se avisa y a quién, incluida la tarea diaria.
- `src/recibos.py` — cuándo vence cada recibo.
- `src/resumen_semanal.py` — otro Lambda, de solo lectura y con token propio: los agregados que Remo pone en el newsletter (ver `infra/README.md`).
- `avisos/` — segundo Lambda (Node 22, sin dependencias): cifra y manda los Web Push.
- `src/handler.py` — el Lambda: recibe el evento de API Gateway, rutea por `routeKey`, valida el body, y responde.

## Cómo correr los tests local

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install pytest "moto[dynamodb,s3]" boto3
.venv/bin/python -m pytest tests/ -v
cd avisos && node --test
```

`test_calculos.py` prueba las fórmulas puras (sin AWS). `test_handler.py`
prueba el Lambda completo contra una tabla DynamoDB mockeada con `moto` —
no toca AWS real ni necesita credenciales.

## Identidad del usuario

El Lambda no confía en lo que el cliente diga sobre quién hizo la
petición: el campo `creadoPor` de cada movimiento sale de los claims del
JWT que valida el authorizer de API Gateway (`requestContext.authorizer.jwt.claims.username`), no del body que manda el frontend.
