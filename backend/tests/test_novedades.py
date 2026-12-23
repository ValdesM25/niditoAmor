"""Sorpresas, reacciones, fotos, tickets, deseos, avisos y tarea diaria."""

import base64
import json
from datetime import date, datetime, timedelta, timezone

import pytest
from test_handler import entorno_dynamo, evento  # noqa: F401 — fixture

JPEG = base64.b64encode(b"\xff\xd8\xff" + b"foto").decode()
ID_FOTO = "0b0e6f0c-3f0a-4a53-9a39-1f8a6d1c2b3a"


@pytest.fixture
def h(entorno_dynamo, monkeypatch):  # noqa: F811
    """Handler con los envíos capturados en h.enviados, en vez de invocar la Lambda."""
    handler = entorno_dynamo
    handler.enviados = []
    monkeypatch.setattr(handler.avisos, "_invocar", lambda cuerpo, modo: handler.enviados.append(cuerpo))
    return handler


def pedir(h, metodo, ruta, cuerpo=None, usuario="mau", **path):
    respuesta = h.manejar(evento(metodo, ruta, cuerpo, path_params=path, usuario=usuario), None)
    texto = respuesta["body"]
    es_json = respuesta["headers"]["Content-Type"].startswith("application/json")
    return respuesta["statusCode"], json.loads(texto) if es_json and texto else texto


def movimiento(**cambios):
    return {
        "id": "m1", "fecha": "2026-07-05", "tipo": "Egreso", "categoria": "Salidas",
        "quien": "Mau", "monto": 89000, "nota": "Anillo", **cambios,
    }  # fmt: skip


def suscribir(h, usuario, tipos=("actividad", "recibos", "resumen")):
    datos = {"endpoint": f"https://push.test/{usuario}", "keys": {"p256dh": "p", "auth": "a"}, "tipos": list(tipos)}
    assert pedir(h, "POST", "/avisos/suscripcion", datos, usuario)[0] == 204


def en_dias(h, dias):
    return (date.fromisoformat(h._hoy_iso()) + timedelta(days=dias)).isoformat()


# ---- Sorpresas ----


def test_sorpresa_tapada_para_la_otra_persona_en_todos_lados(h):
    pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta=en_dias(h, 5), foto=ID_FOTO))

    _, [de_mau] = pedir(h, "GET", "/movimientos", usuario="Mau")
    assert de_mau["nota"] == "Anillo"

    _, [de_daya] = pedir(h, "GET", "/movimientos", usuario="daya")
    assert de_daya["oculto"] is True
    assert de_daya["monto"] == 89000
    assert de_daya["categoria"] == "Sorpresa"
    assert not {"nota", "foto", "reacciones"} & de_daya.keys()

    _, csv = pedir(h, "GET", "/export.csv", usuario="daya")
    assert "Anillo" not in csv and "Salidas" not in csv


def test_la_otra_persona_no_puede_tocar_una_sorpresa(h):
    pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta=en_dias(h, 5)))
    assert pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta=None), "daya")[0] == 403
    assert pedir(h, "DELETE", "/movimientos/{id}", usuario="daya", id="m1")[0] == 403
    assert pedir(h, "PUT", "/movimientos/{id}/reaccion", {"emoji": "❤️"}, "daya", id="m1")[0] == 403


def test_la_sorpresa_se_abre_el_mero_dia(h):
    pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta=en_dias(h, 0)))
    _, [de_daya] = pedir(h, "GET", "/movimientos", usuario="daya")
    assert de_daya["nota"] == "Anillo"


def test_el_aviso_de_una_sorpresa_no_la_cuenta(h):
    suscribir(h, "daya")
    pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta=en_dias(h, 5)))
    mensaje = json.dumps(h.enviados[0]["mensaje"], ensure_ascii=False)
    assert "sorpresa" in mensaje
    assert not any(pista in mensaje for pista in ("Anillo", "890", "Salidas"))


# ---- Reacciones ----


def test_reacciones_de_cada_quien_sobreviven_a_una_edicion(h):
    pedir(h, "POST", "/movimientos", movimiento())
    pedir(h, "PUT", "/movimientos/{id}/reaccion", {"emoji": "❤️", "texto": "qué rico"}, "daya", id="m1")
    pedir(h, "PUT", "/movimientos/{id}/reaccion", {"emoji": "😂"}, "mau", id="m1")
    pedir(h, "POST", "/movimientos", movimiento(fecha="2026-07-06", reacciones={}))
    _, [mov] = pedir(h, "GET", "/movimientos")
    assert mov["reacciones"] == {"Daya": {"emoji": "❤️", "texto": "qué rico"}, "Mau": {"emoji": "😂", "texto": ""}}

    pedir(h, "PUT", "/movimientos/{id}/reaccion", {}, "mau", id="m1")
    _, [mov] = pedir(h, "GET", "/movimientos")
    assert list(mov["reacciones"]) == ["Daya"]


