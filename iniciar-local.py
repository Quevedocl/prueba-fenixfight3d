#!/usr/bin/env python3
"""Sirve este build por HTTP local y abre el navegador, sin dependencias externas."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import webbrowser

os.chdir(Path(__file__).resolve().parent)
port = int(os.environ.get("PORT", "8000"))
server = ThreadingHTTPServer(("127.0.0.1", port), SimpleHTTPRequestHandler)
url = f"http://127.0.0.1:{port}/"
print(f"FENIX FIGHT 3D: {url}", flush=True)
print("Deja esta ventana abierta mientras juegas. Ctrl+C detiene el servidor.", flush=True)
webbrowser.open(url)
try:
    server.serve_forever()
except KeyboardInterrupt:
    print("\nServidor detenido.")
finally:
    server.server_close()
