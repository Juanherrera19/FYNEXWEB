# FYNEX — Sitio corporativo

Sitio público de FYNEX: quiénes somos y el catálogo de nuestras apps y juegos.

FYNEX es la desarrolladora. Cada producto (Debts Goodbye y los que vengan) tiene su
propio repositorio y su propio subdominio; este sitio solo los presenta y enlaza.

```
www.fynexhq.com   este sitio (catálogo)
dgb.fynexhq.com   Debts Goodbye (repositorio aparte)
```

## Por qué es estático

No hay servidor ni base de datos: `build.py` genera archivos HTML y cualquier hosting
estático los sirve al instante.

Esto importa por una razón concreta: la página más pública del negocio no debe depender
de un servicio que se duerme. Alojada en Cloudflare Pages o Netlify no tiene arranque
en frío, es gratis y no hay nada que mantener.

## Estructura

```
build.py                      Genera dist/ a partir del catálogo y las plantillas
contenido/catalogo.py         Los productos. Única fuente de verdad
plantillas/home.html          Portada
plantillas/app.html           Página de detalle de un producto
plantillas/descargas.html     Página de descargas (productos con url_descargas)
estaticos/                    CSS, JS e imágenes, se copian tal cual
estaticos/js/fenix-scroll.js  Motor del vuelo del fénix en la portada
estaticos/js/fenix-datos.js   Datos del vuelo. Generado, no se edita a mano
estaticos/js/temporada.js     Nieve en diciembre y Halloween en octubre (ver Temporadas)
estaticos/img/apps/           Icono, capturas y slides de cada producto
estaticos/img/mini/           Miniaturas .webp. Generadas por herramientas/miniaturas.py
estaticos/img/fenix/          Fotogramas del vuelo listos para servir. Generados
fuentes/fenix_scroll/         Fotogramas maestros del video. No se publican
fuentes/logo_animado/         Logo animado del hero, maestro. No se publica
fuentes/x2/                   Maestros reescalados ×2 con IA. Generados, no se versionan
herramientas/                 Scripts de mantenimiento (no los usa el build)
dist/                         Salida generada. No se versiona
```

## Uso

```bash
python build.py            # genera dist/
python build.py --servir   # genera y levanta http://127.0.0.1:8080 para revisarlo
```

No hay dependencias: solo Python 3.8 o superior de la biblioteca estándar.

## Agregar un producto al catálogo

Añade una entrada en `contenido/catalogo.py` y vuelve a generar. No hay que tocar
plantillas ni estilos.

```python
{
    "slug": "mi-app",                       # define la URL: /apps/mi-app/
    "nombre": "Mi App",
    "url_propia": "https://mia.fynexhq.com",  # None si aún no tiene sitio
    "estado": "publicada",                  # o "proximamente"
    "destacada": False,                     # solo un producto puede encabezar
    "tipo": "app",                          # o "juego"
    "categoria": "Productividad",
    "tagline": "Una frase que diga qué hace.",
    "descripcion_corta": "Va en la tarjeta del catálogo.",
    "descripcion_larga": "Párrafo de la página de detalle. Vacío la omite.",
    "icono": "img/apps/mi-app.png",         # ruta dentro de estaticos/
    "color": "#3b82f6",
    "caracteristicas": [
        {"emoji": "⚡", "titulo": "Rápida", "texto": "Explica el beneficio."},
    ],
    "tiendas": [
        {"nombre": "Google Play", "url": "https://play.google.com/...", "icono": "▶"},
    ],
    "plataformas": ["Android", "Web"],
    "url_privacidad": "https://mia.fynexhq.com/privacy-policy",
}
```

El icono va en `estaticos/img/apps/`. Un producto en `"proximamente"` aparece atenuado
en el catálogo y no genera página de detalle.

### Capturas de Debts Goodbye

`estaticos/img/apps/debts-goodbye/capturas/` (6 capturas reales) y `publicitarias/`
(los slides de Google Play y el feature graphic) son copias de
`DEBTS GOODBYE\google_play_assets`, que las genera con datos de demostración. Para
actualizarlas: regenerarlas allá, copiarlas aquí con los mismos nombres, revisar el
`showcase` del catálogo y correr `python herramientas/miniaturas.py` para rehacer las
miniaturas. Si cambia el nombre de la captura del hero (`02_inicio_real.png`), hay que
cambiarlo también en `build.py` y en la lista `FIJAS` de `herramientas/miniaturas.py`.

## Despliegue

El sitio son archivos estáticos, así que sirve cualquier hosting. Configuración:

- **Comando de build**: `python build.py`
- **Directorio de salida**: `dist`

