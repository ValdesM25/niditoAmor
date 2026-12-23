import json
import os
import sys
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

TABLA_NOMBRE = "nidito-amor-test"
BUCKET_FOTOS = "nidito-amor-fotos-test"


@pytest.fixture
def entorno_dynamo(monkeypatch):
    monkeypatch.setenv("TABLA_NOMBRE", TABLA_NOMBRE)
    monkeypatch.setenv("BUCKET_FOTOS", BUCKET_FOTOS)
    monkeypatch.setenv("FUNCION_AVISOS", "avisos-test")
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
        boto3.client("s3").create_bucket(Bucket=BUCKET_FOTOS)
        for nombre in ("almacenamiento", "avisos", "fotos", "recibos", "handler", "calculos"):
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


def test_crear_movimiento_respeta_id_del_cliente(entorno_dynamo):
    # Si el backend generara un id nuevo en vez de respetar el que ya trae
    # el cliente (creado offline), la siguiente bajada duplicaría el
    # movimiento en vez de reconocerlo como el mismo.
    handler = entorno_dynamo
    id_cliente = "id-generado-offline"
    respuesta = handler.manejar(
        evento(
            "POST",
            "/movimientos",
            {
                "id": id_cliente,
                "fecha": "2026-07-05",
                "tipo": "Egreso",
                "categoria": "Comida",
                "quien": "Mau",
                "monto": 5000,
            },
        ),
        None,
    )
    creado = json.loads(respuesta["body"])
    assert creado["id"] == id_cliente


def test_crear_congelado_respeta_id_del_cliente(entorno_dynamo):
    handler = entorno_dynamo
    id_cliente = "id-congelado-offline"
    respuesta = handler.manejar(
        evento(
            "POST",
            "/congelados",
            {"id": id_cliente, "fecha": "2026-07-05", "cajita": "Colchón mudanza", "quien": "Mau", "monto": 3000},
        ),
        None,
    )
    creado = json.loads(respuesta["body"])
    assert creado["id"] == id_cliente


