/*
 * Temporadas de FYNEX: nieve en diciembre y Halloween en octubre. El resto del
 * año el sitio se ve como siempre. Es la misma idea que en Debts Goodbye.
 *
 * Diciembre: nevada con profundidad (copos lejanos pequeños y lentos, cercanos
 * grandes con forma de cristal), viento que va y viene, nieve acumulada sobre
 * las tarjetas y luces colgando de la cabecera.
 * Octubre: brasas que suben, murciélagos que cruzan de vez en cuando,
 * telarañas en las tarjetas, una araña colgando de la tarjeta destacada y
 * luces naranjas y violetas.
 *
 * Todo va en una capa que no recibe clics, y con la pestaña oculta no se anima.
 * Con «reducir movimiento» del sistema nieva en calma, más despacio, sin
 * rachas ni giros, y los murciélagos no cruzan.
 *
 * Para ver una temporada fuera de su mes (pruebas):
 *   localStorage.setItem('fx_temporada', 'halloween')   // o 'navidad', 'normal'
 */
(function () {
    'use strict';

    var forzada = null;
    try { forzada = localStorage.getItem('fx_temporada'); } catch (e) { /* sin almacenamiento */ }
    var mes = new Date().getMonth();
    var temporada = (forzada === 'navidad' || forzada === 'halloween' || forzada === 'normal')
        ? forzada
        : (mes === 11 ? 'navidad' : (mes === 9 ? 'halloween' : 'normal'));
    window.FYNEX_TEMPORADA = temporada;
    if (temporada === 'normal') return;

    var raiz = document.documentElement;
    raiz.classList.add('temporada', 'temporada-' + temporada);
    var calma = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var RITMO = calma ? 0.45 : 1;
    var NAVIDAD = temporada === 'navidad';

    function alListo(fn) {
        if (document.readyState !== 'loading') fn();
        else document.addEventListener('DOMContentLoaded', fn);
    }
    function azarCon(semilla) {
        var s = Math.abs(Math.round(semilla)) % 233280 || 1;
        return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    }
    var contador = 0;

    // ── Nieve acumulada (SVG) ───────────────────────────────────────────────
    function montonNieve(ancho) {
        var w = Math.max(120, Math.round(ancho || 300));
        var azar = azarCon(w * 7 + 3);
        var id = 'fxNieve' + (++contador);
        var d = 'M0,0 L' + w + ',0 L' + w + ',' + (6 + azar() * 4).toFixed(1);
        var x = w;
        while (x > 0) {
            var paso = 14 + azar() * 26;
            var hondo = 5 + azar() * 9;
            var sig = Math.max(0, x - paso);
            d += ' Q' + ((x + sig) / 2).toFixed(1) + ',' + (hondo + 4).toFixed(1) +
                 ' ' + sig.toFixed(1) + ',' + (4 + azar() * 4).toFixed(1);
            x = sig;
        }
        d += ' Z';
        var destellos = '';
        for (var i = 0; i < Math.floor(w / 34); i++) {
            destellos += '<circle class="destello" style="animation-delay:' + (azar() * 4).toFixed(2) + 's" cx="' +
                (azar() * w).toFixed(1) + '" cy="' + (2 + azar() * 4).toFixed(1) + '" r="' +
                (0.9 + azar() * 0.6).toFixed(2) + '" fill="' + (i % 2 ? '#fdba74' : '#ffffff') + '"/>';
        }
        return '<svg class="monton" viewBox="0 0 ' + w + ' 20" preserveAspectRatio="none" height="20">' +
            '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#f5f7fb"/>' +
            '<stop offset="1" stop-color="#e2e8f0"/></linearGradient></defs>' +
            '<path d="' + d + '" transform="translate(0,2)" fill="rgba(0,0,0,0.25)"/>' +
            '<path d="' + d + '" fill="url(#' + id + ')" stroke="rgba(226,232,240,0.55)" stroke-width="1"/>' +
            destellos + '</svg>';
    }

    // ── Telaraña y araña (SVG) ──────────────────────────────────────────────
    function telarana(tam) {
        var L = tam, hilos = 6, d = '';
        function punto(i, r) {
            var a = Math.PI / 2 + (Math.PI / 2) * i / (hilos - 1);
            return [L + Math.cos(a) * r, Math.sin(a) * r];
        }
        for (var i = 0; i < hilos; i++) {
            var p = punto(i, L);
            d += 'M' + L + ',0 L' + p[0].toFixed(1) + ',' + p[1].toFixed(1) + ' ';
        }
        for (var k = 1; k <= 5; k++) {
            var r = L * k / 5.4;
            var p0 = punto(0, r);
            d += 'M' + p0[0].toFixed(1) + ',' + p0[1].toFixed(1) + ' ';
            for (var j = 1; j < hilos; j++) {
                var a = punto(j - 1, r), b = punto(j, r);
                var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
                var cx = mx + (L - mx) * 0.12, cy = my + (0 - my) * 0.12;
                d += 'Q' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + b[0].toFixed(1) + ',' + b[1].toFixed(1) + ' ';
            }
        }
        return '<svg class="telarana" width="' + L + '" height="' + L + '" viewBox="0 0 ' + L + ' ' + L + '">' +
            '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="0.8"/></svg>';
    }

    function arana() {
        var patas = '';
        [-1, 1].forEach(function (lado) {
            for (var i = 0; i < 4; i++) {
                patas += '<path d="M' + (11 + lado * 2.5) + ',' + (13 + i * 1.6) + ' L' + (11 + lado * (7 + i * 0.6)) + ',' +
                    (9 + i * 2.6) + ' L' + (11 + lado * (9.5 + i * 0.4)) + ',' + (15 + i * 2.8) + '"/>';
            }
        });
        return '<span class="arana"><i class="hilo"></i><svg width="22" height="28" viewBox="0 0 22 28">' +
            '<g fill="none" stroke="#c4b5fd" stroke-width="1.1" stroke-linecap="round">' + patas + '</g>' +
            '<ellipse cx="11" cy="17" rx="4.5" ry="5" fill="#3b2f5c" stroke="#c4b5fd" stroke-width="0.9"/>' +
            '<circle cx="11" cy="11" r="3.2" fill="#3b2f5c" stroke="#c4b5fd" stroke-width="0.8"/>' +
            '<circle cx="9.9" cy="10.6" r="0.8" fill="#fb923c"/><circle cx="12.1" cy="10.6" r="0.8" fill="#fb923c"/>' +
            '</svg></span>';
    }

    // ── Guirnalda de luces (SVG) ────────────────────────────────────────────
    var COLORES_LUCES = NAVIDAD
        ? ['#ef4444', '#22c55e', '#fbbf24', '#60a5fa']
        : ['#f97316', '#a855f7', '#84cc16'];
    function guirnalda(ancho) {
        var w = Math.max(160, Math.round(ancho));
        var lado = 24, alto = 16, arriba = 2, caida = alto * 0.42;
        var util = w - lado * 2;
        var tramos = Math.max(2, Math.round(util / 110));
        var largo = util / tramos;
        var d = 'M' + lado + ',' + arriba;
        for (var i = 0; i < tramos; i++) {
            var x0 = lado + i * largo;
            d += ' Q' + (x0 + largo / 2).toFixed(1) + ',' + (arriba + caida * 2).toFixed(1) + ' ' + (x0 + largo).toFixed(1) + ',' + arriba;
        }
        var focos = '', n = 0, paso = largo / 4;
        for (var x = lado + paso / 2; x < w - lado; x += paso) {
            var f = ((x - lado) % largo) / largo;
            var y = arriba + Math.sin(f * Math.PI) * caida;
            var color = COLORES_LUCES[n % COLORES_LUCES.length];
            focos += '<g class="foco" style="--c:' + color + ';animation-delay:' + (-(n * 0.57) % 3).toFixed(2) + 's">' +
                '<rect x="' + (x - 1.3).toFixed(1) + '" y="' + (y).toFixed(1) + '" width="2.6" height="2.4" fill="#334155"/>' +
                '<ellipse class="luz" cx="' + x.toFixed(1) + '" cy="' + (y + 5.5).toFixed(1) + '" rx="2.4" ry="3.1"/></g>';
            n++;
        }
        return '<svg width="' + w + '" height="' + (alto + 6) + '" viewBox="0 0 ' + w + ' ' + (alto + 6) + '">' +
            '<path d="' + d + '" fill="none" stroke="rgba(100,116,139,0.6)" stroke-width="1"/>' + focos + '</svg>';
    }

    // ── Adornos en las tarjetas y la cabecera ───────────────────────────────
    var CON_NIEVE = '.fx-card, .fx-valor-card, .fx-contacto-card, .fx-metrica-card, .fx-pilar-card,' +
        ' .fx-novedad-card, .fx-caracteristica, .fx-arquitectura-card, .fx-descarga-card, .fx-descargas-info-card';
    var CON_TELARANA = '.fx-card, .fx-contacto-card, .fx-pilar-card, .fx-descarga-card';

    function adornar() {
        var primera = true;
        document.querySelectorAll(NAVIDAD ? CON_NIEVE : CON_TELARANA).forEach(function (el) {
            if (el.querySelector(':scope > .adorno-temporada')) { primera = false; return; }
            if (!el.offsetWidth) return;   // oculta: se adorna cuando aparezca
            if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
            // La araña cuelga de la primera tarjeta grande: la app destacada.
            var principal = primera && el.classList.contains('fx-card');
            if (principal) primera = false;
            var a = document.createElement('span');
            a.className = 'adorno-temporada adorno-' + temporada + (principal ? ' principal' : '');
            a.setAttribute('aria-hidden', 'true');
            a.innerHTML = NAVIDAD
                ? montonNieve(el.offsetWidth)
                : telarana(principal ? 86 : 52) + (principal ? arana() : '');
            el.appendChild(a);
        });
        var barra = document.querySelector('.fx-header');
        if (barra && !barra.querySelector(':scope > .guirnalda-temporada')) {
            var g = document.createElement('span');
            g.className = 'guirnalda-temporada';
            g.setAttribute('aria-hidden', 'true');
            g.innerHTML = guirnalda(barra.offsetWidth);
            barra.appendChild(g);
        }
    }

    function repintarGuirnalda() {
        var g = document.querySelector('.fx-header > .guirnalda-temporada');
        if (g) g.innerHTML = guirnalda(g.parentElement.offsetWidth);
    }

    // ── La capa animada ─────────────────────────────────────────────────────
    function crearCapa() {
        var lienzo = document.createElement('canvas');
        lienzo.className = 'capa-temporada';
        lienzo.setAttribute('aria-hidden', 'true');
        document.body.appendChild(lienzo);
        var ctx = lienzo.getContext('2d');
        if (!ctx) return;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var W = 0, H = 0, piezas = [], murcielagos = [];
        var azar = azarCon(97);

        // Copos prediseñados: dibujar una imagen es mucho más barato que un
        // degradado por copo en cada cuadro.
        var punto = document.createElement('canvas');
        punto.width = punto.height = 32;
        (function () {
            var c = punto.getContext('2d');
            var g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
            g.addColorStop(0, 'rgba(255,255,255,1)');
            g.addColorStop(0.35, 'rgba(255,255,255,0.9)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = g; c.fillRect(0, 0, 32, 32);
        })();
        var cristal = document.createElement('canvas');
        cristal.width = cristal.height = 64;
        (function () {
            var c = cristal.getContext('2d');
            var halo = c.createRadialGradient(32, 32, 0, 32, 32, 30);
            halo.addColorStop(0, 'rgba(255,255,255,0.35)');
            halo.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = halo; c.fillRect(0, 0, 64, 64);
            c.strokeStyle = '#ffffff'; c.lineCap = 'round'; c.lineWidth = 2.6;
            var r = 24;
            for (var i = 0; i < 6; i++) {
                var a = i * Math.PI / 3, dx = Math.cos(a), dy = Math.sin(a);
                c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + dx * r, 32 + dy * r); c.stroke();
                var bx = 32 + dx * r * 0.55, by = 32 + dy * r * 0.55;
                [-0.75, 0.75].forEach(function (l) {
                    c.beginPath(); c.moveTo(bx, by);
                    c.lineTo(bx + Math.cos(a + l) * r * 0.36, by + Math.sin(a + l) * r * 0.36); c.stroke();
                });
            }
            c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 3.4, 0, Math.PI * 2); c.fill();
        })();

        function crearPiezas() {
            piezas = [];
            var area = W * H;
            if (NAVIDAD) {
                var n = Math.max(40, Math.min(130, Math.round(area / 11000)));
                for (var i = 0; i < n; i++) {
                    var z = Math.pow(azar(), 1.35);
                    piezas.push({
                        x: azar(), y: azar(), z: z,
                        r: 0.8 + 3.6 * Math.pow(z, 1.6),
                        vel: (16 + 74 * z) * RITMO,
                        fase: azar() * Math.PI * 2,
                        vaiven: 3 + azar() * 10 * (0.4 + z),
                        giro: (azar() < 0.5 ? -1 : 1) * (0.25 + azar() * 0.5),
                        cristal: z > 0.72,
                    });
                }
            } else {
                var m = Math.max(16, Math.min(40, Math.round(area / 30000)));
                var colores = ['#fb923c', '#fbbf24', '#fb923c', '#fbbf24', '#c4b5fd'];
                for (var j = 0; j < m; j++) {
                    var zz = azar();
                    piezas.push({
                        x: azar(), y: azar(), r: 0.9 + 2.2 * zz, vel: (10 + 26 * zz) * RITMO,
                        fase: azar() * Math.PI * 2, vaiven: 4 + azar() * 12, color: colores[j % colores.length],
                    });
                }
                murcielagos = [0, 1, 2].map(function (i) {
                    return {
                        periodo: 17 + azar() * 9, retraso: 2 + i * 7.5 + azar() * 3,
                        altura: 0.12 + azar() * 0.45, envergadura: 22 + azar() * 14,
                        derecha: azar() < 0.5, aleteo: 10 + azar() * 4, fase: azar() * Math.PI * 2,
                    };
                });
            }
        }

        function medir() {
            W = window.innerWidth; H = window.innerHeight;
            lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr);
            lienzo.style.width = W + 'px'; lienzo.style.height = H + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (!piezas.length) crearPiezas();
        }

        function empuje(t) {
            return -Math.cos(t * 0.21) / 0.21 * 0.55 - Math.cos(t * 0.083 + 1.3) / 0.083 * 0.18;
        }

        function pintarNieve(t) {
            var e = calma ? 0 : empuje(t), anchoVuelta = W + 40, altoVuelta = H + 40;
            for (var i = 0; i < piezas.length; i++) {
                var c = piezas[i];
                var y = ((c.y * altoVuelta + t * c.vel) % altoVuelta) - 20;
                var x = c.x * anchoVuelta + Math.sin(t * (0.5 + c.z * 0.5) + c.fase) * c.vaiven + e * (6 + 22 * c.z);
                x = ((x % anchoVuelta) + anchoVuelta) % anchoVuelta - 20;
                var alfa = (0.32 + 0.63 * c.z) * (c.cristal ? 0.86 + 0.14 * Math.sin(t * 2.2 + c.fase) : 1) * 0.8;
                ctx.globalAlpha = alfa;
                if (c.cristal) {
                    var tam = c.r * 2.2;
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate((calma ? 0 : t * c.giro) + c.fase);
                    ctx.drawImage(cristal, -tam, -tam, tam * 2, tam * 2);
                    ctx.restore();
                } else {
                    var s = c.r * (c.z > 0.35 ? 2.4 : 1.6);
                    ctx.drawImage(punto, x - s, y - s, s * 2, s * 2);
                }
            }
            ctx.globalAlpha = 1;
        }

        function murcielago(cx, cy, s, aleteo, derecha) {
            var alto = aleteo * s * 0.55;
            ctx.save();
            ctx.translate(cx, cy);
            if (!derecha) ctx.scale(-1, 1);
            ctx.fillStyle = 'rgba(46,34,72,0.95)';
            ctx.strokeStyle = 'rgba(196,181,253,0.85)';
            ctx.lineWidth = 1;
            [-1, 1].forEach(function (l) {
                ctx.beginPath();
                ctx.moveTo(l * s * 0.12, -s * 0.12);
                ctx.quadraticCurveTo(l * s * 0.55, -alto - s * 0.35, l * s, -alto);
                ctx.quadraticCurveTo(l * s * 0.88, -alto * 0.55 + s * 0.12, l * s * 0.72, -alto * 0.5 + s * 0.08);
                ctx.quadraticCurveTo(l * s * 0.6, -alto * 0.3 + s * 0.2, l * s * 0.45, -alto * 0.25 + s * 0.12);
                ctx.quadraticCurveTo(l * s * 0.3, -alto * 0.05 + s * 0.24, l * s * 0.1, s * 0.18);
                ctx.closePath(); ctx.fill(); ctx.stroke();
            });
            ctx.beginPath(); ctx.ellipse(0, 0, s * 0.15, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath();
            ctx.moveTo(-s * 0.12, -s * 0.2); ctx.lineTo(-s * 0.1, -s * 0.42); ctx.lineTo(-s * 0.03, -s * 0.3);
            ctx.lineTo(s * 0.03, -s * 0.3); ctx.lineTo(s * 0.1, -s * 0.42); ctx.lineTo(s * 0.12, -s * 0.2);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath(); ctx.arc(-s * 0.045, -s * 0.26, Math.max(0.8, s * 0.03), 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(s * 0.045, -s * 0.26, Math.max(0.8, s * 0.03), 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }

        function pintarHalloween(t) {
            for (var i = 0; i < piezas.length; i++) {
                var b = piezas[i];
                var y = H + 20 - ((b.y * (H + 40) + t * b.vel) % (H + 40));
                var x = b.x * W + Math.sin(t * 0.6 + b.fase) * b.vaiven;
                var vivo = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.6 + b.fase));
                ctx.globalAlpha = 0.7 * vivo * 0.18;
                ctx.fillStyle = b.color;
                ctx.beginPath(); ctx.arc(x, y, b.r * 2.8, 0, Math.PI * 2); ctx.fill();
                ctx.globalAlpha = 0.7 * vivo * 0.9;
                ctx.beginPath(); ctx.arc(x, y, b.r, 0, Math.PI * 2); ctx.fill();
            }
            ctx.globalAlpha = 1;
            if (calma) return;
            murcielagos.forEach(function (m) {
                if (t < m.retraso) return;
                var p = ((t - m.retraso) % m.periodo) / (m.periodo * 0.45);
                if (p > 1) return;
                var margen = m.envergadura, recorrido = W + margen * 2;
                var x = m.derecha ? -margen + p * recorrido : W + margen - p * recorrido;
                var y = m.altura * H + Math.sin(p * Math.PI * 3 + m.fase) * 18 - Math.sin(p * Math.PI) * 26;
                murcielago(x, y, m.envergadura / 2, Math.sin(t * m.aleteo + m.fase), m.derecha);
            });
        }

        var inicio = performance.now(), pedido = 0;
        function cuadro(ahora) {
            pedido = 0;
            var t = (ahora - inicio) / 1000;
            ctx.clearRect(0, 0, W, H);
            if (NAVIDAD) pintarNieve(t); else pintarHalloween(t);
            if (!document.hidden) pedido = requestAnimationFrame(cuadro);
        }
        function arrancar() { if (!pedido) pedido = requestAnimationFrame(cuadro); }

        medir();
        arrancar();
        var reloj = null;
        window.addEventListener('resize', function () {
            clearTimeout(reloj);
            reloj = setTimeout(function () { medir(); repintarGuirnalda(); }, 150);
        });
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) arrancar();
        });
    }

    alListo(function () {
        crearCapa();
        adornar();
        // Las tarjetas que aparecen después (pestañas, secciones que se revelan)
        // también llevan su adorno.
        var pendiente = null;
        new MutationObserver(function () {
            clearTimeout(pendiente);
            pendiente = setTimeout(adornar, 250);
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
    });
})();
