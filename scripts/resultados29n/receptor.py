#!/usr/bin/env python3
"""Receptor local de los resultados provisionales de https://resultados.29neleccionesgenerales.es (Ministerio del Interior).

  python3 -I scripts/resultados29n/receptor.py [--salida .datos-vivo] [--puerto 8767]

La extensión (firefox.py) le envía una respuesta de `getHome/2` (Congreso, las 52 circunscripciones) cada 2 minutos, con
los nombres de las candidaturas. Se valida entera: si algo no cuadra se rechaza y el último escrutinio bueno no se toca.
Escribe `escrutinio.json` con el mismo formato que scripts/infoelectoral (lo publica publicar.py).
Solo escucha en 127.0.0.1 y solo acepta el origen del sitio. «Origen de los datos: Ministerio del Interior».
"""
import argparse
import datetime
import json
import os
import pathlib
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RAIZ = pathlib.Path(__file__).resolve().parents[2]
ORIGEN = "https://resultados.29neleccionesgenerales.es"
CONVOCATORIA = "11-26"
MAX_BYTES = 8_000_000


class Rechazo(Exception):
    pass


def siglas_por_codigo(partidos):
    for e in partidos["elecciones"]:
        if e["eleccion"] == 2 and CONVOCATORIA in e["convocatoria"]:
            return {c: p["siglas"].strip() for c, p in e["convocatoria"][CONVOCATORIA]["partidos"].items()}
    raise Rechazo("no hay candidaturas del Congreso de 2026")


def entero(x, que):
    n = x["pro"]
    if isinstance(n, bool) or not isinstance(n, int) or n < 0:
        raise Rechazo(f"{que}: {n!r} no es un entero válido")
    return n


def convertir(home, partidos, capturado, escanos):
    """`escanos`: los que elige cada circunscripción (data/config), para comprobar que es la misma elección."""
    try:
        if home["convocatoria"] != CONVOCATORIA or home["id"]["eleccion"] != 2:
            raise Rechazo("no es el Congreso de 2026")
        nombres = siglas_por_codigo(partidos)
        if sorted(m["codigo"] for m in home["mapa"]) != sorted(escanos):
            raise Rechazo("no están las 52 circunscripciones")
        circunscripciones = []
        for m in sorted(home["mapa"], key=lambda x: x["codigo"]):
            cod, e = m["codigo"], m["escrutinio"]
            if m["convocatoria"] != CONVOCATORIA or m["id"]["eleccion"] != 2:
                raise Rechazo(f"{cod}: otra elección")
            base = {"codigo": cod, "nombre": m["nombre"], "censo": m["censoNoche"], "censoMesas": m["censoNoche"], "votantesCierre": None}
            if not e:
                circunscripciones.append({**base, "censoEscrutado": 0, "votantes": 0, "nulos": 0, "blancos": 0, "candidaturas": []})
                continue
            if e["cargos"] != escanos[cod]:
                raise Rechazo(f"{cod}: {e['cargos']} escaños en vez de {escanos[cod]}")
            v = {k: entero(e[k], f"{cod} {k}") for k in ("censoNocheEscrutado", "votosTotales", "votosNulos", "votosBlancos", "votosPartidos")}
            lista = {}
            for p in e["partidos"] or []:
                if p["codigo"] not in nombres:
                    raise Rechazo(f"{cod}: candidatura desconocida {p['codigo']}")
                d = lista.setdefault(nombres[p["codigo"]], [0, 0])
                d[0] += entero(p["votos"], cod)
                d[1] += entero(p["cargos"], cod)
            if sum(x[0] for x in lista.values()) != v["votosPartidos"]:
                raise Rechazo(f"{cod}: los votos de las candidaturas no suman el total")
            if v["votosPartidos"] + v["votosBlancos"] + v["votosNulos"] != v["votosTotales"]:
                raise Rechazo(f"{cod}: los votos no suman los votantes")
            if not v["votosTotales"] <= v["censoNocheEscrutado"] <= m["censoNoche"]:
                raise Rechazo(f"{cod}: censo escrutado incoherente")
            circunscripciones.append({
                **base,
                "actualizadoEn": e["fecha"]["pro"],
                "censoEscrutado": v["censoNocheEscrutado"],
                "votantes": v["votosTotales"],
                "nulos": v["votosNulos"],
                "blancos": v["votosBlancos"],
                "candidaturas": [{"siglas": s, "votos": n, "escanos": c} for s, (n, c) in sorted(lista.items(), key=lambda x: -x[1][0])],
            })
        n = home["escrutinio"]
        return {
            "version": 1,
            "fuente": "Origen de los datos: Ministerio del Interior (resultados provisionales)",
            "capturadoEn": capturado,
            "actualizadoEn": n["fecha"]["pro"],
            "convocatoria": {"tipo": 2, "id": "202611"},
            "definitivo": False,
            "completa": True,
            "nacional": {"votantes": entero(n["votosTotales"], "nacional"), "porcentajeCenso": n["porcCensoNocheEscrutado"]["pro"]},
            "circunscripciones": circunscripciones,
        }
    except (KeyError, TypeError, AttributeError) as ex:
        raise Rechazo(f"formato inesperado: {ex!r}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--salida", default=str(RAIZ / ".datos-vivo"))
    ap.add_argument("--puerto", type=int, default=8767)
    a = ap.parse_args(argv)
    salida = pathlib.Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    conf = json.loads((RAIZ / "data/config/circunscripciones.json").read_text(encoding="utf-8"))
    escanos = {c["codigo"]: c["escanos"] for c in conf["circunscripciones"]}

    class M(BaseHTTPRequestHandler):
        def responder(self, codigo, texto=""):
            b = texto.encode()
            self.send_response(codigo)
            self.send_header("Content-Length", str(len(b)))
            if self.headers.get("Origin") == ORIGEN:
                self.send_header("Access-Control-Allow-Origin", ORIGEN)
            self.end_headers()
            self.wfile.write(b)

        def do_POST(self):
            n = self.headers.get("Content-Length", "")
            if self.headers.get("Origin") != ORIGEN:
                return self.responder(403)
            if not n.isdigit() or not 0 < int(n) <= MAX_BYTES:
                return self.responder(413)
            cuerpo = self.rfile.read(int(n)).decode("utf-8", "replace")
            if self.path == "/registro":
                print("bucle:", " ".join(cuerpo.split())[:500], flush=True)
                return self.responder(200)
            if self.path != "/captura":
                return self.responder(404)
            try:
                carga = json.loads(cuerpo)
                capturado = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
                datos = convertir(json.loads(carga["home"]), json.loads(carga["partidos"]), capturado, escanos)
            except (Rechazo, ValueError, KeyError, TypeError) as ex:
                print(f"RECHAZADO: {ex}", flush=True)
                (salida / f"rechazado-29n-{int(time.time())}.json").write_text(cuerpo)
                return self.responder(422, str(ex))
            tmp = salida / "escrutinio.json.tmp"
            tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            os.replace(tmp, salida / "escrutinio.json")
            print(f"aceptado: {datos['nacional']['porcentajeCenso']} % escrutado, datos de {datos['actualizadoEn']}", flush=True)
            self.responder(200)

        def log_message(self, *args):
            pass

    print(f"Receptor 29N en 127.0.0.1:{a.puerto}, salida {salida}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", a.puerto), M).serve_forever()


if __name__ == "__main__":
    sys.exit(main())
