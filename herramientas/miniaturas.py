#!/usr/bin/env python3
"""Genera las miniaturas de las imágenes que la portada muestra pequeñas.

Las tarjetas del catálogo enseñan capturas e iconos a 48-190 px, pero los originales
miden 512-1024 px y pesan hasta 1,2 MB. El navegador los decodifica enteros justo
cuando entran en pantalla, en mitad del scroll, y mientras tanto deja de pintar el
resto de la página. Las miniaturas van a 3x del tamaño en pantalla (nítidas también
en móviles de alta densidad) y en WebP.

    python herramientas/miniaturas.py

Escribe estaticos/img/mini/<nombre>-<ancho>.webp. build.py usa la miniatura si existe
y, si no, el original: no hace falta correr esto para que el sitio funcione. Hay que
volver a correrlo si cambian las imágenes o los tamaños de abajo. Requiere Pillow.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
ESTATICOS = RAIZ / "estaticos"
sys.path.insert(0, str(RAIZ))

from build import ruta_miniatura  # noqa: E402
from contenido import catalogo  # noqa: E402

DENSIDAD = 3
CALIDAD = 86

# (imagen dentro de estaticos/, ancho en pantalla en px CSS)
FIJAS = [
    ("img/apps/debts-goodbye/capturas/02_dashboard_resumen_real.png", 148),
    ("img/apps/audiout/capturas_reales/01_multi_salida_real.png", 190),
]
ANCHO_ICONO_TARJETA = 48


def main() -> int:
    trabajos = list(FIJAS)
    for app in catalogo.todas():
        if app.get("icono"):
            trabajos.append((app["icono"], ANCHO_ICONO_TARJETA))

    for ruta, ancho in trabajos:
        origen = ESTATICOS / ruta
        destino = ESTATICOS / ruta_miniatura(ruta, ancho)
        im = Image.open(origen)
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        w = min(im.width, ancho * DENSIDAD)
        h = round(im.height * w / im.width)
        destino.parent.mkdir(parents=True, exist_ok=True)
        im.resize((w, h), Image.LANCZOS).save(destino, "WEBP", quality=CALIDAD, method=6)
        print("%-60s %5d KB -> %3d KB (%dx%d)" % (ruta, origen.stat().st_size // 1024,
                                                   destino.stat().st_size // 1024, w, h))
    return 0


if __name__ == "__main__":
    sys.exit(main())