### Cloudflare Pages o Netlify

Conecta el repositorio y usa esos dos valores. El despliegue se dispara solo con cada
push. Ambos sirven `404.html` automáticamente para rutas inexistentes.

> **Tiene que ser un despliegue con build, no una subida manual de `dist/`.**
> `dist/` no se versiona, así que si el proyecto se creó subiendo la carpeta a mano,
> los cambios en `estaticos/_redirects` no llegan nunca y el puente de la API queda
> fuera. Para comprobar que está vivo:
>
> ```bash
> curl -s -o /dev/null -w "%{http_code} %{redirect_url}
" \
>   -X POST https://www.fynexhq.com/auth/login
> ```
>
> Tiene que responder `308 https://dgb.fynexhq.com/auth/login`. Si responde `404`,
> el `_redirects` no está desplegado y **todas las versiones de la app instaladas
> desde Play Store están sin servicio**, porque llaman a la API en este dominio.

### GitHub Pages

Necesita una acción que ejecute el build y publique `dist/`, porque `dist/` no se
versiona.

### DNS

En el proveedor del dominio:

```
fynexhq.com       ->  este sitio
www.fynexhq.com   ->  este sitio
dgb.fynexhq.com   ->  el servicio de Debts Goodbye
```

## Marca

El logo es el fénix, y es exclusivo de FYNEX como desarrolladora. **No se usa dentro
de las apps**: cada producto conserva su propia identidad. Las cadenas y los signos de
peso pertenecen solo a Debts Goodbye.

```
estaticos/img/fynex-logo-original.png   1024px, el archivo maestro
estaticos/img/fynex-logo.png             320px, para usos grandes
estaticos/img/fynex-logo-sm.png           96px, cabecera y favicon
```

Para reemplazar el logo, sustituye el original y regenera los otros dos tamaños:

```python
from PIL import Image
src = Image.open('estaticos/img/fynex-logo-original.png').convert('RGBA')
for nombre, lado in [('fynex-logo-sm.png', 96), ('fynex-logo.png', 320)]:
    src.resize((lado, lado), Image.LANCZOS).save('estaticos/img/' + nombre, optimize=True)
```

Los colores del sitio salen del logo y viven en `estaticos/fynex.css`, en las variables
`--fx-acento` (naranja) y `--fx-acento-2` (dorado).

## El vuelo del fénix

En la portada, el logo del hero se convierte en un fénix que vuela con el scroll y se
posa al final de la página. Lo pinta `estaticos/js/fenix-scroll.js` en un `<canvas>`
fijo detrás del contenido, sin dependencias.

- **El scroll elige el fotograma con decimales.** La pose es el fotograma entero más
  cercano, pero el cuerpo del ave se desliza de forma continua por el recorrido del
  video, así que no avanza a saltos.
- **La cámara sigue al ave a medias.** Se la ve volar en la dirección en que mira sin
  salirse de la pantalla. En móvil la sigue casi del todo.
- **Se posa donde no la tapa nada.** Mide cómo queda el final de la página y aterriza
  junto a la tarjeta de contacto, entre la cabecera y el pie. Si al lado no cabe con
  buen tamaño (móvil o mucho zoom), se posa debajo de la tarjeta y la página le reserva
  el alto justo con el `<div class="fx-percha">`. Ahí pasa a un bucle de reposo con un
  fundido.
- **Se dibuja a la densidad real de la pantalla**, también con zoom (en móvil, hasta
  2x). Baja la versión más pequeña que alcance ampliándola como mucho un 30 % al dibujar,
  que en la GPU es gratis. Decodificar una versión mayor y reducirla no lo es: ocupa los
  mismos hilos con los que el navegador pinta la página y, mientras dura, el scroll
  pierde cuadros y deja zonas sin pintar (el texto "desaparece"). Por eso, además, se
  decodifican como mucho dos fotogramas a la vez, los más cercanos al scroll primero.

Los fotogramas que se sirven no son los del video tal cual. Se generan en dos pasos.

**1. Reescalado ×2 con IA** (`herramientas/reescalar_fenix.py`). El video es de
1280×720 y se veía borroso en cuanto el navegador lo ampliaba. Real-ESRGAN, con el
modelo `realesr-animevideov3` pensado para dibujo animado, lleva los maestros del vuelo
y el logo animado del hero a doble resolución con trazos nítidos. El resultado va a
`fuentes/x2/`, que no se versiona porque pesa cientos de MB. El ejecutable no forma
parte del proyecto: se descarga de las
[versiones de Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/releases)
(v0.2.5.0, `realesrgan-ncnn-vulkan-20220424-windows.zip`). Tarda unos 15 minutos con una
GPU integrada.

