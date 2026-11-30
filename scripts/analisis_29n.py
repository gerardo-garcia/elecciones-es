#!/usr/bin/env python3
"""Números del artículo sobre el movimiento del voto: 29N de 2026 frente a julio de 2023, ambos sin voto exterior.

  python3 -I scripts/analisis_29n.py [--escrutinio .datos-vivo/escrutinio.json] [--salida data/analisis/generales-2026-11.json]

Compara por provincia. Los datos agregados no dicen qué votó cada persona: aquí solo hay diferencias y correlaciones.
"""
import argparse
import json
import pathlib
import random
import re
import unicodedata

R = pathlib.Path(__file__).resolve().parents[1]
CCAA = {
    "Andalucía": "04 11 14 18 21 23 29 41", "Aragón": "22 44 50", "Asturias": "33", "Baleares": "07", "Canarias": "35 38",
    "Cantabria": "39", "Castilla y León": "05 09 24 34 37 40 42 47 49", "Castilla-La Mancha": "02 13 16 19 45",
    "Cataluña": "08 17 25 43", "Comunidad Valenciana": "03 12 46", "Extremadura": "06 10", "Galicia": "15 27 32 36",
    "Madrid": "28", "Murcia": "30", "Navarra": "31", "País Vasco": "01 20 48", "La Rioja": "26", "Ceuta y Melilla": "51 52",
}


def norm(s):
    return re.sub("[^A-Z0-9]", "", unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().upper())


def agrupador(conjunto):
    m = {}
    for g in json.loads((R / f"data/{conjunto}/agrupaciones.json").read_text())["grupos"]:
        for a in g["alias"]:
            m[norm(a)] = g["id"]
    return lambda s: m.get(norm(s), "~" + norm(s))


# NC-bc (2023) se suma al espacio de Sumar: en 2026 va dentro de Unidad del Pueblo Canario.
# 2023 con las mismas equivalencias que la web (historico.ts): UPN se suma al PP y los demás conservan su nombre.
def id2023(g):
    return {"sumar": "espacio-sumar", "~UPN": "pp", "~ADELANTEANDALUCIA": "adelante-andalucia", "~NCBC": "espacio-sumar"}.get(g, g)


def id2026(g):
    return {"fa-comp-upc": "espacio-sumar"}.get(g, g)


def corr(x, y, w):
    t = sum(w)
    mx, my = (sum(a * b for a, b in zip(v, w)) / t for v in (x, y))
    sxy = sum(c * (a - mx) * (b - my) for a, b, c in zip(x, y, w))
    sxx = sum(c * (a - mx) ** 2 for a, c in zip(x, w))
    syy = sum(c * (b - my) ** 2 for b, c in zip(y, w))
    return sxy / (sxx * syy) ** 0.5, sxy / sxx


def con_intervalo(x, y, w, veces=2000):
    """Correlación ponderada con un intervalo orientativo del 90 % (remuestreo de provincias, semilla fija)."""
    r, pendiente = corr(x, y, w)
    azar = random.Random(29112026)
    muestras = []
    for _ in range(veces):
        i = [azar.randrange(len(x)) for _ in x]
        try:
            muestras.append(corr([x[j] for j in i], [y[j] for j in i], [w[j] for j in i])[0])
        except ZeroDivisionError:
            pass
    muestras.sort()
    return {"r": r, "pendiente": pendiente, "desde": muestras[int(0.05 * len(muestras))], "hasta": muestras[int(0.95 * len(muestras))], "n": len(x)}


