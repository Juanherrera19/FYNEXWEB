#!/usr/bin/env python3
"""Prepara la secuencia del fénix para el motor de scroll de la portada.

Lee los fotogramas maestros de fuentes/fenix_scroll/ (f_001..f_112 del vuelo y
final_01..final_24 del bucle de reposo, todos 1280x720 RGBA sobre el mismo escenario)
y sus versiones reescaladas ×2 con IA de fuentes/x2/ (las genera reescalar_fenix.py),
y produce lo que el sitio sirve:

    estaticos/img/fenix/h/NNN.webp   doble resolución (pantallas grandes o con zoom)
    estaticos/img/fenix/d/NNN.webp   resolución del escenario
    estaticos/img/fenix/t/NNN.webp   tres cuartos (móviles)
    estaticos/img/fenix/m/NNN.webp   mitad de resolución
    estaticos/js/fenix-datos.js      recortes, centros de masa y ritmo de scroll
    estaticos/img/fynex-logo-animado[-15|-2x].webp   logo del hero a 1x, 1,5x y 2x

Las tres versiones salen del maestro ×2, así que hasta la pequeña es más nítida que el
video original. El navegador baja solo la que necesita (ver fenix-scroll.js).
Los análisis (repetidos, recortes, ritmo) se hacen sobre los maestros originales.

Qué corrige respecto a servir los maestros tal cual:

  * El video trae un fotograma repetido cada cuatro. Al recorrerlo con el scroll el
    ave se congela un instante y luego salta. Aquí se descartan.
  * Cada maestro pesa ~230 KB y ocupa 3,6 MB decodificado aunque el 80 % sea
    transparente. Recortado y recomprimido baja a ~50 KB y a una fracción de memoria,
    que es lo que evita tirones en móvil.
  * El ritmo (cuánto scroll consume cada fotograma) sale de cuánto cambia la imagen
    de uno a otro, para que cada tramo de scroll produzca un cambio visual parecido.

Solo hace falta correrlo si cambian los maestros (y antes, reescalar_fenix.py).
Requiere Pillow y numpy, que no son dependencias del sitio: build.py sigue siendo solo
biblioteca estándar.

    python herramientas/preparar_fenix.py               # imágenes y datos
    python herramientas/preparar_fenix.py --solo-datos  # solo fenix-datos.js
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / "fuentes" / "fenix_scroll"
FUENTES_X2 = RAIZ / "fuentes" / "x2" / "fenix"
LOGO_X2 = RAIZ / "fuentes" / "x2" / "logo"
SALIDA_IMG = RAIZ / "estaticos" / "img" / "fenix"
SALIDA_LOGO = RAIZ / "estaticos" / "img" / "fynex-logo-animado"
SALIDA_JS = RAIZ / "estaticos" / "js" / "fenix-datos.js"

# Carpeta de cada versión y su escala respecto al escenario
VARIANTES = {"m": 0.5, "t": 0.75, "d": 1, "h": 2}

TOTAL_VUELO = 112
TOTAL_REPOSO = 24
ESCENARIO = (1280, 720)

# Diferencia media (0-255, alfa premultiplicado) por debajo de la cual un fotograma
# se considera copia del anterior. Los repetidos del video dan 0,1-0,5. En la fase
# inicial del logo quieto el cambio real ronda 0,8 y hay que conservarlo; en pleno
# vuelo, en cambio, cualquier fotograma por debajo de 1,5 es una copia casi exacta
# (hay uno de 0,7) y, si se deja, el ave salta al pasar por él.
UMBRAL_REPETIDO = 0.6
UMBRAL_REPETIDO_VUELO = 1.5
# Cambio a partir del cual se da por terminada la fase del logo quieto
FIN_FASE_LOGO = 2.0

# Calidad WebP por versión (color, alfa). A 90/95 el error medio es 0,3-0,5 sobre
# 255: no se distingue. La doble se ve siempre reducida, así que admite algo menos.
CALIDAD = {"m": (88, 95), "t": (89, 95), "d": (90, 95), "h": (86, 92)}
CALIDAD_LOGO = {"": 84, "-15": 82, "-2x": 80}

# Peso del reparto uniforme frente al reparto por cambio visual al calcular el ritmo.
# 0 = todo por cambio visual (los tramos rápidos consumen mucho scroll),
# 1 = un fotograma por cada tramo igual de scroll (los tramos rápidos se ven a saltos).
MEZCLA_UNIFORME = 0.45

# Suavizado (en fotogramas) del recorrido del ave. El centro del ave en el video avanza
# a tirones (8, 30, 32, 37 px entre fotogramas seguidos); en pantalla eso se ve como un
# temblor. El cuerpo sigue esta versión suavizada y cada pose se clava sobre ella.
SIGMA_RECORRIDO = 3.0

# Suavizado (en fotogramas) del recorrido que sigue la cámara. Más alto = la cámara
# acompaña menos al ave y se ve más su vuelo propio.
SIGMA_CAMARA = 7.0

# Cuánto sigue la cámara al ave en escritorio (0 = escenario fijo, el ave recorre la
# pantalla como en el video; 1 = el ave queda clavada y solo cambia de pose).
SEGUIMIENTO = 0.5

# Peso del desplazamiento en pantalla frente al cambio de imagen al repartir el scroll.
# Sin él, los tramos en que el ave cruza la pantalla rápido se ven acelerados.
MEZCLA_MOVIMIENTO = 0.5

# El video corta el ave contra el borde del cuadro (la cola abajo, las alas arriba, el
# aterrizaje a la derecha). En la web el cuadro no coincide con el borde de la
# pantalla, así que ese corte se vería como una línea recta. Se funde a transparente
# en esta franja (px del escenario) para que el ave se desvanezca en vez de cortarse.
FUNDIDO_BORDE = 56


def _mascara_bordes(factor: int) -> np.ndarray:
    def rampa(n: int) -> np.ndarray:
        d = np.minimum(np.arange(n), np.arange(n)[::-1]) / factor
        t = np.clip(d / FUNDIDO_BORDE, 0, 1).astype(np.float32)
        return t * t * (3 - 2 * t)
    return np.outer(rampa(ESCENARIO[1] * factor), rampa(ESCENARIO[0] * factor))


MASCARA_BORDES = _mascara_bordes(1)
MASCARA_BORDES_X2 = _mascara_bordes(2)


# Con --solo-datos se recalcula fenix-datos.js sin volver a codificar las imágenes
# (sirve para afinar el ritmo o los suavizados; los recortes no cambian).
SOLO_DATOS = "--solo-datos" in sys.argv


def cargar(nombre: str, x2: bool = False) -> np.ndarray:
    px = np.array(Image.open((FUENTES_X2 if x2 else FUENTES) / nombre).convert("RGBA"))
    mascara = MASCARA_BORDES_X2 if x2 else MASCARA_BORDES
    px[..., 3] = np.round(px[..., 3] * mascara).astype(np.uint8)
    return px


def premultiplicado(px: np.ndarray) -> np.ndarray:
    f = px.astype(np.float32)
    f[..., :3] *= f[..., 3:4] / 255.0
    return f


def diferencia(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.abs(premultiplicado(a) - premultiplicado(b)).mean())


def caja_par(px: np.ndarray) -> tuple[int, int, int, int]:
    """Caja de los píxeles visibles, con margen y alineada a pares para que la
    versión a mitad de resolución tenga exactamente la mitad de la caja."""
    ys, xs = np.nonzero(px[..., 3] > 2)
    if not len(xs):
        return 0, 0, 2, 2
    x0 = max(0, xs.min() - 2) // 2 * 2
    y0 = max(0, ys.min() - 2) // 2 * 2
    x1 = min(ESCENARIO[0], (xs.max() + 4) // 2 * 2)
    y1 = min(ESCENARIO[1], (ys.max() + 4) // 2 * 2)
    return int(x0), int(y0), int(x1 - x0), int(y1 - y0)


def guardar(maestro: str, caja, nombre: str) -> dict[str, int]:
    """Recorta el maestro ×2 a la caja y guarda las tres versiones. Devuelve sus pesos."""
    if SOLO_DATOS:
        return {}
    x, y, w, h = caja
    doble = Image.fromarray(cargar(maestro, x2=True), "RGBA").crop((2 * x, 2 * y, 2 * (x + w), 2 * (y + h)))
    pesos = {}
    for carpeta, escala in VARIANTES.items():
        im = doble if escala == 2 else doble.resize((round(w * escala), round(h * escala)), Image.LANCZOS)
        color, alfa = CALIDAD[carpeta]
        destino = SALIDA_IMG / carpeta / nombre
        im.save(destino, "WEBP", quality=color, alpha_quality=alfa, method=6)
        pesos[carpeta] = destino.stat().st_size
    return pesos


def preparar_logo() -> dict[str, int]:
    """Logo animado del hero a 1x, 1,5x y 2x desde sus fotogramas reescalados."""
    duraciones = json.loads((LOGO_X2 / "duraciones.json").read_text(encoding="utf-8"))
    dobles = [Image.open(LOGO_X2 / ("%02d.webp" % k)).convert("RGBA") for k in range(len(duraciones))]
    ancho, alto = dobles[0].size
    pesos = {}
    for sufijo, escala in (("", 0.5), ("-15", 0.75), ("-2x", 1.0)):
        cuadros = [d if escala == 1 else d.resize((round(ancho * escala), round(alto * escala)), Image.LANCZOS)
                   for d in dobles]
        destino = SALIDA_LOGO.with_name(SALIDA_LOGO.name + sufijo + ".webp")
        cuadros[0].save(destino, "WEBP", save_all=True, append_images=cuadros[1:],
                        duration=duraciones, loop=0, background=(0, 0, 0, 0),
                        quality=CALIDAD_LOGO[sufijo], alpha_quality=95, method=6)
        pesos[destino.name] = destino.stat().st_size
    return pesos


def suavizar(puntos: np.ndarray, sigma: float) -> np.ndarray:
    n = len(puntos)
    k = np.arange(-int(3 * sigma), int(3 * sigma) + 1)
    w = np.exp(-(k ** 2) / (2 * sigma * sigma))
    salida = np.zeros_like(puntos)
    for i in range(n):
        idx = np.clip(i + k, 0, n - 1)
        salida[i] = (puntos[idx] * w[:, None]).sum(0) / w.sum()
    return salida


def main() -> int:
    meta = json.loads((FUENTES / "frames_meta.json").read_text(encoding="utf-8"))
    if len(meta) != TOTAL_VUELO:
        print("frames_meta.json no tiene %d entradas" % TOTAL_VUELO)
        return 1

    if not SOLO_DATOS:
        faltan = [n for n in ["f_%03d.webp" % (i + 1) for i in range(TOTAL_VUELO)]
                  + ["final_%02d.webp" % (j + 1) for j in range(TOTAL_REPOSO)]
                  if not (FUENTES_X2 / n).exists()]
        if faltan or not (LOGO_X2 / "duraciones.json").exists():
            print("Faltan maestros reescalados en %s (%d). Corre antes "
                  "herramientas/reescalar_fenix.py." % (FUENTES_X2.parent, len(faltan)))
            return 1
        if SALIDA_IMG.exists():
            shutil.rmtree(SALIDA_IMG)
        for carpeta in VARIANTES:
            (SALIDA_IMG / carpeta).mkdir(parents=True)

    # 1. Vuelo: descartar repetidos, recortar y medir el cambio entre fotogramas
    elegidos, cambios = [], []
    anterior = None
    pasos_logo = 0          # pasos iniciales en que solo cambia el brillo del logo
    en_logo = True
    for i in range(TOTAL_VUELO):
        px = cargar("f_%03d.webp" % (i + 1))
        if anterior is not None:
            d = diferencia(px, anterior)
            if d >= FIN_FASE_LOGO:
                en_logo = False
            if d < (UMBRAL_REPETIDO if en_logo else UMBRAL_REPETIDO_VUELO):
                continue
            cambios.append(d)
            if en_logo:
                pasos_logo += 1
        elegidos.append((i, px))
        anterior = px

    vuelo, peso_archivos = [], {c: 0 for c in VARIANTES}
    for n, (i, px) in enumerate(elegidos):
        caja = caja_par(px)
        for c, b in guardar("f_%03d.webp" % (i + 1), caja, "%03d.webp" % n).items():
            peso_archivos[c] += b
        vuelo.append(list(caja) + [meta[i][0], meta[i][1]])

    # 2. Recorrido del cuerpo y de la cámara: el centro de masa, suavizado
    centros = np.array([[v[4], v[5]] for v in vuelo], dtype=float)
    ruta = suavizar(centros, SIGMA_RECORRIDO)
    camara = suavizar(centros, SIGMA_CAMARA)
    for v, r, c in zip(vuelo, ruta, camara):
        v.extend([round(float(r[0]), 1), round(float(r[1]), 1),
                  round(float(c[0]), 1), round(float(c[1]), 1)])

    # 3. Ritmo: progreso de scroll en el que se alcanza cada fotograma
    cambios = np.array(cambios)
    visual = MEZCLA_UNIFORME * cambios.mean() + (1 - MEZCLA_UNIFORME) * cambios
    visual /= visual.sum()
    # Desplazamiento del ave en pantalla con la cámara de escritorio
    en_pantalla = ruta - SEGUIMIENTO * camara
    movimiento = np.linalg.norm(np.diff(en_pantalla, axis=0), axis=1)
    movimiento /= movimiento.sum()
    pesos = (1 - MEZCLA_MOVIMIENTO) * visual + MEZCLA_MOVIMIENTO * movimiento
    # La fase inicial del logo apenas cambia: que pase rápido para que el ave
    # responda en cuanto empieza el scroll.
    logo = slice(0, pasos_logo)
    pesos[logo] = cambios[logo] / (MEZCLA_UNIFORME * cambios.mean() + cambios.sum())
    ritmo = np.concatenate([[0.0], np.cumsum(pesos)])
    ritmo /= ritmo[-1]

    # 4. Bucle de reposo: mismo escenario que el último fotograma del vuelo
    reposo = []
    ultimo = elegidos[-1][1]
    mejor, mejor_d = 0, 1e9
    for j in range(TOTAL_REPOSO):
        px = cargar("final_%02d.webp" % (j + 1))
        d = diferencia(px, ultimo)
        if d < mejor_d:
            mejor, mejor_d = j, d
        caja = caja_par(px)
        for c, b in guardar("final_%02d.webp" % (j + 1), caja, "r%02d.webp" % j).items():
            peso_archivos[c] += b
        reposo.append(list(caja))

    datos = {
        "version": 5,
        "escenario": list(ESCENARIO),
        "ruta": "img/fenix/",
        "variantes": VARIANTES,
        "seguimiento": SEGUIMIENTO,
        "vuelo": vuelo,
        "ritmo": [round(float(r), 5) for r in ritmo],
        "reposo": reposo,
        "reposoInicio": mejor,
        "reposoFps": 24,
    }
    cuerpo = json.dumps(datos, separators=(",", ":"))
    SALIDA_JS.write_text(
        "/* Generado por herramientas/preparar_fenix.py. No editar a mano.\n"
        "   vuelo: [x, y, ancho, alto, centroX, centroY, rutaX, rutaY, camaraX, camaraY]\n"
        "   por fotograma, en px del escenario de %dx%d. centro: ancla de la pose; ruta:\n"
        "   recorrido suavizado del cuerpo; camara: lo que sigue la cámara.\n"
        "   ritmo: progreso de scroll en que se alcanza cada fotograma. */\n"
        "window.FENIX_DATOS = %s;\n" % (ESCENARIO[0], ESCENARIO[1], cuerpo),
        encoding="utf-8")

    print("Vuelo: %d de %d fotogramas (%d repetidos descartados)"
          % (len(vuelo), TOTAL_VUELO, TOTAL_VUELO - len(vuelo)))
    print("Reposo: %d fotogramas, empalme en r%02d (diferencia %.2f)"
          % (len(reposo), mejor, mejor_d))
    if not SOLO_DATOS:
        print("Peso del vuelo: " + ", ".join(
            "%s (×%g) %.1f MB" % (c, VARIANTES[c], peso_archivos[c] / 1048576) for c in VARIANTES))
        print("Logo del hero: " + ", ".join(
            "%s %.1f MB" % (n, b / 1048576) for n, b in preparar_logo().items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
