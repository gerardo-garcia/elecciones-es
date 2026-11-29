#!/usr/bin/env python3
"""Abre un Firefox normal (sin automatizar) en la web oficial de resultados del 29N con bucle.js como extensión propia.

  python3 -I scripts/resultados29n/firefox.py
Mismo método y preferencias que scripts/infoelectoral/desatendido/firefox.py, con otro perfil.
"""
import json
import os
import pathlib
import sys
import time
import zipfile

AQUI = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / "infoelectoral/desatendido"))
import firefox as base  # noqa: E402

URL = "https://resultados.29neleccionesgenerales.es/"
PERFIL = pathlib.Path.home() / ".local/share/elecciones-es/firefox-29n"
ID = "resultados-29n@elecciones-es.local"


def main():
    (PERFIL / "extensions").mkdir(parents=True, exist_ok=True)
    (PERFIL / "user.js").write_text("".join(f'user_pref("{k}", {json.dumps(v)});\n' for k, v in base.PREFERENCIAS.items()))
    manifiesto = {
        "manifest_version": 2,
        "name": "Resultados 29N (elecciones-es)",
        "version": time.strftime("1.%Y%m%d.%H%M%S"),
        "browser_specific_settings": {"gecko": {"id": ID}},
        "permissions": [URL + "*"],
        "content_scripts": [{"matches": [URL + "*"], "js": ["bucle.js"], "run_at": "document_idle"}],
    }
    with zipfile.ZipFile(PERFIL / "extensions" / f"{ID}.xpi", "w") as z:
        z.writestr("manifest.json", json.dumps(manifiesto))
        z.write(AQUI / "bucle.js", "bucle.js")
    os.execv(str(base.FIREFOX), [str(base.FIREFOX), "--no-remote", "--profile", str(PERFIL), URL])


if __name__ == "__main__":
    sys.exit(main())
