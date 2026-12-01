/**
 * FYNEX — Vuelo del fénix ligado al scroll (motor v4)
 *
 * Cómo funciona
 *   El progreso de scroll (0 arriba, 1 al final de la página) se convierte en un
 *   fotograma con decimales según el ritmo precalculado. La pose que se ve es el
 *   fotograma entero más cercano, pero la posición del ave se interpola entre
 *   fotogramas sobre el recorrido real del video: el cuerpo se desliza de forma
 *   continua y lo único que cambia a pasos es la pose, como en cualquier animación.
 *
 *   La cámara sigue al ave a medias, así que se ve volar en la dirección en la que
 *   mira sin salirse de la pantalla. En móvil la sigue casi del todo, porque el
 *   escenario apaisado del video no cabe en vertical.
 *
 *   Arriba, el ave arranca clavada sobre el logo del hero (una <img> animada) y se
 *   suelta de él con una curva suave. Abajo aterriza a la derecha y pasa a un bucle
 *   de reposo con un fundido, porque la última pose del vuelo no coincide del todo
 *   con el bucle.
 *
 *   El scroll se lee en cada cuadro y se sigue con un suavizado exponencial muy corto,
 *   independiente de la tasa de refresco: absorbe los saltos de la rueda del ratón sin
 *   que se note retraso. Cuando el ave llega a su sitio y no hay nada más que animar,
 *   el bucle se detiene hasta el siguiente scroll.
 *
 * Datos: estaticos/js/fenix-datos.js, generado por herramientas/preparar_fenix.py.
 */
