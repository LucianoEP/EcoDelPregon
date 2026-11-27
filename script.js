/* El eco del pregón · script.js · CC BY-SA 4.0
   Sonido automático con fundidos, videos, mapa con adelanto sonoro, panorámicas,
   ensamble del pregón, tarjeta compartible y mapa "Estás aquí".
   Sin JavaScript la historia igual se puede recorrer (enlaces + CSS). */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  try { console.info('El eco del pregón · revisión ' + (document.querySelector('meta[name=version]') || {}).content); } catch (e) {}

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var store = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };
  /* avance guardado solo en este navegador, para poder retomar (si el navegador lo permite) */
  var guardado = {
    get: function (k) { try { return localStorage.getItem('eco-' + k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem('eco-' + k, v); } catch (e) {} },
    borrar: function () { try { ['elecciones', 'ultima'].forEach(function (k) { localStorage.removeItem('eco-' + k); }); } catch (e) {} }
  };
  var abs = function (src) { return new URL(src, location.href).href; };
  var visible = function (el) { return !!el && el.offsetParent !== null; };

  /* ==========================================================
     ESTADO DEL SONIDO
     ========================================================== */
  var silencio = store.get('silencio') === '1';
  var desbloqueado = false, desbloqueadoEn = 0;
  var SIL = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  var prev = new Audio(); prev.preload = 'none';   // adelantos del mapa de la portada
  /* Dos reproductores: uno suena y el otro entra con fundido cruzado cuando un fondo
     vuelve a empezar, así el bucle no tiene cortes en ningún navegador. */
  var reproductores = [new Audio(), new Audio()];
  reproductores.forEach(function (a) { a.preload = 'auto'; });
  var master = reproductores[0], otro = reproductores[1];
  var bucle = false, cruzando = false, cruceT = null, XF = 2.5;
  /* En iPhone y iPad el volumen solo lo maneja la persona (siempre vale 1): ahí los fondos
     se repiten de forma nativa, porque un fundido cruzado sonaría doble y cortaría de golpe. */
  var volumenFijo = (function () { try { var a = new Audio(); a.volume = 0.5; return a.volume !== 0.5; } catch (e) { return false; } })();
  if (/[?&]volfijo/.test(location.search)) volumenFijo = true;   // para probar el comportamiento de iPhone
  /* fondos con ritmo propio, hechos para empalmar exacto: se repiten sin fundido (no se desfasan) */
  var EXACTOS = /(latido|respiracion)\.mp3(\?|$)/;
  var modo = 'nodo';                  // 'nodo' = sonido de la escena · 'clip' = pieza del ensamble
  var boxActual = null, boxVisual = null;
  var fadeT = null;

  function fundir(hasta, ms, fin) {
    clearInterval(fadeT);
    var desde = master.volume, t0 = Date.now();
    fadeT = setInterval(function () {
      var k = Math.min(1, (Date.now() - t0) / ms);
      master.volume = Math.max(0, Math.min(1, desde + (hasta - desde) * k));
      if (k >= 1) { clearInterval(fadeT); if (fin) fin(); }
    }, 30);
  }
  function sonandoMaster() { return !master.paused && master.src && master.src !== SIL; }

  /* El navegador solo deja sonar después de una interacción real (clic, tecla o fin de un toque). */
  function desbloquear() {
    if (desbloqueado) return;
    desbloqueado = true; desbloqueadoEn = Date.now();
    document.body.classList.add('sonido-activo');
    reproductores.forEach(function (a) {   // iOS: cada reproductor se habilita dentro del gesto
      try {
        a.src = SIL; var p = a.play();
        if (p && p.catch) p.catch(function (err) {
          if (err && err.name === 'NotAllowedError') { desbloqueado = false; document.body.classList.remove('sonido-activo'); }
        });
      } catch (e) {}
    });
    reproducirNodo();
  }
  document.addEventListener('click', function (e) {
    desbloquear();
    /* iOS: un video solo suena si se le da play dentro del mismo toque.
       Si el enlace lleva a un nodo con video, lo arrancamos ya (todavía oculto). */
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('btn-mapa') || a.classList.contains('zona')) return;
    var dest = document.getElementById(a.getAttribute('href').slice(1));
    var v = dest && $('video[data-autoplay]', dest);
    if (v) { v.muted = silencio; var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape' && e.key !== 'Tab') desbloquear(); }, true);
  document.addEventListener('touchend', desbloquear, { capture: true, passive: true });

  /* ---------- botón de silencio ---------- */
  var botonesSon = $$('#btn-sonido, .btn-son');
  function pintarSon() {
    botonesSon.forEach(function (b) {
      b.textContent = silencio ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', silencio ? 'true' : 'false');
      b.setAttribute('aria-label', silencio ? 'Activar sonido' : 'Silenciar sonido');
      b.title = silencio ? 'Activar sonido' : 'Silenciar sonido';
    });
    reproductores.forEach(function (a) { a.muted = silencio; }); prev.muted = silencio;
    $$('video').forEach(function (v) { if (!v.dataset.mudoForzado) v.muted = silencio; });
  }
  botonesSon.forEach(function (b) {
    b.addEventListener('click', function () {
      silencio = !silencio; store.set('silencio', silencio ? '1' : '0'); pintarSon();
      if (!silencio) {
        $$('video').forEach(function (v) { delete v.dataset.mudoForzado; });
        reproducirNodo();
      }
    });
  });
  var activar = $('#activar-sonido');
  if (activar) activar.addEventListener('click', function () {
    silencio = false; store.set('silencio', '0'); pintarSon(); desbloquear();
  });

  /* ==========================================================
     NODO ACTUAL Y REPRODUCCIÓN
     ========================================================== */
  function nodoActual() {
    var h = location.hash.slice(1);
    var el = h && document.getElementById(h);
    return (el && el.classList.contains('nodo')) ? el : $('#portada');
  }
  function marcar(el, estado) {
    if (!el) return;
    el.classList.toggle('sonando', estado === 'on');
    el.classList.toggle('pendiente', estado === 'pend');
  }
  function datosBox(box) {
    var au = $('audio[data-node-audio]', box);
    return { src: $('source', au).getAttribute('src'), loop: au.hasAttribute('data-loop') };
  }

  function sonar(src, loop) {
    modo = 'nodo';
    var destino = abs(src);
    /* mismo fondo que ya suena (p. ej. el acorde cálido): sigue sin cortar */
    var exacto = EXACTOS.test(destino);
    var nativo = exacto || volumenFijo;
    if (loop && sonandoMaster() && master.src === destino) { bucle = !nativo; master.loop = nativo; fundir(1, 400); return; }
    var arrancar = function () {
      cortarOtro(); quitarAviso(boxActual);
      bucle = !!loop && !nativo; master.loop = !!loop && nativo;
      master.src = destino; master.volume = 0; master.muted = silencio;
      var p = master.play();
      if (p && p.catch) p.catch(function (err) {
        if (err && err.name === 'NotSupportedError' && boxActual) mostrarErrorSonido(boxActual);
        else marcar(boxVisual, 'pend');
      });
      fundir(1, loop ? 700 : 60);
    };
    if (sonandoMaster()) fundir(0, 300, arrancar); else arrancar();
  }
  function parar() {
    cortarOtro();
    if (sonandoMaster()) fundir(0, 350, function () { master.pause(); });
  }
  /* fundido cruzado (potencia constante) entre el final y el comienzo del mismo fondo */
  function cruzar() {
    cruzando = true; clearInterval(fadeT);
    var sale = master, entra = otro, v0 = sale.volume || 1;
    entra.src = sale.src; entra.loop = false; entra.muted = silencio; entra.volume = 0;
    try { entra.currentTime = 0; } catch (e) {}
    var p = entra.play(); if (p && p.catch) p.catch(function () {});
    master = entra; otro = sale;
    var t0 = Date.now(); clearInterval(cruceT);
    cruceT = setInterval(function () {
      var k = Math.min(1, (Date.now() - t0) / (XF * 1000));
      entra.volume = Math.sin(k * Math.PI / 2) * v0;
      sale.volume = Math.cos(k * Math.PI / 2) * v0;
      if (k >= 1) { clearInterval(cruceT); sale.pause(); cruzando = false; }
    }, 30);
  }
  function cortarOtro() {
    clearInterval(cruceT); cruzando = false;
    try { otro.pause(); } catch (e) {}
  }

  function reproducirNodo() {
    var nodo = nodoActual();
    $$('video').forEach(function (v) { if (!nodo.contains(v)) v.pause(); });
    marcar(boxVisual, 'off'); boxActual = boxVisual = null;

    var video = $('video[data-autoplay]', nodo);
    if (video) { parar(); jugarVideo(video); return; }

    var box = $('[data-audio-box]', nodo);
    if (box) {
      boxActual = box; boxVisual = $('.visual', box) || box;
      reiniciarBarra(box);
      if (!desbloqueado) { marcar(boxVisual, 'pend'); return; }
      var d = datosBox(box);
      sonar(d.src, d.loop);
      return;
    }
    parar();
  }

  /* ---------- videos ---------- */
  function quitarBoton(v) { var f = v.closest('figure'); var b = f && $('.video-sonido', f); if (b) b.remove(); }
  function ponerBotonSonido(v) {
    var f = v.closest('figure');
    if (!f || $('.video-sonido', f) || silencio) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'video-sonido'; b.textContent = '🔊 Activar sonido';
    b.addEventListener('click', function () {
      delete v.dataset.mudoForzado; v.muted = false;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      b.remove();
    });
    f.insertBefore(b, f.firstChild);
  }
  function jugarMudo(v) {
    v.dataset.mudoForzado = '1'; v.muted = true;
    var p = v.play(); if (p && p.catch) p.catch(function () {});
    ponerBotonSonido(v);
  }
  function jugarVideo(v) {
    /* ya estaba sonando mudo por bloqueo: se le activa el sonido sin reiniciarlo */
    if (!v.paused && v.dataset.mudoForzado && desbloqueado && !silencio) {
      delete v.dataset.mudoForzado; v.muted = false; quitarBoton(v); return;
    }
    quitarBoton(v);
    try { v.currentTime = 0; } catch (e) {}
    if (!desbloqueado && !silencio) { jugarMudo(v); return; }
    delete v.dataset.mudoForzado;
    v.muted = silencio;
    var p = v.play();
    if (p && p.catch) p.catch(function () { if (nodoActual().contains(v)) jugarMudo(v); });
  }
  $$('video').forEach(function (v) {
    v.addEventListener('ended', function () {
      if (nodoActual().contains(v)) resaltarSiguiente();
      setTimeout(function () { if (v.ended) { try { v.load(); } catch (e) {} } }, 500);
    });
  });

  /* ---------- controles del sonido (▶/⏸, ↻, "Tocá para escuchar") ---------- */
  function reiniciarBarra(box) {
    var span = $('.aud-barra span', box); if (span) span.style.width = '0';
    pintarPlay();
  }
  function pintarPlay() {
    if (!boxActual) return;
    var bp = $('.aud-play', boxActual);
    var suena = modo === 'nodo' && sonandoMaster();
    if (bp) { bp.textContent = suena ? '⏸' : '▶'; bp.setAttribute('aria-label', suena ? 'Pausar el sonido' : 'Reproducir el sonido'); }
    if (suena) marcar(boxVisual, 'on');
    else if (boxVisual && !boxVisual.classList.contains('pendiente')) marcar(boxVisual, 'off');
  }
  reproductores.forEach(function (a) {
    a.addEventListener('play', function () { if (a === master) pintarPlay(); });
    a.addEventListener('pause', function () { if (a === master) pintarPlay(); });
    a.addEventListener('timeupdate', function () { if (a === master) alAvanzar(); });
    a.addEventListener('ended', function () { if (a === master) alTerminar(); });
    a.addEventListener('waiting', function () { if (a === master && boxActual && modo === 'nodo') boxActual.classList.add('cargando'); });
    ['playing', 'pause', 'canplaythrough', 'emptied'].forEach(function (ev) {
      a.addEventListener(ev, function () { if (a === master && boxActual) boxActual.classList.remove('cargando'); });
    });
    a.addEventListener('error', function () {
      if (a !== master || modo !== 'nodo' || !boxActual || !a.src || a.src === SIL || a.src === location.href) return;
      mostrarErrorSonido(boxActual);
    });
  });
  /* si un archivo no carga (conexión, archivo mal subido), se avisa con claridad y se ofrece reintentar */
  function quitarAviso(box) { var e = box && $('.aviso-error', box); if (e) e.remove(); }
  function mostrarErrorSonido(box) {
    box.classList.remove('cargando');
    marcar($('.visual', box) || box, 'off');
    try { master.pause(); } catch (e) {}
    var bp = $('.aud-play', box); if (bp) { bp.textContent = '▶'; bp.setAttribute('aria-label', 'Reproducir el sonido'); }
    if ($('.aviso-error', box)) return;
    var p = document.createElement('p');
    p.className = 'aviso-error'; p.setAttribute('role', 'alert');
    p.textContent = 'No se pudo cargar este sonido. Revisá tu conexión y probá de nuevo.';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = '↻ Reintentar';
    b.addEventListener('click', function () {
      quitarAviso(box); var d = datosBox(box);
      boxActual = box; boxVisual = $('.visual', box) || box;
      sonar(d.src + (d.src.indexOf('?') < 0 ? '?r=' : '&r=') + Date.now(), d.loop);
    });
    p.appendChild(b);
    var aud = $('.aud', box); (aud || box).insertAdjacentElement('afterend', p);
  }
  function mostrarErrorVideo(v) {
    var f = v.closest('figure'); if (!f || $('.aviso-error', f)) return;
    quitarBoton(v);
    var p = document.createElement('p');
    p.className = 'aviso-error'; p.setAttribute('role', 'alert');
    p.textContent = 'No se pudo cargar este video. Revisá tu conexión y probá de nuevo.';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = '↻ Reintentar';
    b.addEventListener('click', function () { p.remove(); try { v.load(); } catch (e) {} jugarVideo(v); });
    p.appendChild(b);
    v.insertAdjacentElement('afterend', p);
  }
  $$('video source').forEach(function (s) {
    s.addEventListener('error', function () { if (nodoActual().contains(s)) mostrarErrorVideo(s.parentNode); });
  });
  function alAvanzar() {
    if (modo !== 'nodo' || !master.duration || master.src === SIL) return;
    if (bucle && !cruzando && !master.paused && master.duration > XF * 2 && master.duration - master.currentTime < XF + 0.3) cruzar();
    if (!boxActual) return;
    var span = $('.aud-barra span', boxActual);
    if (span) span.style.width = (100 * master.currentTime / master.duration) + '%';
  }
  function alTerminar() {
    if (modo === 'clip') { terminarClip(); return; }
    if (bucle) { try { master.currentTime = 0; } catch (e) {} master.play().catch(function () {}); return; }
    pintarPlay();
    resaltarSiguiente();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.aud-play, .aud-replay, .tocar');
    if (!b) return;
    var box = b.closest('[data-audio-box]'); if (!box) return;
    /* el mismo clic acaba de desbloquear y ya arrancó el sonido: no lo pausamos */
    if (Date.now() - desbloqueadoEn < 400 && !b.classList.contains('aud-replay')) return;
    if (b.classList.contains('tocar') && silencio) { silencio = false; store.set('silencio', '0'); pintarSon(); }
    var d = datosBox(box);
    if (modo !== 'nodo' || master.src !== abs(d.src) || master.src === SIL) {
      boxActual = box; boxVisual = $('.visual', box) || box;
      marcar(boxVisual, 'off'); sonar(d.src, d.loop); return;
    }
    marcar(boxVisual, 'off');
    if (b.classList.contains('aud-replay')) { master.currentTime = 0; master.volume = 1; master.play().catch(function () {}); }
    else if (master.paused) { master.volume = 1; master.play().catch(function () {}); }
    else { cortarOtro(); master.pause(); }
  });

  /* ---------- al terminar la pieza principal, se destaca "Continuar" ---------- */
  function resaltarSiguiente() {
    var sig = $$('.acciones a.btn:not(.btn-sec)', nodoActual()).filter(visible)[0];
    if (sig) sig.classList.add('listo');
  }

  /* ==========================================================
     CAMBIO DE PANTALLA
     ========================================================== */
  function precargar(nodo) {
    $$('.acciones a[href^="#"]', nodo).filter(visible).forEach(function (a) {
      var d = document.getElementById(a.getAttribute('href').slice(1));
      var v = d && $('video[data-autoplay]', d);
      if (v && v.preload !== 'auto') { v.preload = 'auto'; try { v.load(); } catch (e) {} }
    });
  }
  function centrarPanos(nodo) {
    $$('.panor-vista', nodo).forEach(function (v) {
      if (v.dataset.centrado) return;
      requestAnimationFrame(function () {
        if (v.scrollWidth > v.clientWidth) { v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; v.dataset.centrado = '1'; }
      });
    });
  }
  function alCambiarRuta() {
    if (capT) {   // se navegó antes de que terminara la pantalla de etapa: se cierra ya
      clearTimeout(capT); capT = null; capFin = null;
      cap.classList.remove('visible');
      setTimeout(function () { if (!capT) cap.hidden = true; }, 600);
    }
    cerrarModal(false);
    cortarAdelanto();
    cancelarClip();
    $$('.acciones .listo').forEach(function (a) { a.classList.remove('listo'); });
    var raiz = document.documentElement, sb = raiz.style.scrollBehavior;
    raiz.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); raiz.style.scrollBehavior = sb;
    var nodo = nodoActual();
    var h1t = $('h1', nodo);
    document.title = nodo.id === 'portada' ? 'El eco del pregón · Narrativa interactiva' : (h1t ? h1t.textContent + ' · ' : '') + 'El eco del pregón';
    /* al entrar a una etapa nueva del día, primero su pantalla de título */
    if (/^nodo\d/.test(nodo.id)) guardado.set('ultima', nodo.id);
    if (nodo.id === 'mapa') {
      var vh = $('.volver-historia', nodo), ult = guardado.get('ultima');   /* (los finales descubiertos no se borran al volver a jugar) */
      if (vh) { vh.setAttribute('href', '#' + (ult || 'nodo01')); vh.textContent = ult ? '← Volver a la escena' : 'Empezar la historia →'; }
      var mm = $('.media-mapa', nodo);   // en celular arranca mostrando la Etapa 1 (arriba a la derecha)
      if (mm) requestAnimationFrame(function () { if (mm.scrollWidth > mm.clientWidth) mm.scrollLeft = mm.scrollWidth; });
    }
    var et = etapaDe(nodo);
    var nuevaEtapa = et && et !== etapaPrevia && /^nodo(01|09|17)$/.test(nodo.id);
    etapaPrevia = et;
    if (nuevaEtapa) {
      parar(); $$('video').forEach(function (v) { v.pause(); });
      mostrarCapitulo(et, function () { if (nodoActual() === nodo) { reproducirNodo(); alEntrar(nodo); } });
    } else { reproducirNodo(); alEntrar(nodo); }
    centrarPanos(nodo);
    precargar(nodo);
    var fin = nodo.id.match(/^nodo25([abc])$/);
    if (fin) { var fs = guardado.get('finales') || ''; if (fs.indexOf(fin[1]) < 0) guardado.set('finales', fs + fin[1]); }
    if (nodo.id === 'nodo26') { dibujarTarjeta(); pintarFinales(); }
    /* el foco pasa al título de la nueva pantalla (teclado y lectores de pantalla) */
    var h1 = $('h1', nodo);
    if (h1 && location.hash) { h1.setAttribute('tabindex', '-1'); try { h1.focus({ preventScroll: true }); } catch (e) {} }
  }
  window.addEventListener('hashchange', alCambiarRuta);

  function pintarFinales() {
    var fs = guardado.get('finales') || '', n = 0;
    $$('.finales-lista li').forEach(function (li) {
      var ok = fs.indexOf(li.dataset.final) >= 0; if (ok) n++;
      li.classList.toggle('descubierto', ok);
      li.setAttribute('aria-label', ok ? 'Descubierto: ' + $('.fin-nombre', li).textContent : 'Final por descubrir');
    });
    var c = $('#finales-n'); if (c) c.textContent = n;
    var pista = $('#finales-pista');
    if (pista && n === 3) pista.textContent = '¡Descubriste los tres finales! Escuchaste todas las voces posibles de Valentina.';
  }

  /* ---------- etapas del día ---------- */
  var CAPS = {
    manana:   ['Etapa 1 · 6:00', 'La mañana', 'La intimidad y la memoria', '#7FA6BF'],
    mediodia: ['Etapa 2 · 12:00', 'El mediodía', 'El ritmo de la calle', '#E5C158'],
    tarde:    ['Etapa 3 · 18:00', 'La tarde', 'La voz y el encuentro', '#C9704A']
  };
  function etapaDe(n) {
    var e = ['manana', 'mediodia', 'tarde'].filter(function (c) { return n.classList.contains(c); })[0];
    return e || null;
  }
  var etapaPrevia = null, capT = null, capFin = null, cap = $('#capitulo');
  function mostrarCapitulo(et, luego) {
    var c = CAPS[et];
    cap.style.setProperty('--cap-color', c[3]);
    $('.cap-etapa', cap).textContent = c[0];
    $('.cap-titulo', cap).textContent = c[1];
    $('.cap-sub', cap).textContent = c[2];
    cap.hidden = false;
    requestAnimationFrame(function () { requestAnimationFrame(function () { cap.classList.add('visible'); }); });
    capFin = function () {
      if (!capT) return;
      clearTimeout(capT); capT = null; capFin = null;
      cap.classList.remove('visible');
      setTimeout(function () { if (!capT) cap.hidden = true; }, 600);
      luego();
    };
    capT = setTimeout(capFin, 2600);
  }
  cap.addEventListener('click', function () { if (capFin) capFin(); });

  /* ---------- lo que pasa al entrar a ciertos nodos ---------- */
  var respT = null;
  function alEntrar(nodo) {
    clearInterval(respT);
    if (nodo.id === 'nodo02') {
      var puntos = $$('.resp-puntos i', nodo), cuenta = $('#resp-cuenta'), t0 = Date.now();
      puntos.forEach(function (p) { p.classList.remove('hecho'); });
      cuenta.textContent = 'Respiración 1 de 3';
      respT = setInterval(function () {
        if (nodoActual() !== nodo) { clearInterval(respT); return; }
        var n = Math.floor((Date.now() - t0) / 8000);
        puntos.forEach(function (p, i) { p.classList.toggle('hecho', i < n); });
        if (n >= 3) { cuenta.textContent = 'Listo. Valentina ya puede salir.'; resaltarSiguiente(); clearInterval(respT); }
        else cuenta.textContent = 'Respiración ' + (n + 1) + ' de 3';
      }, 400);
    }
  }

  /* ---------- un sonido suave confirma cada elección ---------- */
  var actx = null;
  var NOTAS = { mem: [523.25, 659.25], pal: [587.33, 783.99], rit: [659.25, 987.77], act: [523.25, 783.99] };
  function campanita(grupo) {
    if (silencio) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime;
      (NOTAS[grupo] || NOTAS.mem).forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain(), t0 = t + i * 0.09;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.07, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t0 + 1);
      });
    } catch (e) {}
  }

  /* ---------- teclado: ← → para volver y avanzar ---------- */
  document.addEventListener('keydown', function (e) {
    if (capFin && !cap.hidden) { if (e.key !== 'Tab') { e.preventDefault(); capFin(); } return; }
    if (e.key === 'Escape') { cerrarModal(true); return; }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t.closest && (t.closest('textarea, input[type=text], input[type=radio], .panor-vista, video') || !modal.hidden)) return;
    var nodo = nodoActual();
    if (nodo.id === 'portada') return;
    var sel = e.key === 'ArrowRight' ? '.acciones a.btn:not(.btn-sec)' : '.acciones a.btn-sec';
    var cand = $$(sel, nodo).filter(visible);
    if (cand.length) { e.preventDefault(); location.hash = cand[0].getAttribute('href'); }
  });
  /* tras elegir una opción se suelta el foco, para poder seguir con las flechas */
  var porPuntero = false;
  document.addEventListener('pointerdown', function (e) { porPuntero = !!(e.target.closest && e.target.closest('label.opt')); }, true);
  document.addEventListener('keydown', function () { porPuntero = false; }, true);
  function guardarElecciones() {
    var el = {}; $$('.opcion:checked').forEach(function (i) { el[i.name] = i.id; });
    guardado.set('elecciones', JSON.stringify(el));
  }
  document.addEventListener('change', function (e) {
    if (!e.target.matches('.opcion')) return;
    campanita(e.target.name);
    guardarElecciones();
    if (porPuntero) e.target.blur();   // así las flechas ← → siguen navegando
  });

  /* ---------- volver a jugar: borra las elecciones ---------- */
  document.addEventListener('click', function (e) {
    if (!(e.target.closest && e.target.closest('[data-reset]'))) return;
    $$('.opcion').forEach(function (i) { i.checked = false; });
    guardado.borrar();
    reiniciarEnsamble();
    var ta = $('#tarjeta-texto'); if (ta) ta.value = '';
    var dl = $('#tarjeta-descargar'), sh = $('#tarjeta-compartir');
    if (dl) dl.hidden = true; if (sh) sh.hidden = true;
  });

  /* ==========================================================
     PANORÁMICAS (deslizar, flechas, arrastrar con el mouse)
     ========================================================== */
  $$('.media-pano').forEach(function (box) {
    var v = $('.panor-vista', box);
    var paso = function () { return Math.max(200, v.clientWidth * 0.6); };
    $('.izq', box).addEventListener('click', function () { v.scrollBy({ left: -paso(), behavior: 'smooth' }); });
    $('.der', box).addEventListener('click', function () { v.scrollBy({ left: paso(), behavior: 'smooth' }); });
    v.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { v.scrollBy({ left: -120 }); e.preventDefault(); }
      if (e.key === 'ArrowRight') { v.scrollBy({ left: 120 }); e.preventDefault(); }
    });
    var abajo = false, x0 = 0, s0 = 0, movio = false;
    v.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.punto')) return;
      abajo = true; movio = false; x0 = e.clientX; s0 = v.scrollLeft; e.preventDefault();
    });
    window.addEventListener('pointermove', function (e) {
      if (!abajo) return;
      var dx = e.clientX - x0; if (Math.abs(dx) > 4) movio = true;
      v.scrollLeft = s0 - dx;
    });
    window.addEventListener('pointerup', function () { abajo = false; });
    $$('.punto', box).forEach(function (p) {
      p.addEventListener('toggle', function () {
        if (p.open) $$('.punto', box).forEach(function (o) { if (o !== p) o.open = false; });
      });
    });
  });
  /* tocar fuera de un punto lo cierra */
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.punto')) return;
    $$('.punto[open]').forEach(function (p) { p.open = false; });
  });

  /* ==========================================================
     PORTADA: mapa con adelanto sonoro de cada etapa
     ========================================================== */
  var tactil = window.matchMedia('(hover: none)').matches;
  var tPrev = null, zonaAct = null;
  var info = $('#etapa-activa');
  function adelanto(z) {
    if (zonaAct === z) return;
    cortarAdelanto();
    zonaAct = z; z.classList.add('activa');
    var aviso = (!desbloqueado && !silencio) ? ' · (tocá «Activar sonido» para escuchar el adelanto)' : '';
    if (info) info.textContent = (z.dataset.nombre || '') + aviso;
    if (!desbloqueado || silencio) return;
    cortarOtro();
    if (sonandoMaster()) fundir(0, 250, function () { master.pause(); });
    prev.src = z.dataset.audio; prev.volume = 0; prev.currentTime = 0;
    var p = prev.play(); if (p && p.catch) p.catch(function () {});
    var t0 = Date.now(); clearInterval(tPrev);
    tPrev = setInterval(function () {
      var s = (Date.now() - t0) / 1000;
      prev.volume = Math.max(0, Math.min(1, s < 0.4 ? s / 0.4 : s > 4.4 ? (5 - s) / 0.6 : 1)) * 0.9;
      if (s >= 5) cortarAdelanto();
    }, 50);
  }
  function cortarAdelanto() {
    clearInterval(tPrev); try { prev.pause(); } catch (e) {}
    if (zonaAct) { zonaAct.classList.remove('activa'); zonaAct = null; }
    if (info) info.textContent = '';
  }
  $$('.zona').forEach(function (z) {
    z.addEventListener('mouseenter', function () { if (!tactil) adelanto(z); });
    z.addEventListener('mouseleave', function () { if (!tactil) cortarAdelanto(); });
    z.addEventListener('focus', function () { adelanto(z); });
    z.addEventListener('blur', cortarAdelanto);
    z.addEventListener('click', function (e) {
      /* en pantallas táctiles: primer toque = adelanto, segundo toque = entrar */
      if (tactil && zonaAct !== z) { e.preventDefault(); adelanto(z); }
      else cortarAdelanto();
    });
  });

  /* ==========================================================
     ENSAMBLE DEL PREGÓN (nodo 22)
     ========================================================== */
  var CLIPS = {
    'mem-abuela': 'canto-abuela.mp3', 'mem-barrio': 'canto-barrio.mp3',
    'rit-metal': 'canto-metal.mp3', 'rit-eco': 'canto-eco.mp3',
    'act-cercana': 'canto-cercana.mp3', 'act-festiva': 'canto-festiva.mp3'
  };
  var CLIP_BASE = { mem: 'canto-abuela.mp3', rit: 'canto-metal.mp3', act: 'canto-cercana.mp3' };
  var TXT = {
    'mem-abuela': 'la paciencia de su abuela', 'mem-barrio': 'el silencio del barrio',
    'rit-metal': 'el golpe metálico', 'rit-eco': 'el eco largo',
    'act-cercana': 'una voz cercana', 'act-festiva': 'una voz festiva'
  };
  function val(grupo) { var r = $('input[name="' + grupo + '"]:checked'); return r ? r.id : ''; }
  var VER = (document.querySelector('meta[name=version]') || {}).content;
  function clipDe(k) { var s = CLIPS[val(k)] || CLIP_BASE[k]; return VER ? s + '?v=' + VER : s; }

  var ensRes = $('#ens-resultado'), listas = {}, clipT = null, clipFin = null;
  var ENS_INICIO = 'Tocá cada pieza: suena y se suma al pregón.';
  function textoEns() {
    var partes = [];
    if (listas.mem) partes.push(TXT[val('mem')] || 'un recuerdo');
    if (listas.rit) partes.push(TXT[val('rit')] || 'un ritmo');
    if (listas.act) partes.push(TXT[val('act')] || 'una actitud');
    if (!partes.length) return ENS_INICIO;
    return 'Su pregón lleva ' + partes.join(', ').replace(/, ([^,]*)$/, ' y $1') + '.';
  }
  function sumarPieza(k) {
    listas[k] = true;
    var b = $('[data-pieza="' + k + '"]'); if (!b) return;
    b.classList.add('lista');
    $('[data-slot="' + k + '"]', b).textContent = TXT[val(k)] || '(sin elegir: se suma igual)';
    if (ensRes) ensRes.textContent = textoEns();
  }
  function iluminar(k) {
    $$('.ens-pieza').forEach(function (b) { b.classList.toggle('sonando-pieza', b.dataset.pieza === k); });
  }
  function terminarClip() {
    clearTimeout(clipT); clipT = null;
    var f = clipFin; clipFin = null;
    if (f) f();
  }
  function tocarClip(src, maxSeg, fin) {
    clearTimeout(clipT); clearInterval(fadeT); clipFin = fin; modo = 'clip';
    var arrancar = function () {
      cortarOtro(); bucle = false;
      master.loop = false; master.src = abs(src); master.volume = 1; master.muted = silencio;
      var p = master.play(); if (p && p.catch) p.catch(function () {});
      clipT = setTimeout(function () { fundir(0, 400, function () { master.pause(); terminarClip(); }); }, maxSeg * 1000);
    };
    if (sonandoMaster()) fundir(0, 150, arrancar); else arrancar();
  }
  function cancelarClip() {
    clearTimeout(clipT); clipT = null; clipFin = null; iluminar(null);
  }
  function volverAlFondo() {
    iluminar(null);
    if (nodoActual().id === 'nodo22') reproducirNodo(); else modo = 'nodo';
  }
  $$('.ens-pieza').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.pieza;
      sumarPieza(k); iluminar(k);
      if (silencio) { iluminar(null); return; }
      tocarClip(clipDe(k), 7, volverAlFondo);
    });
  });
  var todo = $('#ens-todo');
  if (todo) todo.addEventListener('click', function () {
    var cola = ['mem', 'rit', 'act'];
    cola.forEach(sumarPieza);
    if (silencio) return;
    var i = 0;
    (function siguiente() {
      if (i >= cola.length) { volverAlFondo(); return; }
      var k = cola[i++]; iluminar(k);
      tocarClip(clipDe(k), 7, siguiente);
    })();
  });
  function reiniciarEnsamble() {
    listas = {};
    $$('.ens-pieza').forEach(function (b) {
      b.classList.remove('lista', 'sonando-pieza');
      $('[data-slot]', b).textContent = 'Tocá para sumar';
    });
    if (ensRes) ensRes.textContent = ENS_INICIO;
  }

  /* ==========================================================
     TARJETA COMPARTIBLE (nodo 26)
     ========================================================== */
  var cv = $('#tarjeta-canvas'), dibujarTarjeta = function () {};
  if (cv) {
    var ctx = cv.getContext('2d');
    var ta = $('#tarjeta-texto'), dl = $('#tarjeta-descargar'), sh = $('#tarjeta-compartir');
    var LINEAS = {
      'mem-abuela': 'Como me enseñó mi abuela, mango fresquito, de la mata a su mano.',
      'mem-barrio': 'Desde mi barrio, donde amanece con niebla, le traigo mango fresquito.',
      'rit-metal': '¡Mango, mango, mango fresco, ya!',
      'rit-eco': 'Maaango… fresqui-iito… que se acaba el día.',
      'act-cercana': 'Venga, que este se lo guardé a usted.',
      'act-festiva': '¡Lleve, lleve, que hoy está de fiesta el mango!'
    };
    var PALABRA = { 'pal-ternura': 'Ternura', 'pal-orgullo': 'Orgullo', 'pal-alegria': 'Alegría', 'pal-valentia': 'Valentía' };

    var lineas = function (txt, ancho) {
      var out = [], lin = '';
      txt.split(/\s+/).forEach(function (p) {
        var t2 = lin ? lin + ' ' + p : p;
        if (ctx.measureText(t2).width > ancho && lin) { out.push(lin); lin = p; } else lin = t2;
      });
      if (lin) out.push(lin);
      return out;
    };
    dibujarTarjeta = function () {
      var g = ctx.createLinearGradient(0, 0, 0, 1350);
      g.addColorStop(0, '#E5C158'); g.addColorStop(1, '#C9704A');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
      ctx.fillStyle = '#3A2535'; ctx.fillRect(60, 60, 960, 1230);
      ctx.fillStyle = '#FDFBF7'; ctx.fillRect(80, 80, 920, 1190);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#3A2535';
      ctx.font = '700 40px Montserrat, sans-serif'; ctx.fillText('MI PRIMER PREGÓN', 540, 190);
      ctx.fillStyle = '#E5C158'; ctx.fillRect(440, 222, 200, 6);

      /* el texto se achica hasta entrar en el recuadro (de 270 a 980 px de alto) */
      var txt = '“' + ((ta.value || '').trim() || 'Acá va tu pregón…') + '”';
      var tam = 96, ls;
      do { ctx.font = '700 ' + tam + 'px Caveat, cursive'; ls = lineas(txt, 800); tam -= 4; }
      while (ls.length * tam * 1.18 > 680 && tam > 40);
      tam += 4;
      var lh = tam * 1.18, y = 270 + (710 - ls.length * lh) / 2 + tam;
      ctx.fillStyle = '#222222';
      ls.forEach(function (l, i) { ctx.fillText(l, 540, y + i * lh); });

      var pal = PALABRA[val('pal')];
      if (pal) {
        ctx.font = '600 36px Montserrat, sans-serif'; ctx.fillStyle = '#1E4D6B';
        ctx.fillText('EL CORAZÓN DE MI PREGÓN: ' + pal.toUpperCase(), 540, 1050);
      }
      ctx.fillStyle = '#3A2535'; ctx.font = '700 72px Caveat, cursive'; ctx.fillText('El eco del pregón', 540, 1160);
      ctx.font = '600 32px Montserrat, sans-serif'; ctx.fillText('@eco.del.pregon · #MiPrimerPregón', 540, 1222);
    };
    var archivo = null, prepT = null;
    var prepararArchivo = function () {
      clearTimeout(prepT);
      prepT = setTimeout(function () {
        if (!cv.toBlob) return;
        cv.toBlob(function (blob) { if (blob && window.File) archivo = new File([blob], 'mi-primer-pregon.png', { type: 'image/png' }); }, 'image/png');
      }, 250);
    };
    var mostrarBotones = function () {
      prepararArchivo();
      dl.hidden = false;
      if (navigator.canShare && window.File) {
        try { if (navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })) sh.hidden = false; } catch (e) {}
      }
    };
    $('#tarjeta-crear').addEventListener('click', function () { dibujarTarjeta(); mostrarBotones(); });
    $('#tarjeta-valentina').addEventListener('click', function () {
      var BASE = { mem: 'Mango fresquito, como se vendía en mi barrio.', rit: '¡Mango, mango fresco!', act: 'Venga, que hoy se lo traje a usted.' };
      var t = ['mem', 'rit', 'act'].map(function (k) { return LINEAS[val(k)] || BASE[k]; }).join(' ');
      ta.value = t.slice(0, 220);
      dibujarTarjeta(); mostrarBotones();
    });
    ta.addEventListener('input', function () { dibujarTarjeta(); mostrarBotones(); });
    /* la imagen se genera recién al descargar (no en cada tecla) */
    dl.addEventListener('click', function () { try { dl.href = cv.toDataURL('image/png'); } catch (e) {} });
    sh.addEventListener('click', function () {
      var compartir = function (f) {
        navigator.share({ files: [f], title: 'Mi primer pregón', text: '#MiPrimerPregón @eco.del.pregon' }).catch(function () {});
      };
      if (archivo) { compartir(archivo); return; }   // ya preparado: se comparte en el mismo toque
      cv.toBlob(function (blob) { if (blob) compartir(new File([blob], 'mi-primer-pregon.png', { type: 'image/png' })); }, 'image/png');
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(dibujarTarjeta); else dibujarTarjeta();
  }

  /* ==========================================================
     MAPA "ESTÁS AQUÍ" (ventana)
     ========================================================== */
  var modal = $('#modal-mapa'), volverFoco = null;
  var NP = { 1: 'a', 2: 'a', 3: 'b', 4: 'c', 5: 'c', 6: 'c', 7: 'c', 8: 'd', 9: 'e', 10: 'e', 11: 'f', 12: 'f', 13: 'f', 14: 'g', 15: 'g', 16: 'g', 17: 'h', 18: 'i', 19: 'i', 20: 'i', 21: 'j', 23: 'j', 22: 'k', 24: 'k', 25: 'k', 26: 'l', 27: 'l' };
  var PP = { a: [82.0, 12.3, 16.1, 6.1], b: [69.3, 25.9, 8.5, 4.0], c: [84.3, 31.6, 13.8, 6.1], d: [85.7, 44.3, 11.8, 4.4], e: [61.2, 48.2, 14.1, 6.3], f: [66.5, 56.9, 15.7, 6.2], g: [71.5, 65.4, 17.5, 6.2], h: [3.8, 45.6, 18.4, 7.1], i: [20.3, 55.6, 15.3, 7.2], j: [4.0, 90.3, 14.0, 6.0], k: [20.6, 90.3, 15.3, 6.0], l: [86.3, 89.3, 10.5, 6.2] };
  function abrirModal(origen) {
    volverFoco = origen || document.activeElement;
    var n = parseInt((location.hash.match(/nodo(\d+)/) || [])[1], 10);
    var pin = $('#pin'), donde = $('#donde');
    var z = NP[n] && PP[NP[n]];
    if (z) {
      pin.hidden = false;
      pin.style.left = z[0] + '%'; pin.style.top = z[1] + '%'; pin.style.width = z[2] + '%'; pin.style.height = z[3] + '%';
      var h1 = $('h1', nodoActual());
      donde.textContent = 'Estás aquí: ' + (h1 ? h1.textContent : 'escena ' + n);
    } else { pin.hidden = true; donde.textContent = 'Recorrido completo de la jornada.'; }
    var NOM = { mem: 'Memoria', pal: 'Corazón', rit: 'Ritmo', act: 'Actitud' };
    var TX = { 'mem-abuela': 'la abuela', 'mem-barrio': 'el barrio', 'pal-ternura': 'ternura', 'pal-orgullo': 'orgullo', 'pal-alegria': 'alegría', 'pal-valentia': 'valentía', 'rit-metal': 'golpe metálico', 'rit-eco': 'eco largo', 'act-cercana': 'cercana', 'act-festiva': 'festiva' };
    var me = $('#mis-elecciones');
    if (me) {
      me.innerHTML = '';
      me.appendChild(document.createTextNode('Tus elecciones: '));
      ['mem', 'pal', 'rit', 'act'].forEach(function (g, i) {
        var b = document.createElement('b'); b.textContent = NOM[g] + ' '; me.appendChild(b);
        var v = val(g), s = document.createElement('span');
        s.textContent = v ? TX[v] : 'todavía no'; if (!v) s.className = 'falta';
        me.appendChild(s); if (i < 3) me.appendChild(document.createTextNode(' · '));
      });
    }
    modal.hidden = false;
    document.body.classList.add('modal-abierto');
    $('#cerrar-mapa').focus();
    var sc = $('#modal-scroll'), img = $('img', sc);
    var centrar = function () {
      if (!z) return;
      if (sc.scrollWidth > sc.clientWidth) sc.scrollLeft = ((z[0] + z[2] / 2) / 100) * sc.scrollWidth - sc.clientWidth / 2;
      if (sc.scrollHeight > sc.clientHeight) sc.scrollTop = ((z[1] + z[3] / 2) / 100) * sc.scrollHeight - sc.clientHeight / 2;
    };
    requestAnimationFrame(centrar);
    /* la imagen del mapa carga al abrir la ventana: al terminar, se vuelve a centrar en "Estás aquí" */
    if (img && !img.complete) img.addEventListener('load', function () { requestAnimationFrame(centrar); }, { once: true });
  }
  function cerrarModal(devolverFoco) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-abierto');
    if (devolverFoco && volverFoco && volverFoco.focus) volverFoco.focus();
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.btn-mapa');
    if (a) { e.preventDefault(); abrirModal(a); return; }
    if (e.target === modal) cerrarModal(true);
  });
  $('#cerrar-mapa').addEventListener('click', function () { cerrarModal(true); });
  /* el foco no se escapa de la ventana mientras está abierta */
  modal.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var f = $$('a[href], button', modal).filter(visible);
    if (!f.length) return;
    var primero = f[0], ultimo = f[f.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  });

  /* ==========================================================
     RESPALDO PARA NAVEGADORES SIN :has()  (anteriores a 2023)
     ========================================================== */
  var tieneHas = false;
  try { tieneHas = CSS.supports('selector(:has(*))'); } catch (e) {}
  if (/[?&]sinhas/.test(location.search)) tieneHas = false;   // para probar el respaldo
  function chk(id) { var i = document.getElementById(id); return !!(i && i.checked); }
  function hay(g) { return !!$('input[name="' + g + '"]:checked'); }
  var REGLAS = [
    ['.si-abuela', 'revert', function () { return chk('mem-abuela'); }], ['.si-barrio', 'revert', function () { return chk('mem-barrio'); }],
    ['.si-metal', 'revert', function () { return chk('rit-metal'); }], ['.si-eco', 'revert', function () { return chk('rit-eco'); }],
    ['.si-cercana', 'revert', function () { return chk('act-cercana'); }], ['.si-festiva', 'revert', function () { return chk('act-festiva'); }],
    ['.si-ternura', 'revert', function () { return chk('pal-ternura'); }], ['.si-orgullo', 'revert', function () { return chk('pal-orgullo'); }],
    ['.si-alegria', 'revert', function () { return chk('pal-alegria'); }], ['.si-valentia', 'revert', function () { return chk('pal-valentia'); }],
    ['.si-ninguna', 'revert', function () { return !hay('pal'); }],
    ['.si-sin-mem', 'revert', function () { return !hay('mem'); }], ['.si-sin-rit', 'revert', function () { return !hay('rit'); }],
    ['.si-sin-act', 'revert', function () { return !hay('act'); }],
    ['.si-salto', 'block', function () { return !hay('mem') || !hay('rit') || !hay('act'); }],
    ['.c-abuela', 'inline-flex', function () { return chk('mem-abuela'); }], ['.c-barrio', 'inline-flex', function () { return chk('mem-barrio'); }],
    ['.c-metal', 'inline-flex', function () { return chk('rit-metal'); }], ['.c-eco', 'inline-flex', function () { return chk('rit-eco'); }],
    ['.c-cercana', 'inline-flex', function () { return chk('act-cercana'); }], ['.c-festiva', 'inline-flex', function () { return chk('act-festiva'); }],
    ['.c-pal', 'inline-flex', function () { return hay('pal'); }],
    ['.c-sin-mem', 'inline-flex', function () { return !hay('mem'); }], ['.c-sin-rit', 'inline-flex', function () { return !hay('rit'); }],
    ['.c-sin-act', 'inline-flex', function () { return !hay('act'); }],
    ['.c-fa', 'inline-flex', function () { return chk('act-cercana'); }],
    ['.c-fb', 'inline-flex', function () { return chk('act-festiva') && chk('rit-metal'); }],
    ['.c-fc', 'inline-flex', function () { return chk('act-festiva') && chk('rit-eco'); }],
    ['.c-fx', 'inline-flex', function () { return !(chk('act-cercana') || (chk('act-festiva') && hay('rit'))); }],
    ['#pista-mem', 'revert', function () { return !hay('mem'); }], ['#pista-rit', 'revert', function () { return !hay('rit'); }],
    ['#pista-act', 'revert', function () { return !hay('act'); }], ['#pista-pal', 'revert', function () { return !hay('pal'); }]
  ];
  function aplicarReglas() {
    if (tieneHas) return;
    REGLAS.forEach(function (r) {
      var ver = r[2]();
      $$(r[0]).forEach(function (el) { el.style.setProperty('display', ver ? r[1] : 'none', 'important'); });
    });
    document.body.classList.toggle('en-portada', nodoActual().id === 'portada');
  }
  if (!tieneHas) {
    document.documentElement.classList.add('no-has');
    document.addEventListener('change', aplicarReglas);
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-reset]')) setTimeout(aplicarReglas, 0); });
    window.addEventListener('hashchange', aplicarReglas);
    aplicarReglas();
  }

  /* ==========================================================
     INICIO
     ========================================================== */
  pintarSon();
  /* recuperar el avance guardado en este navegador */
  (function () {
    var el = {}; try { el = JSON.parse(guardado.get('elecciones') || '{}') || {}; } catch (e) {}
    /* si la vez anterior terminó la historia y vuelve a la portada, empieza de cero */
    if (/^nodo2[67]$/.test(guardado.get('ultima') || '') && !location.hash) { guardado.borrar(); el = {}; }
    Object.keys(el).forEach(function (g) { var i = document.getElementById(el[g]); if (i && i.name === g) i.checked = true; });
    if (!tieneHas) aplicarReglas();
    var ult = guardado.get('ultima'), re = $('#retomar');
    var n = ult && parseInt((ult.match(/nodo(\d+)/) || [])[1], 10);
    if (re && n && n > 1 && n < 27) {
      re.setAttribute('href', '#' + ult);
      re.textContent = '↻ Continuar en la escena ' + n;
      re.hidden = false;
    }
  })();
  /* solo para pruebas: index.html?debug */
  if (/[?&]debug/.test(location.search)) window.ecoDebug = function () {
    return { src: master.src.split('/').pop(), t: master.currentTime, vol: master.volume, pausado: master.paused,
             otro: { src: otro.src.split('/').pop(), t: otro.currentTime, vol: otro.volume, pausado: otro.paused }, bucle: bucle, cruzando: cruzando, modo: modo };
  };
  window.addEventListener('load', function () {
    var mp = $('#mapa-portada');
    if (mp && mp.scrollWidth > mp.clientWidth) mp.scrollLeft = mp.scrollWidth - mp.clientWidth;
    var nodo = nodoActual();
    etapaPrevia = etapaDe(nodo);
    reproducirNodo(); alEntrar(nodo); centrarPanos(nodo); precargar(nodo);
    if (nodo.id === 'nodo26') pintarFinales();
  });
})();
