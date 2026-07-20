# Seed

Script para migrar el histórico de `plan_mudanza_mau_daya.xlsx` a DynamoDB. Se corre **una sola vez**; de ahí en adelante todo vive en la app.

## Preparar los CSV

Desde el Excel, exporta a CSV:

- La hoja **Registro**, con las columnas: `Fecha, Tipo, Categoría, Quién, Monto, Nota` (la columna `Mes` se ignora si viene, es derivada).
- La bitácora de **Ahorro** (opcional), con las columnas: `Fecha, Cajita, Quién, Monto, Nota`.

El monto va en pesos (ej. `150.50`), igual que exporta la propia app en `GET /export.csv`. Las fechas en formato `YYYY-MM-DD`.

## Correr la importación

```bash
cd seed
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
aws sts get-caller-identity   # confirma que tienes sesión de AWS activa

.venv/bin/python importar_csv.py --movimientos registro.csv --congelados ahorro.csv
```

Escribe directo en la tabla DynamoDB (`nidito-amor` por default; usa `--tabla` si le pusiste otro nombre).

## Tests

```bash
.venv/bin/pip install pytest "moto[dynamodb]"
.venv/bin/python -m pytest -v
```

Corren contra una tabla DynamoDB simulada con `moto` — no tocan AWS real.
