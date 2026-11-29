"""Pruebas del conversor de los resultados provisionales del 29N (datos inventados)."""
import copy
import importlib.util
import pathlib
import unittest

RUTA = pathlib.Path(__file__).resolve().parents[1] / "resultados29n/receptor.py"
spec = importlib.util.spec_from_file_location("receptor29n", RUTA)
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


def n(v):
    return {"pro": v, "def": v}


def escrutinio():
    return {
        "cargos": 2, "fecha": n("2026-11-29T20:15:39.010+00:00"), "censoNocheEscrutado": n(150), "votosTotales": n(110),
        "votosNulos": n(5), "votosBlancos": n(5), "votosPartidos": n(100), "porcCensoNocheEscrutado": n(50.0),
        "partidos": [{"codigo": "1", "votos": n(70), "cargos": n(2)}, {"codigo": "2", "votos": n(30), "cargos": n(0)}],
    }


def circ(codigo, e):
    return {"codigo": codigo, "nombre": codigo, "censoNoche": 200, "convocatoria": "11-26", "id": {"eleccion": 2}, "escrutinio": e}


HOME = {"convocatoria": "11-26", "id": {"eleccion": 2}, "escrutinio": escrutinio(), "mapa": [circ("02", None), circ("01", escrutinio())]}
PARTIDOS = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {"1": {"siglas": "A"}, "2": {"siglas": "B "}}}}}]}
ESCANOS = {"01": 2, "02": 3}


class Convertir(unittest.TestCase):
    def convertir(self, cambio=lambda h: None):
        h = copy.deepcopy(HOME)
        cambio(h)
        return r.convertir(h, PARTIDOS, "2026-11-29T20:19:21.000Z", ESCANOS)

    def test_convierte(self):
        d = self.convertir()
        self.assertEqual(d["actualizadoEn"], "2026-11-29T20:15:39.010+00:00")
        a, b = d["circunscripciones"]
        self.assertEqual((a["codigo"], a["censoMesas"], a["censoEscrutado"], a["votantes"]), ("01", 200, 150, 110))
        self.assertEqual(a["candidaturas"][1], {"siglas": "B", "votos": 30, "escanos": 0})
        self.assertEqual((b["votantes"], b["censoMesas"], b["candidaturas"]), (0, 200, []))

    def test_rechaza(self):
        def en(clave, valor):
            return lambda h: h["mapa"][1]["escrutinio"].__setitem__(clave, valor)
        casos = {
            "otra convocatoria": lambda h: h.__setitem__("convocatoria", "07-23"),
            "Senado": lambda h: h["id"].__setitem__("eleccion", 3),
            "falta una circunscripción": lambda h: h["mapa"].pop(),
            "otros escaños": en("cargos", 4),
            "no suman": en("votosPartidos", n(101)),
            "negativo": en("votosNulos", n(-1)),
            "más votantes que censo escrutado": en("censoNocheEscrutado", n(109)),
            "más escrutado que censo": en("censoNocheEscrutado", n(201)),
            "candidatura desconocida": lambda h: h["mapa"][1]["escrutinio"]["partidos"][0].__setitem__("codigo", "9"),
            "formato": en("fecha", None),
        }
        for nombre, cambio in casos.items():
            with self.subTest(nombre), self.assertRaises(r.Rechazo):
                self.convertir(cambio)


if __name__ == "__main__":
    unittest.main()