**2. Preparación** (`herramientas/preparar_fenix.py`):

- Quita los fotogramas repetidos del video, que hacían que el ave se frenara y saltara.
- Recorta cada fotograma a su contenido y lo guarda en cuatro versiones sacadas del
  maestro ×2: `h` (doble, 9,8 MB), `d` (normal, 6,0 MB), `t` (tres cuartos, 4,0 MB,
  la de los móviles) y `m` (mitad, 2,3 MB). Cada pantalla baja solo una.
- Funde a transparente el ave donde el video la cortaba contra el borde del cuadro.
- Calcula el ritmo, es decir, cuánto scroll consume cada fotograma.
- Genera el logo animado del hero a 1x, 1,5x y 2x (`fynex-logo-animado*.webp`); el
  `srcset` de `home.html` deja que el navegador elija según la pantalla (1,6, 2,4 y
  2,9 MB).

Solo hay que volver a correrlos si cambian los maestros. Necesitan Pillow, numpy y
opencv-python, que no son dependencias del sitio:

```bash
python herramientas/reescalar_fenix.py --esrgan C:/ruta/realesrgan-ncnn-vulkan.exe
python herramientas/preparar_fenix.py               # imágenes y datos
python herramientas/preparar_fenix.py --solo-datos  # solo fenix-datos.js (afinar ritmo)
```

Los ajustes de recorrido (cuánto se suaviza el scroll, cuándo se suelta del logo, el
margen del reposo, el presupuesto de memoria) están al principio de `fenix-scroll.js`.
Si cambias el motor, los datos o las imágenes, sube la versión `?v=` en
`plantillas/home.html`.

## Rendimiento del scroll

La portada tiene mucho movimiento y es fácil que el scroll se atasque. Lo que se cuida:

- **Solo se anima transform y opacity**, que mueve la GPU sin repintar. Las estelas del
  hero son SVG quietos dentro de capas animadas; animar los trazos uno a uno obligaba a
  repintar el hero en cada cuadro, incluso fuera de pantalla. En móvil están quietas.
- **Nada de leer medidas de la página en cada evento de scroll.** Las posiciones de las
  secciones se miden al cambiar el tamaño de la página, y las clases solo se tocan
  cuando cambian.
- **Las imágenes pequeñas son pequeñas.** Las tarjetas del catálogo usan miniaturas a
  3x de su tamaño en pantalla (`estaticos/img/mini/`, las genera
  `herramientas/miniaturas.py`); decodificar los originales de hasta 1 MB al entrar en
  pantalla dejaba cuadros sin pintar. `build.py` usa la miniatura si existe y, si no,
  el original.

Medido con Chrome (traza de rendimiento, scroll de ida y vuelta a 1600 px/s): en
escritorio, de 101 a 22 cuadros perdidos y de 27 a 8 con zonas sin pintar; en móvil,
de 18 a 15 y de 12 a 6.

## Temporadas

`estaticos/js/temporada.js` decora el sitio según el mes, igual que Debts Goodbye:

- **Diciembre**: nieve con cristales, nieve acumulada sobre las tarjetas y luces de
  colores colgando de la cabecera.
- **Octubre**: brasas, murciélagos, telarañas, una araña en la primera tarjeta del
  catálogo y luces naranjas y violetas.
- El resto del año, nada.

Va en una capa que no recibe clics y no se anima con la pestaña oculta. Con «reducir
movimiento» nieva más despacio y sin viento, y los murciélagos no salen. Para ver otra
temporada: `localStorage.setItem('fx_temporada', 'halloween')` (o `navidad`, `normal`) y
recargar. Los estilos están al final de `estaticos/fynex.css`.

## Notas

- Todo texto que sale del catálogo se escapa antes de insertarse en la página. Hoy el
  catálogo lo escribimos nosotros, pero así el día que venga de otra fuente ya está
  preparado.
- Si una plantilla queda con un marcador `{{...}}` sin valor, el build falla a
  propósito: es mejor verlo al generar que descubrirlo en producción.
- El sitio genera `robots.txt` y `sitemap.xml` automáticamente a partir del catálogo.
- Las plantillas piden `fynex.css` y los `.js` con `?v=5.2`. Al cambiar uno de esos
  archivos, sube ese número en las tres plantillas para que el navegador no use la copia
  vieja.
- Las animaciones CSS se anulan bajo `prefers-reduced-motion`. El vuelo del fénix se
  mantiene, porque lo mueve el propio scroll, pero sin brasas ni chispas. Windows activa
  esa preferencia al desactivar «Mostrar animaciones».
