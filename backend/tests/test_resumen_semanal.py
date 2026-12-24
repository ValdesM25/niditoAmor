"""Resumen semanal para Remo: agregación, token y validación de fechas."""

import importlib
import json
import sys

import pytest
from test_handler import entorno_dynamo  # noqa: F401 — fixture

TOKEN = "token-de-prueba"
CONFIG = {
    "ingresoMau": 12000,
    "ingresoDaya": 8000,
    "categorias": [{"id": "Comida", "nombre": "Súper"}],
}


@pytest.fixture
def lambda_resumen(entorno_dynamo, monkeypatch):  # noqa: F811
    monkeypatch.setenv("TOKEN_RESUMEN_SEMANAL", TOKEN)
    # Igual que en test_handler: se importa ya con el mock de AWS activo.
    sys.modules.pop("resumen_semanal", None)
    modulo = importlib.import_module("resumen_semanal")
    monkeypatch.setattr(modulo, "_hoy_iso", lambda: "2026-12-28")
    modulo.almacenamiento.guardar_config(CONFIG)
    return modulo


def guardar(modulo, *movimientos):
    for numero, cambios in enumerate(movimientos):
        modulo.almacenamiento.guardar_movimiento(
            {
                "id": f"m{numero}", "fecha": "2026-12-23", "tipo": "Egreso", "categoria": "Comida",
                "quien": "Mau", "monto": 1000, "nota": "nota privada", "creadoPor": "mau",
                "creadoEn": "2026-12-23T12:00:00+00:00", "sorpresaHasta": None, **cambios,
            }  # fmt: skip
        )


def pedir(modulo, desde="2026-12-21", hasta="2026-12-27", autorizacion=f"Bearer {TOKEN}"):
    parametros = {clave: valor for clave, valor in (("desde", desde), ("hasta", hasta)) if valor is not None}
    evento = {
        "routeKey": "GET /resumen-semanal",
        "headers": {"authorization": autorizacion} if autorizacion is not None else {},
    }
    if parametros:  # API Gateway omite la llave si no hay parámetros
        evento["queryStringParameters"] = parametros
    respuesta = modulo.manejar(evento, None)
    return respuesta["statusCode"], json.loads(respuesta["body"])


# ---- Agregación ----


def test_semana_con_gastos(lambda_resumen):
    guardar(
        lambda_resumen,
        {"monto": 45000},
        {"monto": 53000, "quien": "Daya", "fecha": "2026-12-21"},
        {"monto": 100001, "quien": "Ambos", "categoria": "Renta", "fecha": "2026-12-27"},
        {"monto": 900000, "tipo": "Ingreso", "categoria": "Sueldo"},
        {"monto": 777, "fecha": "2026-12-28"},
    )
    codigo, resumen = pedir(lambda_resumen)
    assert codigo == 200
    assert resumen == {
        "desde": "2026-12-21",
        "hasta": "2026-12-27",
        "moneda": "MXN",
        "total_centavos": 198001,
        "total_semana_anterior_centavos": 0,
        "por_categoria": [
            {"categoria": "Renta", "total_centavos": 100001, "movimientos": 1},
            {"categoria": "Súper", "total_centavos": 98000, "movimientos": 2},
        ],
        "gasto_mas_grande": {"categoria": "Renta", "total_centavos": 100001, "fecha": "2026-12-27"},
        # "Ambos" va 60/40 por ingreso, y el centavo que sobra no se pierde.
        "por_persona": [
            {"persona": "Mau", "total_centavos": 45000 + 60001},
            {"persona": "Daya", "total_centavos": 53000 + 40000},
        ],
    }


def test_semana_vacia(lambda_resumen):
    codigo, resumen = pedir(lambda_resumen)
    assert codigo == 200
    assert resumen["total_centavos"] == resumen["total_semana_anterior_centavos"] == 0
    assert resumen["por_categoria"] == resumen["por_persona"] == []
    assert resumen["gasto_mas_grande"] is None


def test_semana_anterior_es_del_mismo_largo(lambda_resumen):
    guardar(
        lambda_resumen,
        {"monto": 1, "fecha": "2026-12-13"},  # un día antes: no cuenta
        {"monto": 20, "fecha": "2026-12-14"},
        {"monto": 300, "fecha": "2026-12-20"},
        {"monto": 4000, "fecha": "2026-12-21"},
    )
    _, resumen = pedir(lambda_resumen)
    assert resumen["total_semana_anterior_centavos"] == 320
    assert resumen["total_centavos"] == 4000

    _, un_dia = pedir(lambda_resumen, "2026-12-21", "2026-12-21")
    assert un_dia["total_semana_anterior_centavos"] == 300


