import json
import os
import sys
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

TABLA_NOMBRE = "nidito-amor-test"


@pytest.fixture
def entorno_dynamo(monkeypatch):
    monkeypatch.setenv("TABLA_NOMBRE", TABLA_NOMBRE)
    # En Lambda, AWS_REGION lo pone el runtime solo. Localmente lo toma del
    # ~/.aws/config de quien lo corra — pero en CI no hay ninguno de los dos,
    # así que hay que fijarlo a mano para que los tests no dependan de eso.
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    with mock_aws():
        dynamodb = boto3.resource("dynamodb", region_name="us-east-1")
        dynamodb.create_table(
            TableName=TABLA_NOMBRE,
            KeySchema=[
                {"AttributeName": "pk", "KeyType": "HASH"},
                {"AttributeName": "sk", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "pk", "AttributeType": "S"},
                {"AttributeName": "sk", "AttributeType": "S"},
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        # almacenamiento.py crea el recurso boto3 en tiempo de import, así que
        # hay que (re)importar los módulos DESPUÉS de activar el mock de AWS.
        for nombre in ("almacenamiento", "handler", "calculos"):
            sys.modules.pop(nombre, None)
        import handler as handler_modulo

        yield handler_modulo


def evento(metodo, ruta, cuerpo=None, path_params=None, query_params=None, usuario="mau"):
    return {
        "routeKey": f"{metodo} {ruta}",
        "body": json.dumps(cuerpo) if cuerpo is not None else None,
        "pathParameters": path_params or {},
        "queryStringParameters": query_params or {},
        "requestContext": {"authorizer": {"jwt": {"claims": {"username": usuario}}}},
    }


def test_crear_y_listar_movimiento(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(
        evento(
            "POST",
            "/movimientos",
            {"fecha": "2026-07-05", "tipo": "Egreso", "categoria": "Comida", "quien": "Mau", "monto": 5000},
        ),
        None,
    )
    assert respuesta["statusCode"] == 201
    creado = json.loads(respuesta["body"])
    assert creado["creadoPor"] == "mau"
    assert creado["monto"] == 5000

    respuesta = handler.manejar(evento("GET", "/movimientos"), None)
    assert respuesta["statusCode"] == 200
    movimientos = json.loads(respuesta["body"])
    assert len(movimientos) == 1
    assert movimientos[0]["categoria"] == "Comida"


def test_crear_movimiento_sin_campos_requeridos_da_400(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(evento("POST", "/movimientos", {"fecha": "2026-07-05"}), None)
    assert respuesta["statusCode"] == 400


def test_eliminar_movimiento(entorno_dynamo):
    handler = entorno_dynamo
    creado = json.loads(
        handler.manejar(
            evento(
                "POST",
                "/movimientos",
                {"fecha": "2026-07-05", "tipo": "Egreso", "categoria": "Comida", "quien": "Mau", "monto": 5000},
            ),
            None,
        )["body"]
    )

    respuesta = handler.manejar(evento("DELETE", "/movimientos/{id}", path_params={"id": creado["id"]}), None)
    assert respuesta["statusCode"] == 204

    movimientos = json.loads(handler.manejar(evento("GET", "/movimientos"), None)["body"])
    assert movimientos == []

    respuesta = handler.manejar(evento("DELETE", "/movimientos/{id}", path_params={"id": "no-existe"}), None)
    assert respuesta["statusCode"] == 404


def test_config_por_defecto_y_guardado(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(evento("GET", "/config"), None)
    config = json.loads(respuesta["body"])
    assert config["ingresoMau"] == 0

    nueva_config = {
        "ingresoMau": 12000,
        "ingresoDaya": 7000,
        "reglaPresupuesto": {"Comida": 20},
        "metasCajitas": {"Colchón mudanza": 20000},
        "semanasParaMudanza": 10,
    }
    respuesta = handler.manejar(evento("PUT", "/config", nueva_config), None)
    assert respuesta["statusCode"] == 200

    respuesta = handler.manejar(evento("GET", "/config"), None)
    config = json.loads(respuesta["body"])
    assert config["ingresoMau"] == 12000


def test_congelados(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(
        evento("POST", "/congelados", {"fecha": "2026-07-05", "cajita": "Colchón mudanza", "quien": "Mau", "monto": 3000}),
        None,
    )
    assert respuesta["statusCode"] == 201

    respuesta = handler.manejar(evento("GET", "/congelados"), None)
    congelados = json.loads(respuesta["body"])
    assert len(congelados) == 1
    assert congelados[0]["cajita"] == "Colchón mudanza"


def test_resumen_calcula_kpis(entorno_dynamo):
    handler = entorno_dynamo
    handler.manejar(
        evento(
            "PUT",
            "/config",
            {
                "ingresoMau": 12000,
                "ingresoDaya": 7000,
                "reglaPresupuesto": {"Comida": 20},
                "metasCajitas": {"Colchón mudanza": 20000},
                "semanasParaMudanza": 10,
            },
        ),
        None,
    )
    handler.manejar(
        evento(
            "POST",
            "/movimientos",
            {"fecha": "2026-07-05", "tipo": "Egreso", "categoria": "Comida", "quien": "Mau", "monto": 3000},
        ),
        None,
    )
    handler.manejar(
        evento("POST", "/congelados", {"fecha": "2026-07-05", "cajita": "Colchón mudanza", "quien": "Mau", "monto": 5000}),
        None,
    )

    respuesta = handler.manejar(evento("GET", "/resumen", query_params={"mes": "2026-07"}), None)
    assert respuesta["statusCode"] == 200
    resumen = json.loads(respuesta["body"])
    assert resumen["kpis"]["burnRate"] == 3000
    assert resumen["kpis"]["avanceColchon"] == 0.25
    assert resumen["kpis"]["balance"] == -3000
    assert resumen["kpis"]["cumplimientoPresupuesto"] == 3000 / 19000
    assert resumen["realVsPlan"][0]["categoria"] == "Comida"
    assert resumen["realVsPlan"][0]["porcentaje"] == 20


def test_export_csv(entorno_dynamo):
    handler = entorno_dynamo
    handler.manejar(
        evento(
            "POST",
            "/movimientos",
            {"fecha": "2026-07-05", "tipo": "Egreso", "categoria": "Comida", "quien": "Mau", "monto": 5000, "nota": "Súper"},
        ),
        None,
    )
    respuesta = handler.manejar(evento("GET", "/export.csv"), None)
    assert respuesta["statusCode"] == 200
    assert "text/csv" in respuesta["headers"]["Content-Type"]
    assert "Fecha,Mes,Tipo,Categoría,Quién,Monto,Nota" in respuesta["body"]
    assert "50.00" in respuesta["body"]


def test_ruta_no_encontrada(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(evento("GET", "/no-existe"), None)
    assert respuesta["statusCode"] == 404
