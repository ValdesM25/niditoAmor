#!/usr/bin/env python3
"""Importa el histórico de plan_mudanza_mau_daya.xlsx a DynamoDB.

Se corre UNA sola vez, para cargar lo que ya traían en el Excel antes de
migrar a la app. De ahí en adelante todo vive en la app.

Uso:
    python3 importar_csv.py --movimientos registro.csv [--congelados ahorro.csv] [--tabla nidito-amor]

`registro.csv` debe tener las columnas de la hoja "Registro" del Excel:
    Fecha, Tipo, Categoría, Quién, Monto, Nota
(el monto va en pesos, ej. "150.50" — igual que exporta la propia app en
GET /export.csv; la columna "Mes" se ignora si viene, es derivada).

`ahorro.csv` (opcional), con las columnas de la bitácora de congelados:
    Fecha, Cajita, Quién, Monto, Nota
"""

import argparse
import csv
import sys
import uuid
from datetime import datetime, timezone

import boto3

PK_PAREJA = "PAREJA#nidito"


def centavos(texto_monto: str) -> int:
    return round(float(texto_monto.replace(",", "")) * 100)


def importar_movimientos(tabla, ruta_csv: str) -> int:
    contador = 0
    with open(ruta_csv, newline="", encoding="utf-8") as archivo:
        for fila in csv.DictReader(archivo):
            item = {
                "pk": PK_PAREJA,
                "sk": f"MOV#{fila['Fecha']}#{uuid.uuid4()}",
                "entidad": "movimiento",
                "id": str(uuid.uuid4()),
                "fecha": fila["Fecha"],
                "tipo": fila["Tipo"],
                "categoria": fila["Categoría"],
                "quien": fila["Quién"],
                "monto": centavos(fila["Monto"]),
                "nota": fila.get("Nota") or None,
                "creadoPor": "importado-excel",
                "creadoEn": datetime.now(timezone.utc).isoformat(),
            }
            tabla.put_item(Item=item)
            contador += 1
    return contador


def importar_congelados(tabla, ruta_csv: str) -> int:
    contador = 0
    with open(ruta_csv, newline="", encoding="utf-8") as archivo:
        for fila in csv.DictReader(archivo):
            item = {
                "pk": PK_PAREJA,
                "sk": f"CONG#{fila['Fecha']}#{uuid.uuid4()}",
                "entidad": "congelado",
                "id": str(uuid.uuid4()),
                "fecha": fila["Fecha"],
                "cajita": fila["Cajita"],
                "quien": fila["Quién"],
                "monto": centavos(fila["Monto"]),
                "nota": fila.get("Nota") or None,
            }
            tabla.put_item(Item=item)
            contador += 1
    return contador


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--movimientos", required=True, help="CSV de la hoja Registro")
    parser.add_argument("--congelados", help="CSV de la bitácora de congelados (opcional)")
    parser.add_argument("--tabla", default="nidito-amor", help="Nombre de la tabla DynamoDB (default: nidito-amor)")
    args = parser.parse_args()

    tabla = boto3.resource("dynamodb").Table(args.tabla)

    n_movimientos = importar_movimientos(tabla, args.movimientos)
    print(f"Importados {n_movimientos} movimientos.")

    if args.congelados:
        n_congelados = importar_congelados(tabla, args.congelados)
        print(f"Importados {n_congelados} congelados.")


if __name__ == "__main__":
    main()