def test_reaccionar_a_algo_borrado_da_404(h):
    assert pedir(h, "PUT", "/movimientos/{id}/reaccion", {"emoji": "❤️"}, id="nada")[0] == 404


# ---- Congelados, config y deseos ----


def test_borrar_deposito(h):
    datos = {"id": "c1", "fecha": "2026-07-01", "cajita": "Viaje", "quien": "Mau", "monto": -500}
    assert pedir(h, "POST", "/congelados", datos)[1]["monto"] == -500
    assert pedir(h, "DELETE", "/congelados/{id}", id="c1")[0] == 204
    assert pedir(h, "GET", "/congelados")[1] == []
    assert pedir(h, "DELETE", "/congelados/{id}", id="c1")[0] == 404


def test_config_vieja_no_borra_las_categorias_personalizadas(h):
    vieja = {
        "ingresoMau": 1, "ingresoDaya": 2, "reglaPresupuesto": {}, "metasCajitas": {}, "semanasParaMudanza": 0,
    }  # fmt: skip
    categorias = [{"id": "Salidas", "nombre": "Antojos"}]
    pedir(h, "PUT", "/config", {**vieja, "categorias": categorias})
    pedir(h, "PUT", "/config", {**vieja, "ingresoMau": 9})
    _, config = pedir(h, "GET", "/config")
    assert config["categorias"] == categorias and config["ingresoMau"] == 9

    pedir(h, "POST", "/movimientos", movimiento())
    assert "Antojos" in pedir(h, "GET", "/export.csv")[1]


def test_deseos(h):
    codigo, deseo = pedir(h, "POST", "/deseos", {"id": "d1", "nombre": "Playa", "tipo": "viaje"}, "daya")
    assert codigo == 201 and deseo["creadoPor"] == "Daya" and deseo["monto"] == 0
    pedir(h, "POST", "/deseos", {**deseo, "cumplido": "2026-12-01"}, "mau")
    _, [guardado] = pedir(h, "GET", "/deseos")
    assert guardado["cumplido"] == "2026-12-01" and guardado["creadoPor"] == "Daya"
    assert pedir(h, "POST", "/deseos", {"nombre": "x", "tipo": "otro"})[0] == 400
    pedir(h, "DELETE", "/deseos/{id}", id="d1")
    assert pedir(h, "GET", "/deseos")[1] == []


# ---- Fotos y tickets ----


def test_foto_ida_y_vuelta(h):
    assert pedir(h, "GET", "/fotos/{id}", id=ID_FOTO)[0] == 404
    assert pedir(h, "PUT", "/fotos/{id}", {"imagen": JPEG}, id=ID_FOTO)[0] == 204
    assert pedir(h, "GET", "/fotos/{id}", id=ID_FOTO) == (200, {"imagen": JPEG})


@pytest.mark.parametrize(
    ("id_foto", "imagen"), [("../config", JPEG), (ID_FOTO, "no-es-base64"), (ID_FOTO, base64.b64encode(b"<svg>").decode())]
)
def test_foto_invalida_da_400(h, id_foto, imagen):
    assert pedir(h, "PUT", "/fotos/{id}", {"imagen": imagen}, id=id_foto)[0] == 400


def test_solo_se_borran_las_fotos_que_nadie_usa(h):
    otra = ID_FOTO.replace("0b", "1c")
    for id_foto in (ID_FOTO, otra):
        h.fotos.guardar(id_foto, JPEG)
    assert h.fotos.borrar_huerfanas({ID_FOTO}) == 0  # recién subidas: todavía no
    en_un_mes = datetime.now(timezone.utc) + timedelta(days=30)
    assert h.fotos.borrar_huerfanas({ID_FOTO}, ahora=en_un_mes) == 1
    assert h.fotos.obtener(ID_FOTO) == JPEG


