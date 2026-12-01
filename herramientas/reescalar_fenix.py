#!/usr/bin/env python3
"""Reescala ×2 con IA los fotogramas maestros del fénix y el logo animado del hero.

Los maestros salen de un video de 1280x720. En pantallas grandes, con zoom o en
móviles de alta densidad, el navegador tiene que ampliarlos y se ven borrosos.
Ampliarlos sin más (Lanczos) solo da la misma imagen, más grande y igual de blanda.
Real-ESRGAN, con el modelo realesr-animevideov3 pensado para dibujo animado, los lleva
a 2560x1440 con trazos nítidos.

Lee:
    fuentes/fenix_scroll/f_001..f_112.webp, final_01..final_24.webp
    fuentes/logo_animado/fynex-logo-animado.webp
Escribe (no se versiona: pesa cientos de MB y se regenera con este script):
    fuentes/x2/fenix/<mismo nombre>.webp    2560x1440 RGBA, sin pérdida
    fuentes/x2/logo/NN.webp                 cada fotograma del logo, ×2
    fuentes/x2/logo/duraciones.json

Requiere el ejecutable de Real-ESRGAN, que no forma parte del proyecto. Se descarga de
https://github.com/xinntao/Real-ESRGAN/releases (v0.2.5.0,
realesrgan-ncnn-vulkan-20220424-windows.zip) y se le pasa la ruta:

    python herramientas/reescalar_fenix.py --esrgan C:/ruta/realesrgan-ncnn-vulkan.exe

Tarda de 10 a 20 minutos con una GPU integrada. Si se interrumpe, retoma donde lo dejó.
Después hay que correr preparar_fenix.py. Requiere Pillow, numpy y opencv-python.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / "fuentes" / "fenix_scroll"
LOGO = RAIZ / "fuentes" / "logo_animado" / "fynex-logo-animado.webp"
DESTINO = RAIZ / "fuentes" / "x2"
TRABAJO = DESTINO / "_trabajo"

MODELO = "realesr-animevideov3"
FACTOR = 2

# Margen (px) alrededor del ave al recortar antes de reescalar: el modelo mira a los
# vecinos de cada píxel y sin margen los bordes del recorte saldrían peor.
MARGEN = 16

# El color de los píxeles invisibles es basura del video (negro o grisáceo). El modelo
# no sabe que son transparentes y lo arrastraría al borde del ave como un halo, así que
# se rellenan con el color visible más cercano. Solo se tocan los casi invisibles: los
# semitransparentes llevan color de verdad (el brillo del logo, el trazo oscuro).
ALFA_INVISIBLE = 16
ALFA_FIABLE = 64

# El recorte del video deja el contorno en dientes de sierra. Al alfa reescalado se le
# aplica un desenfoque mínimo y se vuelve a afilar: el borde queda liso sin perder forma.
SIGMA_ALFA = 1.0
ALFA_BAJO, ALFA_ALTO = 0.15, 0.85


def recorte(px: np.ndarray) -> tuple[int, int, int, int] | None:
    ys, xs = np.nonzero(px[..., 3] > 0)
    if not len(xs):
        return None
    h, w = px.shape[:2]
    return (max(0, xs.min() - MARGEN), max(0, ys.min() - MARGEN),
            min(w, xs.max() + 1 + MARGEN), min(h, ys.max() + 1 + MARGEN))


def rellenar_invisibles(px: np.ndarray) -> np.ndarray:
    a = px[..., 3]
    fiable = a >= ALFA_FIABLE
    if not fiable.any():
        fiable = a > 0
    if not fiable.any():
        return px[..., :3].copy()
    # Etiqueta de cada píxel = píxel fiable más cercano
    _, etiqueta = cv2.distanceTransformWithLabels(
        (~fiable).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    origen = np.zeros(etiqueta.max() + 1, dtype=np.int64)
    fiables = np.flatnonzero(fiable.ravel())
    origen[1:len(fiables) + 1] = fiables
    rgb = px[..., :3].reshape(-1, 3)
    relleno = rgb[origen[etiqueta.ravel()]].reshape(px.shape[0], px.shape[1], 3)
    salida = px[..., :3].copy()
    invisible = a < ALFA_INVISIBLE
    salida[invisible] = relleno[invisible]
    return salida


def trabajos():
    """(nombre de salida, RGBA) de todo lo que hay que reescalar, de uno en uno."""
    for i in range(1, 113):
        yield "fenix/f_%03d" % i, np.array(Image.open(FUENTES / ("f_%03d.webp" % i)).convert("RGBA"))
    for j in range(1, 25):
        yield "fenix/final_%02d" % j, np.array(Image.open(FUENTES / ("final_%02d.webp" % j)).convert("RGBA"))

    logo = Image.open(LOGO)
    duraciones = []
    for k in range(logo.n_frames):
        logo.seek(k)
        logo.load()
        duraciones.append(int(logo.info.get("duration") or 42))
        yield "logo/%02d" % k, np.array(logo.convert("RGBA"))
    (DESTINO / "logo").mkdir(parents=True, exist_ok=True)
    (DESTINO / "logo" / "duraciones.json").write_text(json.dumps(duraciones), encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--esrgan", required=True, help="ruta a realesrgan-ncnn-vulkan(.exe)")
    args = ap.parse_args()
    exe = Path(args.esrgan)
    if not exe.exists():
        print("No encuentro %s" % exe)
        return 1

    (DESTINO / "fenix").mkdir(parents=True, exist_ok=True)
    for sub in ("rgb", "alfa", "rgb_x2", "alfa_x2"):
        (TRABAJO / sub).mkdir(parents=True, exist_ok=True)

    # 1. Recortar y preparar lo que falte
    pendientes = {}
    for nombre, px in trabajos():
        final = DESTINO / (nombre + ".webp")
        if final.exists():
            continue
        clave = nombre.replace("/", "__")
        caja = recorte(px)
        pendientes[nombre] = (clave, caja, px.shape[:2])
        if caja is None:
            continue
        x0, y0, x1, y1 = caja
        sub = px[y0:y1, x0:x1]
        Image.fromarray(rellenar_invisibles(sub)).save(TRABAJO / "rgb" / (clave + ".png"))
        a = sub[..., 3]
        Image.fromarray(np.dstack([a, a, a])).save(TRABAJO / "alfa" / (clave + ".png"))

    if not pendientes:
        print("Todo estaba reescalado en %s" % DESTINO)
        return 0
    print("Reescalando %d imágenes con %s ×%d…" % (len(pendientes), MODELO, FACTOR))

    # 2. Reescalar color y alfa (una llamada por carpeta: el modelo se carga una vez)
    for sub in ("rgb", "alfa"):
        r = subprocess.run([str(exe), "-i", str(TRABAJO / sub), "-o", str(TRABAJO / (sub + "_x2")),
                            "-n", MODELO, "-s", str(FACTOR), "-f", "png"],
                           cwd=str(exe.parent), capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout[-2000:], r.stderr[-2000:])
            return 1

    # 3. Juntar color y alfa sobre el escenario ×2
    for nombre, (clave, caja, (h, w)) in pendientes.items():
        lienzo = np.zeros((h * FACTOR, w * FACTOR, 4), dtype=np.uint8)
        if caja is not None:
            x0, y0, x1, y1 = caja
            rgb = np.array(Image.open(TRABAJO / "rgb_x2" / (clave + ".png")).convert("RGB"))
            a = np.array(Image.open(TRABAJO / "alfa_x2" / (clave + ".png")).convert("RGB"))
            a = a.astype(np.float32).mean(-1) / 255.0
            a = cv2.GaussianBlur(a, (0, 0), SIGMA_ALFA)
            t = np.clip((a - ALFA_BAJO) / (ALFA_ALTO - ALFA_BAJO), 0, 1)
            a = t * t * (3 - 2 * t)
            lienzo[y0 * FACTOR:y1 * FACTOR, x0 * FACTOR:x1 * FACTOR, :3] = rgb
            lienzo[y0 * FACTOR:y1 * FACTOR, x0 * FACTOR:x1 * FACTOR, 3] = np.round(a * 255)
        Image.fromarray(lienzo, "RGBA").save(DESTINO / (nombre + ".webp"), "WEBP",
                                             lossless=True, quality=60, method=4)

    shutil.rmtree(TRABAJO, ignore_errors=True)
    print("Listo: %d imágenes en %s" % (len(pendientes), DESTINO))
    return 0


if __name__ == "__main__":
    sys.exit(main())