def test_gasto_mas_grande_es_un_movimiento_no_una_categoria(lambda_resumen):
    guardar(lambda_resumen, {"monto": 600}, {"monto": 600}, {"monto": 1000, "categoria": "Salidas"})
    _, resumen = pedir(lambda_resumen)
    assert resumen["por_categoria"][0]["categoria"] == "Súper"
    assert resumen["gasto_mas_grande"]["categoria"] == "Salidas"


def test_sorpresa_sin_abrir_va_tapada(lambda_resumen):
    guardar(lambda_resumen, {"categoria": "Salidas", "sorpresaHasta": "2026-12-31"})
    _, resumen = pedir(lambda_resumen)
    assert resumen["total_centavos"] == 1000
    assert resumen["por_categoria"][0]["categoria"] == "Sorpresa"
    assert resumen["gasto_mas_grande"]["categoria"] == "Sorpresa"


def test_sorpresa_se_abre_el_mero_dia(lambda_resumen):
    guardar(lambda_resumen, {"categoria": "Salidas", "sorpresaHasta": "2026-12-28"})
    assert pedir(lambda_resumen)[1]["por_categoria"][0]["categoria"] == "Salidas"


def test_sin_ingresos_configurados_ambos_queda_aparte(lambda_resumen):
    lambda_resumen.almacenamiento.guardar_config({"ingresoMau": 0, "ingresoDaya": 0})
    guardar(lambda_resumen, {"quien": "Ambos"})
    assert {"persona": "Ambos", "total_centavos": 1000} in pedir(lambda_resumen)[1]["por_persona"]


# ---- Token ----


@pytest.mark.parametrize("autorizacion", [None, "", "Bearer", "Bearer ", "Bearer otro", "Bearer ñandú", TOKEN, f"Basic {TOKEN}"])
def test_sin_token_correcto_da_401(lambda_resumen, autorizacion):
    # Con fechas inválidas: el 401 va primero y no revela nada más.
    assert pedir(lambda_resumen, desde="x", autorizacion=autorizacion) == (401, {"error": "No autorizado"})


def test_token_correcto(lambda_resumen):
    assert pedir(lambda_resumen)[0] == 200


@pytest.mark.parametrize("autorizacion", [None, "Bearer", "Bearer "])
def test_sin_token_configurado_no_entra_nadie(lambda_resumen, monkeypatch, autorizacion):
    monkeypatch.setenv("TOKEN_RESUMEN_SEMANAL", "")
    assert pedir(lambda_resumen, autorizacion=autorizacion)[0] == 401


def test_un_error_no_filtra_nada(lambda_resumen, monkeypatch, capsys):
    def fallar(*_):
        raise RuntimeError("detalle interno")

    monkeypatch.setattr(lambda_resumen.almacenamiento, "listar_movimientos", fallar)
    assert pedir(lambda_resumen) == (500, {"error": "Error interno"})
    registrado = capsys.readouterr().out
    assert "RuntimeError" in registrado
    assert TOKEN not in registrado and "detalle interno" not in registrado


# ---- Fechas ----


@pytest.mark.parametrize(
    ("desde", "hasta"),
    [
        (None, None),
        (None, "2026-12-27"),
        ("2026-12-21", None),
        ("21/12/2026", "2026-12-27"),
        ("20261221", "2026-12-27"),
        ("2026-02-30", "2026-03-01"),
        ("2026-12-27", "2026-12-21"),
        ("2026-12-01", "2027-01-01"),  # 32 días
        ("0001-01-01", "0001-01-02"),  # no hay rango anterior posible
    ],
)
def test_fechas_invalidas_dan_400(lambda_resumen, desde, hasta):
    codigo, cuerpo = pedir(lambda_resumen, desde, hasta)
    assert codigo == 400
    assert cuerpo["error"]


def test_rango_de_31_dias_es_valido(lambda_resumen):
    assert pedir(lambda_resumen, "2026-12-01", "2026-12-31")[0] == 200