def test_leer_ticket(h, monkeypatch):
    def campo(tipo, texto, seguridad=90):
        return {"Type": {"Text": tipo}, "ValueDetection": {"Text": texto, "Confidence": seguridad}}

    class Textract:
        def analyze_expense(self, Document):
            campos = [
                campo("TOTAL", "$99", 40), campo("TOTAL", "$1,234.50"),
                campo("VENDOR_NAME", "OXXO\nROMA"), campo("INVOICE_RECEIPT_DATE", "05/12/26"),
            ]  # fmt: skip
            return {"ExpenseDocuments": [{"SummaryFields": campos}]}

    monkeypatch.setattr(h.fotos, "_textract", Textract())
    assert h.fotos.leer_ticket(JPEG, date(2026, 12, 22)) == {"monto": 123450, "fecha": "2026-12-05", "lugar": "OXXO ROMA"}


@pytest.mark.parametrize(
    ("texto", "centavos"),
    [("$ 85", 8500), ("MXN 1,234.5", 123450), ("1.234,50", 123450), ("12,000", 1200000), ("gratis", None), ("0.00", None)],
)
def test_interpretar_monto(h, texto, centavos):
    assert h.fotos.interpretar_monto(texto) == centavos


@pytest.mark.parametrize(
    ("texto", "esperada"),
    [
        ("2026-12-05 14:03", "2026-12-05"), ("5 DIC 2026", "2026-12-05"), ("05-ENE-26", "2026-01-05"),
        ("31/02/2026", None), ("05/12/2019", None), ("25/12/2026", None), ("", None),
    ],
)  # fmt: skip
def test_interpretar_fecha(h, texto, esperada):
    assert h.fotos.interpretar_fecha(texto, date(2026, 12, 22)) == esperada


# ---- Avisos ----


def test_el_aviso_le_llega_solo_a_la_otra_persona_y_solo_al_crear(h):
    suscribir(h, "mau")
    suscribir(h, "daya")
    pedir(h, "POST", "/movimientos", movimiento())
    pedir(h, "POST", "/movimientos", movimiento(monto=1))
    [envio] = h.enviados
    assert [s["endpoint"] for s in envio["suscripciones"]] == ["https://push.test/daya"]
    assert envio["mensaje"]["titulo"] == "Mau gastó $890"
    assert envio["mensaje"]["cuerpo"] == "Anillo"


def test_sin_aviso_de_lo_capturado_hace_dias(h):
    suscribir(h, "daya")
    hace_dos_dias = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat().replace("+00:00", "Z")
    pedir(h, "POST", "/movimientos", movimiento(creadoEn=hace_dos_dias))
    assert h.enviados == []


def test_respeta_los_tipos_apagados_y_la_cancelacion(h):
    suscribir(h, "daya", tipos=["recibos"])
    pedir(h, "POST", "/movimientos", movimiento())
    suscribir(h, "daya")
    pedir(h, "DELETE", "/avisos/suscripcion", {"endpoint": "https://push.test/daya"}, "daya")
    pedir(h, "POST", "/movimientos", movimiento(id="m2"))
    assert h.enviados == []


def test_si_falla_el_aviso_el_gasto_se_guarda_igual(h, monkeypatch):
    suscribir(h, "daya")

    def falla(*_):
        raise RuntimeError("sin permisos")

    monkeypatch.setattr(h.avisos, "_invocar", falla)
    assert pedir(h, "POST", "/movimientos", movimiento())[0] == 201


def test_solo_acepta_suscripciones_https(h):
    datos = {"endpoint": "http://169.254.169.254/", "keys": {"p256dh": "p", "auth": "a"}}
    assert pedir(h, "POST", "/avisos/suscripcion", datos)[0] == 400


# ---- Tarea diaria ----


def test_tarea_diaria(h, monkeypatch):
    monkeypatch.setattr(h, "_hoy_iso", lambda: "2026-07-01")
    suscribir(h, "mau")
    suscribir(h, "daya")
    for id_servicio, nombre, dia in (("s1", "Renta", 1), ("s2", "Luz", 2), ("s3", "Internet", 2), ("s4", "Gas", 20)):
        datos = {"id": id_servicio, "nombre": nombre, "categoria": "Servicios", "montoEstimado": 60000, "diaDePago": dia}
        pedir(h, "POST", "/servicios", datos)
    pedir(h, "POST", "/movimientos", movimiento(id="pago", fecha="2026-06-28", nota="Pago: Luz"))
    pedir(h, "POST", "/movimientos", movimiento(sorpresaHasta="2026-07-01"))
    h.enviados.clear()

    h.manejar({"tarea": "diaria"}, None)

    titulos = {e["mensaje"]["titulo"]: len(e["suscripciones"]) for e in h.enviados}
    assert titulos == {
        "Renta vence hoy": 2,
        "Internet vence mañana": 2,
        "Ya puedes ver tu sorpresa": 1,
        "Ya está su resumen de junio": 2,
    }