def test_servicios(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(
        evento(
            "POST",
            "/servicios",
            {"nombre": "Internet", "categoria": "Servicios", "montoEstimado": 60000, "diaDePago": 5},
        ),
        None,
    )
    assert respuesta["statusCode"] == 201
    creado = json.loads(respuesta["body"])

    servicios = json.loads(handler.manejar(evento("GET", "/servicios"), None)["body"])
    assert len(servicios) == 1
    assert servicios[0]["nombre"] == "Internet"

    respuesta = handler.manejar(evento("DELETE", "/servicios/{id}", path_params={"id": creado["id"]}), None)
    assert respuesta["statusCode"] == 204
    assert json.loads(handler.manejar(evento("GET", "/servicios"), None)["body"]) == []


def test_articulos_upsert(entorno_dynamo):
    handler = entorno_dynamo
    respuesta = handler.manejar(evento("POST", "/articulos", {"nombre": "Leche", "precioEstimado": 2500}), None)
    creado = json.loads(respuesta["body"])

    # Upsert: mismo id, precio actualizado (así se refresca tras cada compra real)
    handler.manejar(
        evento("POST", "/articulos", {"id": creado["id"], "nombre": "Leche", "precioEstimado": 2700}), None
    )
    articulos = json.loads(handler.manejar(evento("GET", "/articulos"), None)["body"])
    assert len(articulos) == 1
    assert articulos[0]["precioEstimado"] == 2700

    handler.manejar(evento("DELETE", "/articulos/{id}", path_params={"id": creado["id"]}), None)
    assert json.loads(handler.manejar(evento("GET", "/articulos"), None)["body"]) == []


def test_sesion_de_compra_en_vivo(entorno_dynamo):
    handler = entorno_dynamo

    # Sesión vacía al inicio
    sesion = json.loads(handler.manejar(evento("GET", "/sesion-compra"), None)["body"])
    assert sesion == {"items": {}}

    # Mau marca "Leche" comprada
    handler.manejar(
        evento(
            "PUT",
            "/sesion-compra/items/{articuloId}",
            {"comprado": True, "precio": 2500, "nombre": "Leche"},
            path_params={"articuloId": "art-leche"},
            usuario="Mau",
        ),
        None,
    )
    # Daya marca "Huevo" comprado, en paralelo — no debe pisar lo de Mau
    handler.manejar(
        evento(
            "PUT",
            "/sesion-compra/items/{articuloId}",
            {"comprado": True, "precio": 4000, "nombre": "Huevo"},
            path_params={"articuloId": "art-huevo"},
            usuario="Daya",
        ),
        None,
    )

    sesion = json.loads(handler.manejar(evento("GET", "/sesion-compra"), None)["body"])
    assert sesion["items"]["art-leche"]["precio"] == 2500
    assert sesion["items"]["art-leche"]["quien"] == "Mau"
    assert sesion["items"]["art-huevo"]["precio"] == 4000
    assert sesion["items"]["art-huevo"]["quien"] == "Daya"

    # Terminar compra: crea el movimiento agregado + registros + limpia sesión
    respuesta = handler.manejar(evento("POST", "/sesion-compra/terminar"), None)
    resultado = json.loads(respuesta["body"])
    assert resultado["total"] == 6500
    assert resultado["comprados"] == 2

    movimientos = json.loads(handler.manejar(evento("GET", "/movimientos"), None)["body"])
    assert len(movimientos) == 1
    assert movimientos[0]["monto"] == 6500
    assert movimientos[0]["categoria"] == "Comida"

    compras = json.loads(handler.manejar(evento("GET", "/compras"), None)["body"])
    assert len(compras) == 2

    articulos = json.loads(handler.manejar(evento("GET", "/articulos"), None)["body"])
    precios = {a["id"]: a["precioEstimado"] for a in articulos}
    assert precios["art-leche"] == 2500
    assert precios["art-huevo"] == 4000

    sesion_final = json.loads(handler.manejar(evento("GET", "/sesion-compra"), None)["body"])
    assert sesion_final == {"items": {}}


def _comprar_leche(handler):
    handler.manejar(
        evento(
            "PUT",
            "/sesion-compra/items/{articuloId}",
            {"comprado": True, "precio": 2500, "nombre": "Leche"},
            path_params={"articuloId": "art-leche"},
        ),
        None,
    )


def test_terminar_compra_usa_la_fecha_del_celular(entorno_dynamo):
    handler = entorno_dynamo
    _comprar_leche(handler)
    handler.manejar(evento("POST", "/sesion-compra/terminar", {"fecha": "2026-07-31"}), None)
    movimientos = json.loads(handler.manejar(evento("GET", "/movimientos"), None)["body"])
    assert movimientos[0]["fecha"] == "2026-07-31"


def test_terminar_compra_con_fecha_invalida_no_cierra_la_sesion(entorno_dynamo):
    handler = entorno_dynamo
    _comprar_leche(handler)
    respuesta = handler.manejar(evento("POST", "/sesion-compra/terminar", {"fecha": "ayer"}), None)
    assert respuesta["statusCode"] == 400
    sesion = json.loads(handler.manejar(evento("GET", "/sesion-compra"), None)["body"])
    assert "art-leche" in sesion["items"]


def test_hoy_es_la_fecha_de_mexico_no_la_utc(entorno_dynamo, monkeypatch):
    handler = entorno_dynamo
    from datetime import datetime, timezone

    class RelojFijo(datetime):
        @classmethod
        def now(cls, tz=None):
            # 31 de julio, 8 pm en México
            return datetime(2026, 8, 1, 2, 0, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(handler, "datetime", RelojFijo)
    assert handler._hoy_iso() == "2026-07-31"
    assert handler._mes_actual_iso() == "2026-07"


def test_editar_movimiento_con_otra_fecha_no_lo_duplica(entorno_dynamo):
    handler = entorno_dynamo
    base = {"id": "m1", "fecha": "2026-07-31", "tipo": "Egreso", "categoria": "Comida", "quien": "Mau", "monto": 5000}
    original = json.loads(handler.manejar(evento("POST", "/movimientos", base), None)["body"])
    handler.manejar(evento("POST", "/movimientos", {**base, "fecha": "2026-08-01", "monto": 7000}, usuario="Daya"), None)

    movimientos = json.loads(handler.manejar(evento("GET", "/movimientos"), None)["body"])
    assert len(movimientos) == 1
    assert movimientos[0]["fecha"] == "2026-08-01"
    assert movimientos[0]["monto"] == 7000
    assert movimientos[0]["creadoPor"] == "mau"
    assert movimientos[0]["creadoEn"] == original["creadoEn"]
