import sys
from pathlib import Path

import boto3
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).parent))

from importar_csv import centavos, importar_congelados, importar_movimientos  # noqa: E402

TABLA_NOMBRE = "nidito-amor-test"


def _crear_tabla():
    dynamodb = boto3.resource("dynamodb", region_name="us-east-1")
    dynamodb.create_table(
        TableName=TABLA_NOMBRE,
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
        AttributeDefinitions=[
            {"AttributeName": "pk", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    return dynamodb.Table(TABLA_NOMBRE)


def test_centavos_convierte_pesos_con_decimales():
    assert centavos("150.50") == 15050
    assert centavos("1,200.00") == 120000


@mock_aws
def test_importar_movimientos(tmp_path):
    tabla = _crear_tabla()
    csv_path = tmp_path / "registro.csv"
    csv_path.write_text(
        "Fecha,Mes,Tipo,Categoría,Quién,Monto,Nota\n"
        "2026-07-05,2026-07,Egreso,Comida,Mau,150.50,Súper\n"
        "2026-07-01,2026-07,Ingreso,Sueldo,Daya,7000.00,\n",
        encoding="utf-8",
    )

    total = importar_movimientos(tabla, str(csv_path))
    assert total == 2

    items = tabla.scan()["Items"]
    assert len(items) == 2
    comida = next(i for i in items if i["categoria"] == "Comida")
    assert comida["monto"] == 15050
    assert comida["quien"] == "Mau"
    assert comida["sk"].startswith("MOV#2026-07-05#")


@mock_aws
def test_importar_congelados(tmp_path):
    tabla = _crear_tabla()
    csv_path = tmp_path / "ahorro.csv"
    csv_path.write_text(
        "Fecha,Cajita,Quién,Monto,Nota\n2026-07-02,Colchón mudanza,Mau,3000.00,\n",
        encoding="utf-8",
    )

    total = importar_congelados(tabla, str(csv_path))
    assert total == 1

    items = tabla.scan()["Items"]
    assert items[0]["cajita"] == "Colchón mudanza"
    assert items[0]["monto"] == 300000