(function () {
    'use strict';

    var D = window.FENIX_DATOS;
    var canvas = document.getElementById('fenixScrollCanvas');
    if (!D || !canvas || !canvas.getContext) return;

    // Con movimiento reducido el vuelo se mantiene, porque lo mueve el propio scroll
    // del usuario, pero se quita la animación ambiental que se mueve sola: brasas y
    // chispas. (Windows activa esta preferencia al desactivar "Mostrar animaciones".)
    var reducido = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    // ── Ajustes ──
    var SUAVIZADO = 0.07;          // s: constante de tiempo con la que el ave alcanza al scroll
    var FIN_LOGO = 0.2;            // progreso en que el ave termina de soltarse del logo
    var ARRASTRE_LOGO = 0.6;       // fracción del scroll que acompaña al ave al salir del logo
    var UMBRAL_LOGO = 0.003;       // por debajo se ve la <img> del hero; por encima, el lienzo
    var INICIO_ATERRIZAJE = 0.5;   // progreso en que el ave empieza a ir a su sitio final
                                   // (largo, para no sumarse al picado del propio video)
    var SEGUIMIENTO_MOVIL = 0.85;  // en vertical la cámara acompaña casi del todo al ave
    var FUNDIDO_REPOSO = 0.35;     // s: paso del último fotograma al bucle de reposo
    var DESCARGAS = 6;             // fotogramas descargándose a la vez
    var ANCHO_MOVIL = 860;         // mismo corte que el CSS

    // [x, y, ancho, alto, centroX, centroY, rutaX, rutaY, camaraX, camaraY]
    //  caja del recorte · ancla de la pose · recorrido suavizado del cuerpo · cámara
    var VUELO = D.vuelo;
    var RITMO = D.ritmo;
    var REPOSO = D.reposo;         // [x, y, ancho, alto]
    var N = VUELO.length;
    var NR = REPOSO.length;
    var ESC_W = D.escenario[0];
    var ESC_H = D.escenario[1];
    var ULTIMO = VUELO[N - 1];

    // Los fotogramas cuelgan de la misma carpeta que este script (sirve también con
    // el sitio abierto desde disco).
    var BASE = (function () {
        var src = document.currentScript && document.currentScript.src;
        if (src && src.lastIndexOf('/js/') !== -1) return src.slice(0, src.lastIndexOf('/js/') + 1);
        return '/';
    })();

    // ── Utilidades ──
    function limitar(x, a, b) { return x < a ? a : (x > b ? b : x); }
    function mezclar(a, b, t) { return a + (b - a) * t; }
    function suave(t) {
        t = limitar(t, 0, 1);
        return t * t * t * (t * (t * 6 - 15) + 10);
    }
    function dos(n) { return n < 10 ? '0' + n : '' + n; }
    function tres(n) { return n < 10 ? '00' + n : (n < 100 ? '0' + n : '' + n); }

    /** Progreso de scroll (0..1) → fotograma con decimales, según el ritmo. */
    function fotogramaDe(p) {
        if (p <= 0) return 0;
        if (p >= 1) return N - 1;
        var lo = 0, hi = N - 1;
        while (hi - lo > 1) {
            var m = (lo + hi) >> 1;
            if (RITMO[m] <= p) lo = m; else hi = m;
        }
        var tramo = RITMO[hi] - RITMO[lo];
        return lo + (tramo > 0 ? (p - RITMO[lo]) / tramo : 0);
    }

    /** Catmull-Rom sobre una columna de VUELO: recorrido continuo entre fotogramas. */
    function recorrido(f, col) {
        var i = Math.floor(f);
        if (i >= N - 1) return VUELO[N - 1][col];
        var t = f - i;
        var p0 = VUELO[i > 0 ? i - 1 : 0][col];
        var p1 = VUELO[i][col];
        var p2 = VUELO[i + 1][col];
        var p3 = VUELO[i + 2 < N ? i + 2 : N - 1][col];
        return 0.5 * (2 * p1 + (p2 - p0) * t
            + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
            + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    }

    // ── Estado ──
    var vw = 0, vh = 0, dpr = 1, movil = false;
    var escala = 1;                // escala del escenario durante el vuelo
    var seguimiento = D.seguimiento;
    var medio = { x: 0, y: 0 };    // dónde vuela el ave
    var destino = { x: 0, y: 0 };  // ajuste del tramo final para aterrizar en su sitio
    var maxScroll = 1;

    var progreso = 0;              // progreso suavizado que se dibuja
    var objetivo = 0;              // progreso real del scroll
    var rafId = 0;
    var ultimoTiempo = 0;

    var mezclaReposo = 0;          // 0 = último fotograma del vuelo, 1 = bucle de reposo
    var inicioReposo = 0;
    var logoSuelto = null;         // true cuando el ave ya no es la <img> del hero
    var aveVisibleHasta = 0;       // mantiene el ave mientras la <img> vuelve a aparecer
    var aveAnterior = null;

    var logoImg = document.querySelector('.fx-hero-logo-img');
    var logoMarco = document.querySelector('.fx-hero-logo-frame');
    var indicador = document.getElementById('heroScrollIndicator');
    var indicadorOculto = false;

    // ── Carga de fotogramas ──
    // Se decodifican fuera del hilo principal y se guardan como ImageBitmap para que
    // dibujarlos nunca obligue a decodificar en mitad del scroll.
    var variante = '';
    var generacion = 0;
    var vuelo = [], reposo = [];
    var pendientes = [], pedidos = {}, enCurso = 0;

    function pedir(tipo, i) {
        var clave = tipo + i;
        if (pedidos[clave]) return;
        pedidos[clave] = true;
        pendientes.push([tipo, i]);
    }

    function bombear() {
        var f = fotogramaDe(objetivo);
        while (enCurso < DESCARGAS && pendientes.length) {
            // Primero lo que está más cerca de donde está el scroll ahora
            var mejor = 0, mejorD = Infinity;
            for (var k = 0; k < pendientes.length; k++) {
                var it = pendientes[k];
                var d = it[0] === 'v' ? Math.abs(it[1] - f) : (N - 1 - f) + 6 + it[1] * 0.2;
                if (d < mejorD) { mejorD = d; mejor = k; }
            }
            var item = pendientes.splice(mejor, 1)[0];
            descargar(item[0], item[1]);
        }
    }

    var conFetch = !!(window.fetch && window.createImageBitmap && location.protocol !== 'file:');

    function descargar(tipo, i) {
        var gen = generacion;
        var url = BASE + D.ruta + variante + '/' + (tipo === 'v' ? tres(i) : 'r' + dos(i)) + '.webp';
        var terminado = false;
        enCurso++;

        function listo(recurso) {
            if (terminado) return;
            terminado = true;
            enCurso--;
            if (gen === generacion && recurso) {
                (tipo === 'v' ? vuelo : reposo)[i] = recurso;
                if (tipo === 'v' && i === 0) document.body.classList.add('fx-canvas-activo');
                despertar();
            }
            bombear();
        }

        // Camino principal: el navegador decodifica el archivo en otro hilo
        if (conFetch) {
            fetch(url).then(function (r) {
                if (!r.ok) throw new Error(r.status);
                return r.blob();
            }).then(function (blob) {
                return createImageBitmap(blob);
            }).then(listo, function () { conImagen(url, listo); });
            return;
        }
        conImagen(url, listo);
    }

    /** Alternativa con <img> (sitio abierto desde disco o navegadores antiguos). */
    function conImagen(url, listo) {
        var img = new Image();
        img.onload = function () {
            if (window.createImageBitmap) {
                createImageBitmap(img).then(listo, function () { listo(img); });
                return;
            }
            // decode() espera a que la página se pinte: no se le deja bloquear la carga
            if (img.decode) img.decode().then(function () { listo(img); }, function () { listo(img); });
            setTimeout(function () { listo(img); }, 1500);
        };
        img.onerror = function () { listo(null); };
        img.src = url;
    }

    function elegirVariante() {
        // La versión móvil está a mitad de resolución: sirve mientras no haya que ampliarla
        var necesaria = escala * dpr <= D.escalaMovil * 1.1 ? 'm' : 'd';
        if (necesaria === variante) return;
        // Si ya se cargó la versión grande, no se vuelve a la pequeña
        if (variante === 'd') return;
        variante = necesaria;
        generacion++;
        vuelo = [];
        reposo = [];
        pendientes = [];
        pedidos = {};
        for (var i = 0; i < N; i++) pedir('v', i);
        for (var j = 0; j < NR; j++) pedir('r', j);
        bombear();
    }

    /** Fotograma cargado más cercano al pedido (mientras termina la descarga). */
    function fotogramaDisponible(i) {
        if (vuelo[i]) return i;
        for (var d = 1; d < N; d++) {
            if (i - d >= 0 && vuelo[i - d]) return i - d;
            if (i + d < N && vuelo[i + d]) return i + d;
        }
        return -1;
    }

    // ── Halo ígneo: se pinta una vez y se reutiliza en cada cuadro ──
    var halo = document.createElement('canvas');
    (function () {
        halo.width = halo.height = 256;
        var h = halo.getContext('2d');
        var g = h.createRadialGradient(128, 128, 128 * 0.12, 128, 128, 128);
        g.addColorStop(0, 'rgba(230, 81, 0, 0.35)');
        g.addColorStop(0.40, 'rgba(245, 124, 0, 0.18)');
        g.addColorStop(0.75, 'rgba(255, 112, 67, 0.06)');
        g.addColorStop(1, 'rgba(255, 50, 0, 0)');
        h.fillStyle = g;
        h.fillRect(0, 0, 256, 256);
    })();

    // ── Chispas que suelta el ave al moverse (solo escritorio) ──
    var chispas = [];

    function emitirChispas(x, y, velocidad) {
        var n = Math.min(2, Math.floor(velocidad / 6));
        for (var k = 0; k < n && chispas.length < 60; k++) {
            var ang = Math.PI * 0.5 + (Math.random() - 0.5) * 0.8;
            var v = 70 + Math.random() * 130;
            chispas.push({
                x: x + (Math.random() - 0.5) * 40,
                y: y + (Math.random() - 0.5) * 30,
                vx: Math.cos(ang) * v,
                vy: -Math.sin(ang) * v - 36,
                r: 1.2 + Math.random() * 1.8,
                vida: 1,
                caida: 2.4 + Math.random() * 2.4,
                color: Math.random() > 0.4 ? '255, 190, 46' : '255, 122, 24'
            });
        }
    }

    function pintarChispas(dt) {
        if (!chispas.length) return;
        var amort = Math.pow(0.96, dt * 60);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        for (var c = chispas.length - 1; c >= 0; c--) {
            var ch = chispas[c];
            ch.x += ch.vx * dt;
            ch.y += ch.vy * dt;
            ch.vx *= amort;
            ch.vy += 144 * dt;
            ch.vida -= ch.caida * dt;
            if (ch.vida <= 0) { chispas.splice(c, 1); continue; }
            ctx.fillStyle = 'rgba(' + ch.color + ', ' + (ch.vida * 0.25).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(ch.x, ch.y, ch.r * 2, 0, 6.2832);
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 255, 255, ' + (ch.vida * 0.85).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(ch.x, ch.y, ch.r * 0.8, 0, 6.2832);
            ctx.fill();
        }
    }

    // ── Brasas del fondo ──
    // Son elementos con animación CSS de transform: las mueve el compositor, no se
    // congelan cuando el lienzo deja de pintar y no cuestan nada al hilo principal.
    function crearBrasas() {
        var cont = document.createElement('div');
        cont.className = 'fx-brasas';
        cont.setAttribute('aria-hidden', 'true');
        var n = window.innerWidth < ANCHO_MOVIL ? 10 : 18;
        for (var i = 0; i < n; i++) {
            var b = document.createElement('span');
            var dur = 14 + Math.random() * 16;
            b.className = Math.random() > 0.5 ? 'fx-brasa fx-brasa-oro' : 'fx-brasa';
            b.style.left = (Math.random() * 100).toFixed(2) + '%';
            b.style.setProperty('--tam', (2 + Math.random() * 4).toFixed(1) + 'px');
            b.style.setProperty('--dur', dur.toFixed(1) + 's');
            b.style.setProperty('--ret', (-Math.random() * dur).toFixed(1) + 's');
            b.style.setProperty('--deriva', ((Math.random() - 0.5) * 80).toFixed(0) + 'px');
            b.style.setProperty('--alfa', (0.15 + Math.random() * 0.4).toFixed(2));
            b.appendChild(document.createElement('i'));
            cont.appendChild(b);
        }
        canvas.parentNode.insertBefore(cont, canvas.nextSibling);
    }

    // ── Geometría ──
    function medirPagina() {
        var doc = document.documentElement;
        maxScroll = Math.max(1, Math.max(doc.scrollHeight, document.body.scrollHeight) - vh);
    }

    function redimensionar() {
        var w = window.innerWidth;
        var h = window.innerHeight;
        var nuevoDpr = Math.min(window.devicePixelRatio || 1, w < ANCHO_MOVIL ? 1.3 : 1.25);
        // En móvil la barra de direcciones cambia el alto al hacer scroll. Encoger el
        // lienzo cada vez obliga a reservarlo de nuevo y mueve el ave: se conserva el
        // alto mayor mientras el ancho no cambie.
        if (w === vw && nuevoDpr === dpr && Math.abs(h - vh) < 160 && h <= vh) {
            medirPagina();
            return;
        }
        vw = w;
        vh = h;
        movil = vw < ANCHO_MOVIL;
        dpr = nuevoDpr;

        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
        canvas.style.width = vw + 'px';
        canvas.style.height = vh + 'px';

        var aterrizaje;
        if (movil) {
            escala = Math.min(vw * 0.95 / 950, vh * 0.5 / ESC_H);
            seguimiento = SEGUIMIENTO_MOVIL;
            medio = { x: vw * 0.5, y: vh * 0.42 };
            aterrizaje = { x: vw * 0.5, y: vh * 0.74 };
        } else {
            escala = Math.min(vw * 0.95 / ESC_W, vh * 0.92 / ESC_H);
            seguimiento = D.seguimiento;
            medio = { x: vw * 0.5, y: vh * 0.5 };
            aterrizaje = { x: vw * 0.85, y: vh * 0.79 };
        }
        // Desplazamiento que deja el último fotograma justo en el punto de aterrizaje
        var camX = ESC_W / 2 * (1 - seguimiento) + ULTIMO[8] * seguimiento;
        var camY = ESC_H / 2 * (1 - seguimiento) + ULTIMO[9] * seguimiento;
        destino = {
            x: aterrizaje.x - escala * (ULTIMO[6] - camX),
            y: aterrizaje.y - escala * (ULTIMO[7] - camY)
        };

        medirPagina();
        elegirVariante();
    }

    function leerScroll() {
        return window.pageYOffset || document.documentElement.scrollTop || 0;
    }

    /** Centro del logo del hero, en coordenadas de página, y la escala que lo iguala. */
    function puntoLogo(scrollReal) {
        if (!logoImg) return null;
        var r = logoImg.getBoundingClientRect();
        if (r.width < 20 || r.height < 20) return null;
        return {
            x: r.left + r.width * 0.462,
            y: r.top + scrollReal + r.height * 0.498,
            s: r.height * 0.982 / 569
        };
    }

    /** Dónde va el centro del ave y a qué escala, para un progreso dado. */
    function situar(p, scrollReal) {
        var f = fotogramaDe(p);
        var camX = ESC_W / 2 * (1 - seguimiento) + recorrido(f, 8) * seguimiento;
        var camY = ESC_H / 2 * (1 - seguimiento) + recorrido(f, 9) * seguimiento;
        var l = suave((p - INICIO_ATERRIZAJE) / (1 - INICIO_ATERRIZAJE));
        var x = mezclar(medio.x, destino.x, l) + escala * (recorrido(f, 6) - camX);
        var y = mezclar(medio.y, destino.y, l) + escala * (recorrido(f, 7) - camY);
        var s = escala;

        // Salida del logo: del punto exacto de la <img> al vuelo libre
        var e = suave(p / FIN_LOGO);
        if (e < 1) {
            var logo = puntoLogo(scrollReal);
            if (logo) {
                var yLogo = logo.y - p * maxScroll * ARRASTRE_LOGO;
                x = mezclar(logo.x, x, e);
                y = mezclar(yLogo, y, e);
                s = mezclar(logo.s, s, e);
            }
        }
        return { f: f, x: x, y: y, s: s, salida: e };
    }

    // ── Dibujo ──
    function dibujarCuadro(img, caja, origenX, origenY, s, alfa, primero) {
        // El primero se pinta normal; los siguientes se suman ('lighter'). Sobre un
        // lienzo vacío eso da el fundido exacto entre poses, sin que el ave se vuelva
        // translúcida a mitad de la transición.
        ctx.globalCompositeOperation = primero ? 'source-over' : 'lighter';
        ctx.globalAlpha = alfa;
        ctx.drawImage(img, origenX + caja[0] * s, origenY + caja[1] * s, caja[2] * s, caja[3] * s);
    }

    function pintar(ahora, dt, pos, dibujarAve) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        if (dibujarAve) {
            var s = pos.s;
            var primero = true;

            // Pose del vuelo, con su centro clavado sobre el punto continuo del recorrido
            var pesoVuelo = 1 - mezclaReposo;
            var idx = fotogramaDisponible(Math.round(pos.f));
            if (pesoVuelo > 0.001 && idx >= 0) {
                var v = VUELO[idx];
                dibujarCuadro(vuelo[idx], v, pos.x - s * v[4], pos.y - s * v[5], s, pesoVuelo, primero);
                primero = false;
            }

            // Bucle de reposo: mismo escenario que el último fotograma
            if (mezclaReposo > 0.001) {
                var t = (ahora - inicioReposo) / 1000 * D.reposoFps + D.reposoInicio;
                var a = Math.floor(t) % NR;
                var b = (a + 1) % NR;
                var frac = t - Math.floor(t);
                var ox = pos.x - s * ULTIMO[4];
                var oy = pos.y - s * ULTIMO[5];
                if (reposo[a]) {
                    dibujarCuadro(reposo[a], REPOSO[a], ox, oy, s, mezclaReposo * (reposo[b] ? 1 - frac : 1), primero);
                    primero = false;
                }
                if (reposo[b] && frac > 0.001) {
                    dibujarCuadro(reposo[b], REPOSO[b], ox, oy, s, mezclaReposo * frac, primero);
                    primero = false;
                }
            }

            // Halo detrás del ave: aparece a la vez que se suelta del logo
            if (!primero) {
                var r = ESC_W * s * 0.44;
                ctx.globalCompositeOperation = 'destination-over';
                ctx.globalAlpha = suave(pos.salida * 10);
                ctx.drawImage(halo, pos.x - r, pos.y - r, r * 2, r * 2);
            }

            // Chispas según lo que se movió el ave en este cuadro
            if (!movil && !reducido && aveAnterior) {
                var dx = pos.x - aveAnterior.x, dy = pos.y - aveAnterior.y;
                var vel = Math.sqrt(dx * dx + dy * dy) / Math.max(dt * 60, 0.25);
                if (vel > 4) emitirChispas(pos.x, pos.y, vel);
            }
            aveAnterior = { x: pos.x, y: pos.y };
        } else {
            aveAnterior = null;
        }

        pintarChispas(dt);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }

    // ── Bucle ──
    function despertar() {
        if (!rafId) rafId = window.requestAnimationFrame(cuadro);
    }

    function cuadro(ahora) {
        rafId = 0;
        var dt = ultimoTiempo ? limitar((ahora - ultimoTiempo) / 1000, 0, 0.1) : 1 / 60;
        ultimoTiempo = ahora;

        var scrollReal = leerScroll();
        objetivo = limitar(scrollReal / maxScroll, 0, 1);

        // Seguimiento exponencial: igual de rápido a 60 Hz que a 120 Hz
        var dif = objetivo - progreso;
        if (Math.abs(dif) < 0.00002) progreso = objetivo;
        else progreso += dif * (1 - Math.exp(-dt / SUAVIZADO));

        // Primero se lee la geometría y después se tocan clases, para no forzar un
        // recálculo de estilos a mitad del cuadro.
        var pos = situar(progreso, scrollReal);

        // Logo del hero ↔ lienzo
        var suelto = progreso > UMBRAL_LOGO;
        if (suelto !== logoSuelto) {
            if (logoMarco) logoMarco.classList.toggle('fx-logo-suelto', suelto);
            // Al volver arriba, el ave sigue en el lienzo mientras la <img> reaparece
            if (!suelto && logoSuelto !== null) aveVisibleHasta = ahora + 320;
            logoSuelto = suelto;
        }
        var ocultarIndicador = progreso > 0.035;
        if (indicador && ocultarIndicador !== indicadorOculto) {
            indicador.classList.toggle('oculto', ocultarIndicador);
            indicadorOculto = ocultarIndicador;
        }

        // Paso al bucle de reposo al llegar al final, y de vuelta al subir
        var enFinal = pos.f >= N - 1 - 0.001;
        var pasoFundido = dt / FUNDIDO_REPOSO;
        if (enFinal && mezclaReposo < 1) {
            if (mezclaReposo === 0) inicioReposo = ahora;
            mezclaReposo = Math.min(1, mezclaReposo + pasoFundido);
        } else if (!enFinal && mezclaReposo > 0) {
            mezclaReposo = Math.max(0, mezclaReposo - pasoFundido);
        }

        pintar(ahora, dt, pos, suelto || ahora < aveVisibleHasta);

        var sigue = progreso !== objetivo
            || mezclaReposo > 0
            || chispas.length > 0
            || ahora < aveVisibleHasta;
        if (sigue) despertar();
        else ultimoTiempo = 0;
        bombear();
    }

    // ── Arranque ──
    window.addEventListener('scroll', despertar, { passive: true });
    window.addEventListener('resize', function () {
        redimensionar();
        despertar();
    });
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) {
            ultimoTiempo = 0;
            despertar();
        }
    });

    // La altura de la página cambia al cargar fuentes e imágenes; el progreso tiene
    // que medirse siempre contra la altura real o el ave aterriza antes o después.
    if (window.ResizeObserver) {
        new ResizeObserver(function () {
            medirPagina();
            despertar();
        }).observe(document.body);
    }
    window.addEventListener('load', function () {
        medirPagina();
        despertar();
    });

    redimensionar();
    if (!reducido) crearBrasas();
    objetivo = progreso = limitar(leerScroll() / maxScroll, 0, 1);
    bombear();
    despertar();
})();