def dhondt(porcentajes, n):
    """Escaños por ley D'Hondt con barrera del 3 % (porcentajes sobre válidos, de 0 a 1)."""
    cocientes = sorted(((v / k, g) for g, v in porcentajes.items() if v >= 0.03 for k in range(1, n + 1)), reverse=True)[:n]
    r = {}
    for _, g in cocientes:
        r[g] = r.get(g, 0) + 1
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--escrutinio", default=str(R / ".datos-vivo/escrutinio.json"))
    ap.add_argument("--salida")
    a = ap.parse_args()
    e = json.loads(pathlib.Path(a.escrutinio).read_text())
    base = json.loads((R / "data/analisis/generales-2023-07-noche.json").read_text())
    hist = json.loads((R / "data/historico/generales-2023-07.json").read_text())
    definitivos = {c["codigo"]: c["candidaturas"] for c in hist["circunscripciones"]}
    g26, g23 = agrupador("config"), agrupador("historico")
    P = {}
    for c in base["circunscripciones"]:
        v, s = {}, {}
        for siglas, votos, _ in c["candidaturas"]:
            g = id2023(g23(siglas))
            v[g] = v.get(g, 0) + votos
        # Los escaños de 2023 son los definitivos (con voto exterior), los mismos que usa la web para las flechas.
        for siglas, _, esc in definitivos[c["codigo"]]:
            g = id2023(g23(siglas))
            s[g] = s.get(g, 0) + esc
        P[c["codigo"]] = {"nombre": c["nombre"], "c23": c["censo"], "t23": c["votantes"], "val23": c["votantes"] - c["nulos"], "v23": v, "s23": s}
    for c in e["circunscripciones"]:
        v, s, marca = {}, {}, None
        for x in c["candidaturas"]:
            if id2026(g26(x["siglas"])) == "espacio-sumar":
                marca = x["siglas"]
            g = id2026(g26(x["siglas"]))
            v[g] = v.get(g, 0) + x["votos"]
            s[g] = s.get(g, 0) + x["escanos"]
        P[c["codigo"]].update({"c26": c["censoEscrutado"], "cm": c["censoMesas"], "t26": c["votantes"], "val26": c["votantes"] - c["nulos"], "v26": v, "s26": s, "marca": marca})
    assert len(P) == 52
    # Cada provincia pesa por su censo completo: con el recuento a medias se extrapola igual que la web.
    for p in P.values():
        p["f"] = p["cm"] / p["c26"]

    def suma(cods, k, g=None):
        f = (lambda p: p["f"]) if k.endswith("26") else (lambda p: 1)
        return sum((P[c][k] if g is None else P[c][k].get(g, 0)) * (1 if k[0] == "s" else f(P[c])) for c in cods)

    def resumen(cods):
        ids = {g for c in cods for k in ("v23", "v26") for g in P[c][k]}
        val23, val26 = suma(cods, "val23"), suma(cods, "val26")
        grupos = {
            g: {
                "v23": round(suma(cods, "v23", g)), "v26": round(suma(cods, "v26", g)),
                "p23": 100 * suma(cods, "v23", g) / val23, "p26": 100 * suma(cods, "v26", g) / val26,
                "s23": suma(cods, "s23", g), "s26": suma(cods, "s26", g),
            }
            for g in ids
        }
        grupos = {g: x for g, x in sorted(grupos.items(), key=lambda kv: -kv[1]["v26"]) if x["s23"] or x["s26"] or max(x["p23"], x["p26"]) >= 0.5}
        return {"participacion23": 100 * suma(cods, "t23") / sum(P[c]["c23"] for c in cods), "participacion26": 100 * suma(cods, "t26") / sum(P[c]["cm"] for c in cods), "validos23": val23, "validos26": round(val26), "grupos": grupos}

    todos = sorted(P)
    salida = {"_fuente": e["fuente"], "actualizadoEn": e["actualizadoEn"], "escrutado": e["nacional"]["porcentajeCenso"], "espana": resumen(todos), "comunidades": {n: resumen(c.split()) for n, c in CCAA.items()}}
    d = {g: {} for g in ("pp", "psoe", "vox", "espacio-sumar", "adelante-andalucia")}
    d["participacion"] = {c: 100 * (P[c]["t26"] / P[c]["c26"] - P[c]["t23"] / P[c]["c23"]) for c in todos}
    provincias = []
    for c in todos:
        p = P[c]
        for g in (g for g in d if g != "participacion"):
            d[g][c] = 100 * (p["v26"].get(g, 0) / p["val26"] - p["v23"].get(g, 0) / p["val23"])
        cambios = {g: p["s26"].get(g, 0) - p["s23"].get(g, 0) for g in {**p["s23"], **p["s26"]}}
        provincias.append({
            "codigo": c, "nombre": p["nombre"], "escrutado": 100 * p["c26"] / p["cm"], "participacion": 100 * (p["t26"] / p["c26"] - p["t23"] / p["c23"]),
            **{g: d[g][c] for g in d if g != "participacion"}, "cambiosEscanos": {g: n for g, n in sorted(cambios.items()) if n},
        })
    salida["provincias"] = provincias

    andalucia = set(CCAA["Andalucía"].split())
    nacionalistas = {c for n in ("Cataluña", "Galicia", "País Vasco", "Navarra") for c in CCAA[n].split()}
    # Vox no se presentó en Santa Cruz de Tenerife en 2023: su cambio allí no mide crecimiento y queda fuera de las correlaciones.
    sin_vox_23 = {c for c in todos if not P[c]["v23"].get("vox")}
    salida["censo"] = {"c23": sum(P[c]["c23"] for c in todos), "c26": sum(P[c]["cm"] for c in todos)}
    faltan = [c for c in todos if P[c]["c26"] < P[c]["cm"]]
    salida["pendiente"] = {"electores": sum(P[c]["cm"] - P[c]["c26"] for c in faltan), "circunscripciones": [P[c]["nombre"] for c in faltan]}
    salida["sinVoxEn2023"] = [P[c]["nombre"] for c in sorted(sin_vox_23)]
    fuera = [c for c in todos if c not in andalucia]
    resto = [c for c in fuera if c not in nacionalistas]
    salida["territorios"] = {
        "Galicia": resumen(CCAA["Galicia"].split()), "Cataluña": resumen(CCAA["Cataluña"].split()), "Andalucía": resumen(sorted(andalucia)),
        "País Vasco y Navarra": resumen(CCAA["País Vasco"].split() + CCAA["Navarra"].split()), "Fuera de Andalucía": resumen(fuera), "Resto": resumen(resto),
    }
    escanos = {c["codigo"]: c["escanos"] for c in json.loads((R / "data/config/circunscripciones.json").read_text())["circunscripciones"]}
    # Solo circunscripciones con lista del espacio; con «FA» a secas o con coalición o marca territorial (Compromís, CHA, Aramés, UPC…).
    salida["ausente"] = [P[c]["nombre"] for c in todos if not P[c]["marca"]]
    salida["tamano"] = []
    for nombre, desde, hasta in (("Hasta 5 escaños", 1, 5), ("De 6 a 9", 6, 9), ("10 o más", 10, 99)):
        cods = [c for c in resto if desde <= escanos[c] <= hasta and P[c]["marca"]]
        def retencion(lista):
            if not lista:
                return None
            q = resumen(lista)["grupos"]["espacio-sumar"]
            return 100 * q["p26"] / q["p23"]
        propia = [c for c in cods if P[c]["marca"] != "FA"]
        r = resumen(cods)
        cambio = lambda g: r["grupos"][g]["p26"] - r["grupos"][g]["p23"]
        s_ = r["grupos"]["espacio-sumar"]
        salida["tamano"].append({"nombre": nombre, "provincias": len(cods), "p23": s_["p23"], "p26": s_["p26"], "retencion": 100 * s_["p26"] / s_["p23"], "soloFA": retencion([c for c in cods if c not in propia]), "nFA": len(cods) - len(propia), "propia": retencion(propia), "nPropia": len(propia), **{g: cambio(g) for g in ("psoe", "pp", "vox")}})

    def correlaciones(cods):
        cods = [c for c in cods if c not in sin_vox_23]
        w = [P[c]["cm"] for c in cods]
        pares = (("espacio-sumar", "psoe"), ("psoe", "pp"), ("pp", "vox"), ("psoe", "vox"), ("espacio-sumar", "pp"), ("espacio-sumar", "vox"), ("participacion", "vox"), ("participacion", "pp"), ("participacion", "psoe"))
        return {f"{x}|{y}": con_intervalo([d[x][c] for c in cods], [d[y][c] for c in cods], w) for x, y in pares}

    salida["correlaciones"] = {
        "fueraDeAndalucia": correlaciones(fuera), "sinAndaluciaNiNacionalistas": correlaciones(resto), "todas": correlaciones(todos),
        "sinCanariasCeutaMelilla": correlaciones([c for c in fuera if c not in {"35", "38", "51", "52"}]),
    }
    # Posibles causas de la caída del espacio de Sumar: movilización, otras izquierdas, PSOE y Podemos aparte.
    ESP, OTRAS = "espacio-sumar", ("adelante-andalucia", "erc", "eh-bildu", "bng")
    IZQ = ("psoe", ESP, "podemos", "~CUPPR", *OTRAS)
    censo = lambda c, y, g: 100 * (P[c][f"v{y}"].get(g, 0) * (P[c]["f"] / P[c]["cm"] if y == 26 else 1 / P[c]["c23"]))
    x_ = {
        "sumar": d[ESP], "participacion": d["participacion"], "psoe": d["psoe"],
        "sumar23": {c: 100 * P[c]["v23"].get(ESP, 0) / P[c]["val23"] for c in todos},
        "otras": {c: 100 * sum(P[c]["v26"].get(g, 0) / P[c]["val26"] - P[c]["v23"].get(g, 0) / P[c]["val23"] for g in OTRAS) for c in todos},
        "sumarCenso": {c: censo(c, 26, ESP) - censo(c, 23, ESP) for c in todos},
        "psoeCenso": {c: censo(c, 26, "psoe") - censo(c, 23, "psoe") for c in todos},
    }
    otros4 = sorted(andalucia | nacionalistas)

    def pares_causas(cods):
        w = [P[c]["cm"] for c in cods]
        pares = (("participacion", "sumar"), ("sumar23", "participacion"), ("otras", "sumar"), ("sumarCenso", "psoeCenso"))
        return {f"{a_}|{b_}": con_intervalo([x_[a_][c] for c in cods], [x_[b_][c] for c in cods], w) for a_, b_ in pares if a_ != "otras" or any(x_["otras"][c] for c in cods)}

    def balance(cods):
        delta_ = lambda g: round(suma(cods, "v26", g) - suma(cods, "v23", g))
        c23, c26 = sum(P[c]["c23"] for c in cods), sum(P[c]["cm"] for c in cods)
        izq = {y: sum(suma(cods, f"v{y}", g) for g in IZQ) for y in (23, 26)}
        der = {y: sum(suma(cods, f"v{y}", g) for g in ("pp", "vox")) for y in (23, 26)}
        return {
            "sumar": delta_(ESP), "psoe": delta_("psoe"), "podemos": delta_("podemos"), "cup": delta_("~CUPPR"), "psoePuntos": 100 * (suma(cods, "v26", "psoe") / suma(cods, "val26") - suma(cods, "v23", "psoe") / suma(cods, "val23")), "otras": sum(map(delta_, OTRAS)),
            "sumar23": round(suma(cods, "v23", ESP)), "retencionPct": 100 * (suma(cods, "v26", ESP) / suma(cods, "val26")) / (suma(cods, "v23", ESP) / suma(cods, "val23")),
            "abstencion23": 100 * (1 - suma(cods, "t23") / c23), "abstencion26": 100 * (1 - suma(cods, "t26") / c26),
            "izquierda": round(izq[26] - izq[23]), "derecha": round(der[26] - der[23]),
            "izquierdaCenso23": 100 * izq[23] / c23, "izquierdaCenso26": 100 * izq[26] / c26, "derechaCenso23": 100 * der[23] / c23, "derechaCenso26": 100 * der[26] / c26,
        }

    territorios_ = {
        "Galicia": CCAA["Galicia"].split(), "País Vasco y Navarra": CCAA["País Vasco"].split() + CCAA["Navarra"].split(), "Cataluña": CCAA["Cataluña"].split(),
        "Andalucía": sorted(andalucia), "cuatro": otros4, "Resto": resto, "España": todos,
    }
    salida["causas"] = {
        "balance": {n: balance(cs) for n, cs in territorios_.items()},
        "correlaciones": {"todas": pares_causas(todos), "fueraDeAndalucia": pares_causas(fuera), "sinAndaluciaNiNacionalistas": pares_causas(resto), "cuatroTerritorios": pares_causas(otros4), "sinCanariasCeutaMelilla": pares_causas([c for c in fuera if c not in {"35", "38", "51", "52"}])},
        "podemos": {"votos": round(suma(todos, "v26", "podemos")), "listas": sum("podemos" in P[c]["v26"] for c in todos)},
    }
    # Escaños: quién los gana y pierde, y qué habría pasado si solo hubiera cambiado el voto de Vox o el de Sumar.
    nombres = {c["codigo"]: c["nombre"] for c in json.loads((R / "data/config/circunscripciones.json").read_text())["circunscripciones"]}
    S = "espacio-sumar"
    pct_ = lambda c, y: {g: v / P[c][f"val{y}"] for g, v in P[c][f"v{y}"].items()}
    puesto = lambda p, g: sorted(p, key=lambda k: -p[k]).index(g) + 1 if g in p else None
    perdidos, puros, mixtos, repartoDistinto = [], {}, [], []
    tercera = {"vox23": 0, "vox26": 0, "sumar23": 0, "sumar26": 0, "voxDelante23": 0, "voxDelante26": 0}
    for c in todos:
        p23, p26, n = pct_(c, 23), pct_(c, 26), escanos[c]
        for y, p in ((23, p23), (26, p26)):
            pv, ps = puesto(p, "vox") or 99, puesto(p, S) or 99
            tercera[f"vox{y}"] += pv <= 3
            tercera[f"sumar{y}"] += ps <= 3
            tercera[f"voxDelante{y}"] += pv < ps
        n23 = sum(P[c]["s23"].values())
        if n23 != n:
            repartoDistinto.append({"nombre": nombres[c], "de": n23, "a": n})
        cambio_ = {g: P[c]["s26"].get(g, 0) - P[c]["s23"].get(g, 0) for g in sorted({*P[c]["s23"], *P[c]["s26"]})}
        cambio_ = {g: v for g, v in cambio_.items() if v}
        if len(cambio_) == 2 and sorted(cambio_.values()) == [-1, 1]:
            de, a_ = (g for g, _ in sorted(cambio_.items(), key=lambda kv: kv[1]))
            puros.setdefault(f"{de}|{a_}", []).append(nombres[c])
        elif cambio_:
            mixtos.append({"nombre": nombres[c], "cambios": cambio_})
        if cambio_.get(S, 0) < 0:
            con = lambda g: dhondt({**p26, g: p23.get(g, 0)}, n).get(S, 0)
            perdidos.append({
                "nombre": nombres[c], "escanos": n, "s23": P[c]["s23"].get(S, 0), "s26": P[c]["s26"].get(S, 0), "cambios": cambio_,
                "puestoSumar23": puesto(p23, S), "puestoSumar26": puesto(p26, S), "puestoVox23": puesto(p23, "vox"), "puestoVox26": puesto(p26, "vox"),
                "sumar23": 100 * p23.get(S, 0), "sumar26": 100 * p26.get(S, 0), "vox23": 100 * p23.get("vox", 0), "vox26": 100 * p26.get("vox", 0),
                "conVoxDe2023": con("vox"), "conSumarDe2023": con(S),
            })
    salida["escanos"] = {"tercera": tercera, "perdidosSumar": perdidos, "puros": puros, "mixtos": mixtos, "repartoDistinto": repartoDistinto}
    for x in perdidos:
        print(x["nombre"], x["cambios"], "con Vox 2023:", x["conVoxDe2023"], "con Sumar 2023:", x["conSumarDe2023"])
    print(tercera, puros, repartoDistinto)

    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(salida, ensure_ascii=False, indent=1) + "\n")
    x = salida["espana"]
    print(salida["actualizadoEn"], salida["escrutado"], "participación %.2f → %.2f" % (x["participacion23"], x["participacion26"]))
    for g, v in x["grupos"].items():
        print(f"{g:22}{v['p23']:6.2f} → {v['p26']:6.2f} ({v['p26'] - v['p23']:+.2f})  votos {v['v26'] - v['v23']:+10,}  esc {v['s23']}→{v['s26']}")
    for grupo, cs in salida["correlaciones"].items():
        for n, c in cs.items():
            print(f"{grupo:28} {n:22} r={c['r']:+.2f} [{c['desde']:+.2f}, {c['hasta']:+.2f}] pendiente={c['pendiente']:+.2f} n={c['n']}")
    for f in salida["tamano"]:
        print({k: round(v, 1) if isinstance(v, float) else v for k, v in f.items()})
    for n, c in list(salida["territorios"].items()) + list(salida["comunidades"].items()):
        print(f"{n:22} part {c['participacion26'] - c['participacion23']:+.1f} " + " ".join(f"{g} {v['p26'] - v['p23']:+.1f}" for g, v in c["grupos"].items() if g in d or abs(v["p26"] - v["p23"]) > 1))


if __name__ == "__main__":
    main()
