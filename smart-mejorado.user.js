// ==UserScript==
// @name         Smart – UI mejorada
// @namespace    alexmonroy.smart
// @version      0.28.3
// @description  Salta directo a Programación, filtra clases pendientes y moderniza el estilo
// @match        https://schoolpack.smart.edu.co/*
// @updateURL    https://raw.githubusercontent.com/AlexWebpuro/Mask-Smart-Academy/main/smart-mejorado.user.js
// @downloadURL  https://raw.githubusercontent.com/AlexWebpuro/Mask-Smart-Academy/main/smart-mejorado.user.js
// @run-at       document-start
// @grant        none
// ==/UserScript==

/* ================= Viewport para celular (lo antes posible) =================
   Smart no trae <meta name="viewport">. Si se agrega después de que la página ya se pintó,
   Firefox Android se queda con un zoom raro (2×–6×). Por eso el script corre en document-start:
   la etiqueta se pone apenas exista <head>, y el resto espera a DOMContentLoaded. */
(function () {
  'use strict';
  if (window.top !== window) return; // en los iframes no aplica
  const poner = () => {
    if (!document.head || document.querySelector('meta[name="viewport"]')) return !!document.head;
    const mv = document.createElement('meta');
    mv.name = 'viewport';
    mv.content = 'width=device-width, initial-scale=1';
    document.head.appendChild(mv);
    console.log('[Smart UI] viewport puesto', document.readyState, 'hijos de <head>:', document.head.children.length);
    return true;
  };
  if (!poner()) {
    const obs = new MutationObserver(() => { if (poner()) obs.disconnect(); });
    obs.observe(document.documentElement || document, { childList: true, subtree: true });
  }
})();

/* ================= HTML seguro =================
   Todo HTML que armamos pasa por smxHTML(): se interpreta con DOMParser (los <script> no corren)
   y reemplaza el contenido del elemento. Cualquier texto que venga de Smart o de localStorage
   (nombres, sedes, clases…) va escapado con smxEsc() antes de entrar a una plantilla. */
function smxEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function smxNodos(html) {
  const doc = new DOMParser().parseFromString('<!DOCTYPE html><body>' + html, 'text/html');
  return [...doc.body.childNodes];
}
function smxHTML(el, html) { if (el) el.replaceChildren(...smxNodos(html)); }
function smxHTMLAlFinal(el, html) { if (el) el.append(...smxNodos(html)); }

/* ================= Red de seguridad =================
   Somos un experimento: si algo de la UI mejorada falla, se avisa en la ventana principal
   y se ofrece volver a la versión normal de Smart (smxUiOff = '1' + recargar). */
function smxFallo(motivo, err) {
  console.error('[Smart UI] fallo:', motivo, err || '');
  let top;
  try { top = window.top.document; } catch (e) { top = document; }
  if (!top.body || top.getElementById('smxFallo')) return;
  const caja = top.createElement('div');
  caja.id = 'smxFallo';
  caja.setAttribute('role', 'alert');
  smxHTML(caja, '<b>Algo no salió bien con el modo Turbo.</b>' +
    '<span>Puedes seguir en el modo clásico de Smart; todo funciona igual.</span>' +
    '<div><button type="button" data-a="normal">Cambiar a modo clásico</button>' +
    '<button type="button" data-a="cerrar">Seguir aquí</button></div>');
  Object.assign(caja.style, {
    position: 'fixed', left: '12px', right: '12px', bottom: '64px', zIndex: 100001, maxWidth: '460px',
    margin: '0 auto', background: '#fff', color: '#1f2937', borderLeft: '5px solid #c8161d',
    borderRadius: '14px', padding: '14px 16px', boxShadow: '0 10px 30px rgba(0,0,0,.25)',
    font: '14px/1.4 system-ui, sans-serif', display: 'flex', flexDirection: 'column', gap: '6px'
  });
  caja.querySelectorAll('button').forEach(b => Object.assign(b.style, {
    border: 'none', borderRadius: '10px', padding: '9px 14px', marginRight: '8px', marginTop: '4px',
    font: '600 14px system-ui, sans-serif', cursor: 'pointer',
    background: b.dataset.a === 'normal' ? '#c8161d' : '#ebe6e0', color: b.dataset.a === 'normal' ? '#fff' : '#1f2937'
  }));
  caja.addEventListener('click', e => {
    const a = e.target.dataset && e.target.dataset.a;
    if (a === 'cerrar') caja.remove();
    if (a === 'normal') {
      try { localStorage.setItem('smxUiOff', '1'); } catch (er) {}
      try { window.top.location.reload(); } catch (er) { location.reload(); }
    }
  });
  top.body.appendChild(caja);
}
// Envuelve una función para que, si falla, salga el aviso en vez de dejar la pantalla rota
function smxSeguro(fn, motivo) {
  return function () {
    try { return fn.apply(this, arguments); } catch (e) { smxFallo(motivo || 'error', e); }
  };
}

function smxPrincipal() {
  'use strict';

  /* ================= Detección de páginas ================= */
  const gen = document.querySelector('meta[name="generator"]');
  if (!gen || !/genexus/i.test(gen.content)) return;

  const textoPagina = (document.body && document.body.textContent) || '';
  const esSmart = !!document.querySelector('img[src*="Encabezado.jpg"], img[src*="bt_logoBajadaInteriores"]');
  // La ventana "Programar clases" es una página aparte (va dentro de un marco)
  const esPopupProgramar = /Estado de las clases/i.test(textoPagina);
  // La ventana "Selección de clases" (sede, día y hora) — wv0614a
  const esPopupSeleccion = !!document.getElementById('vREGCONREG') && !!document.querySelector('select#vDIA');
  // La ventana "Información" (msje.aspx) que Smart abre al iniciar sesión: un aviso con una imagen
  const esPopupInfo = /msje\.aspx/i.test(location.pathname) ||
    (!!document.querySelector('iframe[name="EMBPAGE1"]') && /informaci/i.test(document.title));
  if (!esSmart && !esPopupProgramar && !esPopupSeleccion && !esPopupInfo) return;

  /* ================= Interruptor: UI mejorada ON / OFF ================= */
  // Se guarda en localStorage, así aplica a todas las páginas y ventanas de Smart.
  const UI_OFF = (() => { try { return localStorage.getItem('smxUiOff') === '1'; } catch (e) { return false; } })();

  // Enlace de aportes "Tanquéame la moto" (tipo "cómprame un café").
  // Vacío = no se muestra. Ej.: 'https://buymeacoffee.com/tu-usuario'
  const TANQUEO_URL = '';

  if (window.top === window) {
    const pintarInterruptor = () => {
      const caja = document.createElement('div');
      caja.id = 'smxModo';
      Object.assign(caja.style, {
        position: 'fixed', bottom: '12px', left: '12px', zIndex: 100000,
        display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', maxWidth: 'calc(100vw - 24px)'
      });
      const pill = {
        border: 'none', padding: '8px 14px', borderRadius: '999px', cursor: 'pointer', textDecoration: 'none',
        font: '600 12px system-ui, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,.25)'
      };
      // Un solo interruptor, tipo switch: se nota si el modo Turbo está prendido o apagado
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'smxInterruptor';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!UI_OFF));
      b.title = UI_OFF ? 'Prender el modo Turbo' : 'Apagar el modo Turbo (ver Smart como siempre)';
      smxHTML(b, `<span style="font-size:14px">${UI_OFF ? '🐢' : '⚡'}</span>` +
        `<span style="display:flex;flex-direction:column;line-height:1.15;text-align:left">` +
          `<b style="font-size:12px">Modo Turbo</b>` +
          `<small style="font-size:11px;font-weight:600;opacity:.85">${UI_OFF ? 'Apagado · versión clásica' : 'Encendido'}</small></span>` +
        `<span aria-hidden="true" style="position:relative;flex:none;width:38px;height:22px;border-radius:999px;` +
          `background:${UI_OFF ? '#d1d5db' : '#34c759'};transition:background .2s">` +
          `<span style="position:absolute;top:3px;left:${UI_OFF ? '3px' : '19px'};width:16px;height:16px;border-radius:50%;` +
          `background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3)"></span></span>`);
      Object.assign(b.style, pill, {
        display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 10px 7px 12px',
        background: UI_OFF ? '#fff' : '#1f2937', color: UI_OFF ? '#374151' : '#fff',
        border: UI_OFF ? '2px solid #d1d5db' : '2px solid #1f2937'
      });
      b.addEventListener('click', () => {
        try {
          if (UI_OFF) localStorage.removeItem('smxUiOff');
          else localStorage.setItem('smxUiOff', '1');
        } catch (e) {}
        location.reload();
      });
      caja.appendChild(b);
      if (TANQUEO_URL) {
        const a = document.createElement('a');
        a.id = 'smxTanqueo';
        a.href = TANQUEO_URL; a.target = '_blank'; a.rel = 'noopener';
        a.textContent = '⛽ Tanquéame la moto';
        a.title = 'Si te sirvió, invítame la gasolina';
        Object.assign(a.style, pill, { background: '#ffdd00', color: '#1f2937' });
        caja.appendChild(a);
      }
      document.body.appendChild(caja);

      // Celular: el switch va centrado abajo, más grande, y sigue a la parte visible de la pantalla.
      // Con el modo clásico Smart mide ~1000 px y Firefox aleja la página (zoom ~0.38): sin esto
      // el switch se encogía en una esquina y "desaparecía". Compensamos con 1/zoom.
      const vv = window.visualViewport;
      if (vv && Math.min(screen.width, screen.height) <= 760) {
        Object.assign(caja.style, { left: '0', top: '0', bottom: 'auto', transformOrigin: '50% 100%',
          maxWidth: 'none', flexWrap: 'nowrap', justifyContent: 'center' });
        const ubicar = () => {
          caja.style.transform = `translate(${vv.offsetLeft + vv.width / 2}px, ${vv.offsetTop + vv.height - 16 / vv.scale}px)` +
            ` translate(-50%, -100%) scale(${1.25 / vv.scale})`;
        };
        ubicar();
        vv.addEventListener('resize', ubicar);
        vv.addEventListener('scroll', ubicar);
      } else {
        // Computador: arriba a la derecha, más grande. Apagado = botón rojo que invita a prenderlo.
        Object.assign(caja.style, { top: '16px', right: '20px', left: 'auto', bottom: 'auto' });
        Object.assign(b.style, { transform: 'scale(1.2)', transformOrigin: 'top right', padding: '8px 12px 8px 14px' });
        if (UI_OFF) {
          Object.assign(b.style, { background: '#c8161d', color: '#fff', border: '2px solid #c8161d',
            boxShadow: '0 6px 20px rgba(200,22,29,.35)', animation: 'smxLlamar 2.4s ease-in-out 3' });
          b.querySelector('small').textContent = 'Apagado · clic para activar';
        } else {
          b.style.boxShadow = '0 6px 20px rgba(17,24,39,.3)';
        }
        const st = document.createElement('style');
        st.textContent = `@keyframes smxLlamar { 0%,100% { box-shadow: 0 6px 20px rgba(200,22,29,.35); }
            50% { box-shadow: 0 0 0 8px rgba(200,22,29,.18), 0 6px 20px rgba(200,22,29,.35); } }
          /* con una ventana de Smart abierta, el switch no tapa su ✕ */
          body:has(.gx-popup) #smxModo { display: none !important; }
          #smxInterruptor:hover { filter: brightness(1.08); }
          /* ventana angosta: arriba están los íconos de inicio y salir → el switch baja */
          @media (max-width: 899px) { #smxModo { top: auto !important; bottom: 16px !important; } }`;
        document.head.appendChild(st);
      }
    };
    if (document.body) pintarInterruptor();
    else document.addEventListener('DOMContentLoaded', pintarInterruptor);
  }

  if (UI_OFF) { console.log('[Smart UI] desactivada (modo original)'); return; }

  const esMenu = !!document.getElementById('IMAGE18') && /men/i.test(document.title);
  const tituloProg = document.getElementById('TEXTBLOCK17');
  const esProgramacion = !!tituloProg && /programaci/i.test(tituloProg.textContent);

  const ROJO = '#c8161d';
  const FUENTE = `'Poppins', system-ui, "Segoe UI", Roboto, sans-serif`;

  console.log('[Smart UI] activo v' + (typeof GM_info !== 'undefined' ? GM_info.script.version : '?'), location.href, { esMenu, esProgramacion, esPopupProgramar, esPopupSeleccion });

  /* ================= Utilidades ================= */
  function cuandoEsteListo(fn, intentos = 0) {
    const listo = window.gx && document.body &&
      getComputedStyle(document.body).opacity !== '0';
    if (listo || intentos > 100) return smxSeguro(fn, 'al pintar la pantalla')();
    setTimeout(() => cuandoEsteListo(fn, intentos + 1), 100);
  }

  function insertarCSS(css) {
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  // Antes era una etiqueta visible en cada pantalla; confundía junto al interruptor. Ahora solo consola.
  function marcaActiva(texto) { console.log('[Smart UI]', texto); }

  // Idioma de un plan a partir de su código o descripción ("INGA2C1", "ING-A2, B1…", "FRA-A1…").
  // No dependemos de un texto fijo: se miran las primeras letras. Si no lo conocemos, se usa el prefijo.
  const IDIOMAS = {
    ING: 'Inglés', ENG: 'Inglés', FRA: 'Francés', FRE: 'Francés', ALE: 'Alemán', ALM: 'Alemán', GER: 'Alemán',
    ITA: 'Italiano', POR: 'Portugués', ESP: 'Español', SPA: 'Español', MAN: 'Mandarín', CHI: 'Mandarín',
    JAP: 'Japonés', COR: 'Coreano'
  };
  function idiomaDe(...textos) {
    for (const t of textos) {
      const pre = ((t || '').toUpperCase().match(/[A-ZÁÉÍÓÚÑ]{3}/) || [])[0];
      if (pre && IDIOMAS[pre]) return IDIOMAS[pre];
    }
    const pre = ((textos.find(Boolean) || '').toUpperCase().match(/[A-Z]{3}/) || [])[0];
    return pre ? pre.charAt(0) + pre.slice(1).toLowerCase() : 'Idioma';
  }

  // Quiz / examen / test del plan ("QUIZ UNITS 7*8 - A2", "EXAMEN FINAL…"). Se muestran distinto
  // a las clases y se programan en la opción "PROGRAMAR EXÁMENES/QUIZZES/TEST" de Selección de clases.
  const ES_QUIZ = t => /\b(QUIZ(ZES)?|EX[AÁ]MEN(ES)?|EXAM|TEST|EVALUACI[OÓ]N)\b/i.test(t || '');
  const tipoExamen = t => /QUIZ/i.test(t || '') ? 'quiz' : 'examen';
  const SEDE_EXAMENES = /EX[AÁ]MEN|QUIZ/i;
  // Cuántas clases faltan antes del examen: las pendientes que van antes en el plan
  // más las programadas (aún no tomadas) que también van antes. Sin repetir.
  function clasesAntesDe(ex, pendNros, programadas) {
    const nros = new Set((pendNros || []).filter(n => n < ex.nro));
    (programadas || []).forEach(p => { if (p.nro && p.nro < ex.nro && !p.examen) nros.add(p.nro); });
    return nros.size;
  }
  const ICO_QUIZ = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 12l2 2 4-4"/></svg>';
  const textoFaltan = n => n === 0 ? 'Es lo siguiente en tu plan' : n === 1 ? 'Falta 1 clase' : `Faltan ${n} clases`;

  const FUENTE_CSS = `@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');`;

  /* ================= Sedes: ciudad y dirección =================
     Clave = nombre de la sede como lo escribe Smart (sin tildes, en mayúsculas).
     DIRECCIONES: llénalas a medida que las confirmemos (dirección exacta + ciudad). Mientras falte,
     se muestra la ciudad y el mapa busca "Smart Academia de Idiomas <sede>, <ciudad>".
     No adivinamos direcciones: una dirección equivocada manda al estudiante a otro lado. */
  const SEDES_DIR = {
    // 'FIESTA SUBA': 'Centro Comercial Fiesta Suba, Av. Calle 145 # 103B-90',   ← ejemplo de formato, sin confirmar
  };
  const SEDES_CIUDAD = (() => {
    const c = {};
    const poner = (ciudad, lista) => lista.forEach(n => { c[n] = ciudad; });
    poner('Bogotá', ['CHAPINERO', 'CHAPINERO B', 'MODELIA', 'MODELIA B', 'CEDRITOS', 'CENTRO INTERNACIONAL',
      'PLAZA DE LAS AMERICAS', 'CENTRO MAYOR', 'FIESTA SUBA', 'FIESTA SUBA 2', 'UNICENTRO DE OCCIDENTE',
      'UNICENTRO DE OCCIDENTE 2', 'MADELENA', 'MADELENA 2', 'RESTREPO', 'MULTIPLAZA', 'PLAZA CENTRAL', 'MALL PLAZA',
      'PALATINO', 'NUESTRO BOGOTA', 'SAN MARTIN', 'CALASANZ', 'SANTAFE', 'HAYUELOS', 'KENNEDY', 'SUBA AL PASO',
      'TUNAL', 'PASEO VILLA DEL RIO', 'BOSA', 'FONTIBON']);
    poner('Chía', ['CHIA', 'FONTANAR']);
    poner('Cajicá', ['CAJICA']);
    poner('Soacha', ['SOACHA', 'SOACHA B']);
    poner('Mosquera', ['MOSQUERA']);
    poner('Medellín', ['CENTRO MEDELLIN', 'POBLADO', 'SANTAFE MEDELLIN', 'LA CENTRAL MEDELLIN', 'LAURELES', 'ARKADIA']);
    poner('Bello', ['BELLO', 'NIQUIA TIERRAGRO', 'PLAZA FABRICATO']);
    poner('Itagüí', ['ITAGUI']);
    poner('Envigado', ['ENVIGADO']);
    poner('Sabaneta', ['MAYORCA']);
    poner('Rionegro', ['RIONEGRO']);
    poner('Bucaramanga', ['CABECERA']);
    poner('Floridablanca', ['FLORIDABLANCA']);
    poner('Piedecuesta', ['PIEDECUESTA']);
    poner('Ibagué', ['IBAGUE']);
    poner('Cali', ['CALI COSMOCENTRO']);
    poner('Villavicencio', ['VILLAVICENCIO']);
    poner('Manizales', ['MANIZALES']);
    poner('Pereira', ['PEREIRA']);
    poner('Armenia', ['ARMENIA']);
    poner('Barranquilla', ['ALEGRA BARRANQUILLA']);
    return c;
  })();
  const claveSede = n => (n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const ciudadSede = n => SEDES_CIUDAD[claveSede(n)] || '';
  const dirSede = n => SEDES_DIR[claveSede(n)] || '';
  // Lo que se le pasa a Maps / Waze / calendario
  const destinoSede = n => {
    const dir = dirSede(n), ciudad = ciudadSede(n);
    if (dir) return ciudad ? `${dir}, ${ciudad}` : dir;
    return `Smart Academia de Idiomas ${n || ''}${ciudad ? ', ' + ciudad : ''}`.trim();
  };
  const mapaSede = n => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(destinoSede(n));

  /* ================= Enlaces externos: siempre en una ventana nueva =================
     Maps, Waze, Google Calendar o cualquier sitio fuera de Smart se abre aparte, para no sacar al
     estudiante de su sesión (en las ventanas de Smart, que son iframes, salir es perder el paso).
     Aplica a enlaces nuestros y de Smart. Las descargas (.ics) no se tocan. */
  const esExterno = a => {
    if (!a || !a.href || a.hasAttribute('download')) return false;
    let u; try { u = new URL(a.href, location.href); } catch (e) { return false; }
    return /^https?:$/.test(u.protocol) && u.origin !== location.origin;
  };
  // En el clic (fase de captura, en window: antes que Smart o cualquier otro manejador) abrimos el
  // enlace externo en una pestaña nueva nosotros mismos. Si el navegador bloquea la ventana, se deja
  // seguir el clic normal, ya con target=_blank.
  window.addEventListener('click', e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;   // el usuario ya eligió cómo abrirlo
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || !esExterno(a)) return;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    const w = window.open(a.href, '_blank');
    if (w) {
      try { w.opener = null; } catch (er) {}
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  /* ================= Reglas de la academia =================
     - No abre domingos ni festivos (Colombia).
     - No se pueden programar clases los sábados desde las 4:00 p. m. ni los domingos.
     La hora es la del celular/PC (en Colombia = hora de Bogotá).
     Para las pruebas se puede fijar la hora con window.smxAhora = 'AAAA-MM-DDTHH:MM'. */
  const ahora = () => (window.smxAhora ? new Date(window.smxAhora) : new Date());
  const claveFecha = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const _festivos = {};
  function festivosCO(y) {
    if (_festivos[y]) return _festivos[y];
    const f = new Set();
    const dia = (m, d) => new Date(y, m - 1, d);
    const mas = (fecha, n) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + n);
    const lunes = fecha => mas(fecha, (8 - fecha.getDay()) % 7); // Ley Emiliani: se corre al lunes
    // Domingo de Pascua (algoritmo anónimo gregoriano)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 19 * l) / 433);
    const pascua = new Date(y, Math.floor((h + l - 7 * m + 90) / 25) - 1, (h + l - 7 * m + 33 * Math.floor((h + l - 7 * m + 90) / 25) + 19) % 32);
    [dia(1, 1), dia(5, 1), dia(7, 20), dia(8, 7), dia(12, 8), dia(12, 25)].forEach(x => f.add(claveFecha(x)));
    [dia(1, 6), dia(3, 19), dia(6, 29), dia(8, 15), dia(10, 12), dia(11, 1), dia(11, 11)].forEach(x => f.add(claveFecha(lunes(x))));
    [-3, -2].forEach(n => f.add(claveFecha(mas(pascua, n))));            // Jueves y Viernes Santo
    [39, 60, 68].forEach(n => f.add(claveFecha(lunes(mas(pascua, n))))); // Ascensión, Corpus Christi, Sagrado Corazón
    return (_festivos[y] = f);
  }
  const esFestivo = d => festivosCO(d.getFullYear()).has(claveFecha(d));
  // null si la academia abre ese día; si no, el motivo
  const diaCerrado = d => d.getDay() === 0 ? 'Domingo' : esFestivo(d) ? 'Festivo' : null;
  // ¿Se puede programar en este momento?
  const programacionCerrada = (n = ahora()) => n.getDay() === 0 || (n.getDay() === 6 && n.getHours() >= 16);

  // Avisos jerárquicos (título + explicación) y barra superior con "cerrar" para las ventanas
  const CSS_COMUN = `
    .smx-aviso { display: flex; gap: 12px; align-items: flex-start; border-radius: 16px; padding: 14px 16px;
      margin: 0 0 14px; background: #fff7e6; border: 1px solid #f5d9a8; color: #5c3d00; }
    .smx-aviso[hidden] { display: none; }
    .smx-aviso .ico { font-size: 20px; line-height: 1.2; flex: none; }
    .smx-aviso b { display: block; font-size: 15px; font-weight: 700; margin-bottom: 2px; }
    .smx-aviso p { margin: 0; font-size: 13px; line-height: 1.45; }
    .smx-aviso p b { display: inline; font-size: inherit; margin: 0; }   /* negrita dentro del texto, no título */
    .smx-aviso.alto { background: #fdecec; border-color: #f3b8bb; color: #7a0d12; }
    .smx-bar { position: sticky; top: 0; z-index: 60; display: flex; align-items: center; justify-content: space-between;
      gap: 10px; background: #f5f2ee; padding: 10px 14px; margin: 0 0 4px; border-bottom: 1px solid #ece7e1; }
    .smx-bar span { font-size: 16px; font-weight: 700; color: #1f2937; }
    .smx-bar button { flex: none; width: 40px; height: 40px; border-radius: 50%; border: none; cursor: pointer;
      background: #ebe6e0; color: #1f2937; font-size: 20px; line-height: 1; }
    .smx-bar button:hover { background: #ddd6ce; }
    body { padding-bottom: 72px !important; } /* que el botón flotante no tape nada */
    /* Esqueletos: bloques con brillo mientras Smart recarga (se ve vivo, no roto) */
    .smx-skels { display: flex; flex-direction: column; gap: 8px; }
    .smx-skel { height: 58px; border-radius: 14px; background: linear-gradient(90deg, #efebe6 25%, #f8f5f1 50%, #efebe6 75%);
      background-size: 200% 100%; animation: smxBrillo 1.1s ease-in-out infinite; }
    .smx-skel.bajo { height: 52px; }
    @keyframes smxBrillo { from { background-position: 100% 0; } to { background-position: -100% 0; } }
    .smx-skel-txt { font-size: 13px; color: #6b7280; margin-top: 4px; }
  `;
  const esqueletos = (n, texto, bajo) =>
    '<div class="smx-skels" aria-busy="true">' +
    Array.from({ length: n }, () => `<div class="smx-skel${bajo ? ' bajo' : ''}"></div>`).join('') +
    (texto ? `<div class="smx-skel-txt">${texto}</div>` : '') + '</div>';
  // Avisar a la ventana principal que esta ventana de Smart ya está lista (quita la pantalla de carga)
  const avisarListo = () => { try { window.top.smxModalListo && window.top.smxModalListo(); } catch (e) {} };
  const avisarCargando = (texto, ms) => { try { window.top.smxLoaderModal && window.top.smxLoaderModal(texto, ms); } catch (e) {} };
  const avisoHTML = (id, clase, ico, titulo, texto) =>
    `<div class="smx-aviso ${clase}" id="${id}" role="status"><span class="ico">${ico}</span><div><b>${smxEsc(titulo)}</b><p>${texto}</p></div></div>`;
  const AVISO_CERRADO = ['🕓', 'Ahora no se pueden programar clases',
    'Los sábados desde las 4:00 p. m. y los domingos Smart no recibe programaciones. Podrás programar desde el lunes.'];
  // Barra con título y ✕ que presiona el "Regresar" original de Smart
  function barraCerrar(titulo, btnRegresar, clic) {
    const bar = document.createElement('div');
    bar.className = 'smx-bar';
    smxHTML(bar, `<span>${smxEsc(titulo)}</span><button type="button" aria-label="Cerrar" title="Cerrar">✕</button>`);
    bar.querySelector('button').addEventListener('click', () => {
      if (btnRegresar) clic(btnRegresar); else smxFallo('no encontré el botón Regresar');
    });
    return bar;
  }

  /* ================= Celular: adaptación a pantallas pequeñas ================= */
  // 1) Que el navegador use el ancho real del teléfono (Smart no trae esta etiqueta)
  if (!document.querySelector('meta[name="viewport"]')) {
    const mv = document.createElement('meta');
    mv.name = 'viewport';
    mv.content = 'width=device-width, initial-scale=1';
    document.head.appendChild(mv);
  }
  // 2) Estilos que solo aplican en pantallas angostas
  insertarCSS(`
    @media (max-width: 760px) {
      /* overflow-x:hidden volvía a <body> un contenedor con scroll propio y alto fijo: cortaba el final.
         clip evita el scroll de lado sin crear ese contenedor. */
      html, body { overflow-x: clip !important; overflow-y: visible !important; height: auto !important;
        min-height: 100%; max-width: 100vw; }
      .smx-badge { display: none !important; }

      /* Página de Programación */
      #TABLE1, #TABLE2, #TABLE5, #W0030TABLE1, #W0030TABLE2 {
        width: 100% !important; max-width: 100% !important; height: auto !important;
      }
      #TABLE1 { margin-top: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
      #IMAGE1 { width: 100% !important; height: auto !important; max-height: none !important; }
      #TEXTBLOCK17 { font-size: 16px !important; }
      #TABLE5 td { padding: 8px 12px !important; }
      #TABLE5 img { width: 30px !important; height: auto !important; }
      td[style*="width:650px"], td[style*="width:150px"] { width: auto !important; }
      .smx-prog-btn { width: 100%; justify-content: center; }

      /* Ventana "Programar clases": botones en varias filas */
      #TABLE3:has(#vTPEAPROBO), #TABLE3:has(#vTPEAPROBO) > tbody,
      #TABLE3:has(#vTPEAPROBO) tr, #TABLE3:has(#vTPEAPROBO) td { display: block !important; width: 100% !important; }
      #TABLE3:has(#vTPEAPROBO) input[type="button"] { padding: 10px 14px !important; margin: 0 6px 6px 0 !important; }
      /* Las tablas de Smart traen width:800px; sin table-layout:fixed no bajan del ancho mínimo del contenido */
      #TABLE1:has(#vTPEAPROBO), #TABLE2:has(#vTPEAPROBO), #TABLE3:has(#vTPEAPROBO) {
        width: 100% !important; max-width: 100% !important; height: auto !important; table-layout: fixed;
      }
      .smx-select { max-width: 100% !important; box-sizing: border-box; }

      /* Tarjetas */
      .smx-card { padding: 16px !important; border-radius: 14px !important; max-width: 100% !important; }
      .smx-title { font-size: 16px !important; }
      .smx-select { font-size: 15px !important; padding: 12px 14px !important; }

      /* Ventana "Selección de clases" */
      .smx-cuerpo { padding: 8px 8px 0 !important; }
      .smx-day { flex: 1 1 0; width: auto !important; min-width: 76px; }
      .smx-hours { grid-template-columns: repeat(2, 1fr) !important; }
      .smx-hour { padding: 10px 12px !important; }
      .smx-sum { grid-template-columns: 1fr 1fr !important; }
    }
  `);
  // 3) Ventanas emergentes de Smart a pantalla completa en el celular
  if (window.top === window) {
    const fijar = (el, props) => Object.entries(props).forEach(([k, v]) => el.style.setProperty(k, v, 'important'));
    const ajustarPopups = () => {
      const movil = window.innerWidth <= 760;
      // Estructura real (vista en Firefox Android):
      // body > div#gxp0_b.gx-popup (absolute, left/top en línea)
      //          > div#gxp0_t.gx-popup-header + div#gxp0_c.gx-popup-content > iframe#gxp0_ifrm
      //          + div#gxp0_rs.gx-popup-resize
      document.querySelectorAll('iframe[id^="gxp"]').forEach(ifr => {
        const borde = ifr.closest('.gx-popup');
        const contenido = ifr.closest('.gx-popup-content') || ifr.parentElement;
        if (!borde) return;
        if (movil) fijar(borde, {
          position: 'fixed', left: '0', top: '0', right: '0', bottom: '0',
          width: '100%', height: '100%', 'max-width': '100%', 'max-height': '100%',
          margin: '0', transform: 'none', 'border-radius': '0', 'box-sizing': 'border-box',
          display: 'flex', 'flex-direction': 'column', 'box-shadow': 'none'
        });
        // PC: ventana grande, centrada, con bordes redondeados (Smart la dejaba angosta)
        else fijar(borde, {
          position: 'fixed', left: '50%', top: '4vh', right: 'auto', bottom: 'auto',
          width: 'min(1120px, 94vw)', height: '92vh', 'max-width': '94vw', 'max-height': '92vh',
          margin: '0', transform: 'translateX(-50%)', 'border-radius': '20px', 'box-sizing': 'border-box',
          display: 'flex', 'flex-direction': 'column', overflow: 'hidden', background: '#f5f2ee',
          'box-shadow': '0 30px 80px rgba(17,24,39,.35)', border: 'none', padding: '0'
        });
        fijar(contenido, {
          position: 'relative', left: '0', top: '0', width: '100%', height: 'auto',
          flex: '1 1 auto', 'min-height': '0'
        });
        fijar(ifr, { width: '100%', height: '100%', display: 'block', border: '0' });
        const rs = borde.querySelector('.gx-popup-resize');
        if (rs) fijar(rs, { display: 'none' });
        // El encabezado de Smart sobra: cada ventana trae nuestra barra con ✕ para cerrar
        const cab = borde.querySelector('.gx-popup-header');
        if (cab) fijar(cab, { display: 'none' });
      });
    };
    let pend = false;
    const programar = () => { if (pend) return; pend = true; setTimeout(() => { pend = false; ajustarPopups(); }, 150); };
    new MutationObserver(programar).observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('resize', programar);
  }

  /* ================= Pantalla de carga de las ventanas de Smart =================
     Entre el toque y que la ventana quede pintada pueden pasar 1–3 s: mostramos un loader
     encima. Lo quita la propia ventana (smxModalListo) o, como plan B, un tiempo máximo. */
  if (window.top === window) {
    insertarCSS(`
      .smx-mload { position: fixed; inset: 0; z-index: 99990; display: flex; flex-direction: column; align-items: center;
        justify-content: center; gap: 16px; background: rgba(245,242,238,.97); text-align: center; padding: 24px;
        font-family: 'Poppins', system-ui, sans-serif; transition: opacity .2s; }
      .smx-mload[hidden] { display: none; }
      .smx-mload .smx-spin2 { width: 44px; height: 44px; border-radius: 50%; border: 4px solid #e7e1da; border-top-color: ${ROJO};
        animation: smxGira2 .8s linear infinite; }
      .smx-mload p { margin: 0; font-size: 16px; font-weight: 600; color: #1f2937; }
      .smx-mload small { font-size: 13px; color: #6b7280; }
      @keyframes smxGira2 { to { transform: rotate(360deg); } }
    `);
    let caja = null, tMax = null, tLoad = null, hablo = false;
    const ocultar = () => { clearTimeout(tMax); clearTimeout(tLoad); if (caja) caja.hidden = true; };
    window.smxModalListo = () => { hablo = true; setTimeout(ocultar, 120); };
    window.smxLoaderModal = (texto, ms = 15000) => {
      if (document.body.classList.contains('smx-cargando')) return; // la carga automática ya tiene su pantalla
      if (!caja) {
        caja = document.createElement('div');
        caja.className = 'smx-mload';
        caja.setAttribute('role', 'status');
        smxHTML(caja, '<div class="smx-spin2"></div><p></p><small>Un momento, por favor.</small>');
        document.body.appendChild(caja);
      }
      caja.querySelector('p').textContent = texto || 'Cargando…';
      caja.hidden = false;
      hablo = false;
      clearTimeout(tMax);
      tMax = setTimeout(ocultar, ms);
    };
    // Cada ventana nueva de Smart: mostrar el loader hasta que avise que está lista
    const vistos = new WeakSet();
    const revisar = () => {
      const ifrs = [...document.querySelectorAll('iframe[id^="gxp"]')];
      ifrs.forEach(f => {
        if (vistos.has(f)) return;
        vistos.add(f);
        if (!caja || caja.hidden) window.smxLoaderModal('Cargando…');
        f.addEventListener('load', () => {
          // Plan B: si la ventana no es de las nuestras (no avisa), quitamos el loader poco después
          clearTimeout(tLoad);
          tLoad = setTimeout(() => { if (!hablo) ocultar(); }, 3500);
        });
      });
      if (!ifrs.length && caja && !caja.hidden && !document.querySelector('.gx-popup')) ocultar();
    };
    let pr = false;
    new MutationObserver(() => { if (pr) return; pr = true; setTimeout(() => { pr = false; revisar(); }, 60); })
      .observe(document.body, { childList: true, subtree: true });
  }

  /* ================= Clase programada: cómo llegar + calendario ================= */
  // La ventana "Selección de clases" guarda la reserva en localStorage ('smxReserva').
  // Si salió bien, la ventana principal muestra este panel.
  if (window.top === window) {
    const pad = n => String(n).padStart(2, '0');
    // Bogotá es UTC-5 todo el año (sin horario de verano)
    const aUTC = (fecha, hhmm) => {
      const [y, m, d] = fecha.split('-').map(Number), [H, M] = hhmm.split(':').map(Number);
      const t = new Date(Date.UTC(y, m - 1, d, H + 5, M));
      return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00Z`;
    };
    const h12 = h => { const [H, M] = h.split(':').map(Number); return `${((H + 11) % 12) + 1}:${pad(M)} ${H >= 12 ? 'p. m.' : 'a. m.'}`; };
    const MES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    const DIA = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

    window.smxMostrarReserva = function () {
      let r; try { r = JSON.parse(localStorage.getItem('smxReserva') || 'null'); } catch (e) {}
      if (!r || r.estado !== 'ok' || r.mostrada || Date.now() - r.ts > 15 * 60000) return;
      r.mostrada = true; try { localStorage.setItem('smxReserva', JSON.stringify(r)); } catch (e) {}
      if (document.getElementById('smxReservaPanel')) return;

      const idiomaR = r.idioma || 'Idioma';
      const titulo = `${idiomaR} · ${r.clase || 'Clase'} (Smart)`;
      const destino = r.dir || `Smart Academia de Idiomas ${r.sede}`;
      const enc = encodeURIComponent;
      const [y, m, d] = r.fecha.split('-').map(Number);
      const f = new Date(y, m - 1, d);
      const fechaTxt = `${DIA[f.getDay()]} ${d} de ${MES[m - 1]}`;
      const ini = aUTC(r.fecha, r.ini), fin = aUTC(r.fecha, r.fin);
      const detalle = `Clase en Smart ${r.sede}. ${fechaTxt}, ${h12(r.ini)} a ${h12(r.fin)}.`;

      const gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
        `&text=${enc(titulo)}&dates=${ini}/${fin}&details=${enc(detalle)}&location=${enc(r.online ? 'En línea' : destino)}`;
      const ics = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smart UI//ES', 'BEGIN:VEVENT',
        `UID:smx-${r.ts}@smart-ui`, `DTSTAMP:${aUTC(new Date().toISOString().slice(0, 10), '00:00')}`,
        `DTSTART:${ini}`, `DTEND:${fin}`, `SUMMARY:${titulo}`, `DESCRIPTION:${detalle}`,
        `LOCATION:${r.online ? 'En línea' : destino.replace(/,/g, '\\,')}`,
        'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:Clase de ${idiomaR.toLowerCase()} en 1 hora`, 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR'
      ].join('\r\n');
      const icsUrl = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${enc(destino)}`;
      const waze = `https://waze.com/ul?q=${enc(destino)}&navigate=yes`;

      insertarCSS(`
        #smxReservaPanel { position: fixed; inset: 0; z-index: 100001; background: rgba(17,24,39,.45);
          display: flex; align-items: center; justify-content: center; padding: 16px; font-family: ${FUENTE} !important; }
        #smxReservaPanel * { font-family: ${FUENTE} !important; box-sizing: border-box; }
        .smx-rp { background: #fff; border-radius: 20px; padding: 24px; width: min(440px, 100%); box-shadow: 0 20px 50px rgba(0,0,0,.25); }
        .smx-rp-ok { width: 48px; height: 48px; border-radius: 50%; background: #e7f4ec; color: #2f7d5b;
          display: flex; align-items: center; justify-content: center; font-size: 26px; margin-bottom: 10px; }
        .smx-rp h3 { margin: 0 0 4px; font-size: 20px; color: #1f2937; }
        .smx-rp p { margin: 0 0 16px; color: #4b5563; font-size: 14px; line-height: 1.5; }
        .smx-rp-sec { font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; margin: 14px 0 8px; }
        .smx-rp-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .smx-rp a, .smx-rp button { display: flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none;
          border-radius: 12px; padding: 11px 10px; font-size: 14px; font-weight: 600; cursor: pointer; border: 1px solid #e5e7eb;
          background: #fff; color: #1f2937; }
        .smx-rp a:hover, .smx-rp button:hover { border-color: ${ROJO}; }
        .smx-rp .full { grid-column: 1 / -1; }
        .smx-rp .prim { background: ${ROJO}; color: #fff; border-color: ${ROJO}; }
        .smx-rp .cerrar { margin-top: 16px; width: 100%; background: #f3f4f6; border: none; color: #374151; }
      `);
      const p = document.createElement('div');
      p.id = 'smxReservaPanel';
      smxHTML(p, `
        <div class="smx-rp" role="dialog" aria-label="Clase programada">
          <div class="smx-rp-ok">✓</div>
          <h3>${r.examen === 'quiz' ? '¡Quiz programado!' : r.examen ? '¡Examen programado!' : '¡Clase programada!'}</h3>
          <p><b>${smxEsc(r.clase || 'Tu clase')}</b><br>${fechaTxt[0].toUpperCase() + fechaTxt.slice(1)} · ${h12(r.ini)} – ${h12(r.fin)}<br>Sede ${smxEsc(r.sede)}</p>
          <div class="smx-rp-sec">Agregar a tu calendario</div>
          <div class="smx-rp-row">
            <a class="prim" href="${smxEsc(gcal)}" target="_blank" rel="noopener">📅 Google Calendar</a>
            <a href="${smxEsc(icsUrl)}" download="clase-smart.ics">🗓️ Otro calendario</a>
          </div>
          ${r.online ? '' : `
          <div class="smx-rp-sec">Cómo llegar</div>
          <div class="smx-rp-row">
            <a href="${smxEsc(gmaps)}" target="_blank" rel="noopener">🗺️ Google Maps</a>
            <a href="${smxEsc(waze)}" target="_blank" rel="noopener">🚗 Waze</a>
            <button type="button" class="full" id="smxCopiarDir">📋 Copiar destino (para Didi o taxi)</button>
          </div>`}
          <button type="button" class="cerrar" id="smxCerrarPanel">Listo</button>
        </div>`);
      document.body.appendChild(p);
      p.querySelector('#smxCerrarPanel').addEventListener('click', () => p.remove());
      p.addEventListener('click', e => { if (e.target === p) p.remove(); });
      const cp = p.querySelector('#smxCopiarDir');
      if (cp) cp.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(destino); cp.textContent = '✓ Copiado: pégalo en Didi'; }
        catch (e) { prompt('Copia el destino:', destino); }
      });
    };
    // Por si la reserva terminó con un cambio de página completo
    cuandoEsteListo(() => window.smxMostrarReserva());
  }

  /* ================= VENTANA "INFORMACIÓN" (msje.aspx) =================
     Smart la abre al iniciar sesión con un aviso (una imagen de 790 px dentro de otro iframe) y un
     botón "Regresar" que sigue al menú. Aquí: la imagen ajustada a la pantalla y un botón grande. */
  if (esPopupInfo) {
    insertarCSS(`
      ${FUENTE_CSS}
      ${CSS_COMUN}
      html, body.Form { background: #f5f2ee !important; margin: 0 !important; }
      body, body * { font-family: ${FUENTE} !important; }
      #TABLE1 { display: none !important; }   /* lo original: su botón Regresar sigue ahí y es el que se presiona */
      .smx-info-cuerpo { padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
      .smx-info-cuerpo img, .smx-info-cuerpo iframe { display: block; width: 100%; max-width: 760px; border: 0;
        border-radius: 16px; background: #fff; box-shadow: 0 6px 24px rgba(0,0,0,.08); }
      .smx-info-cuerpo img { height: auto; }
      .smx-info-cuerpo iframe { height: 70vh; }
      .smx-info-link { font-size: 14px; color: #374151; text-align: center; }
      .smx-info-link a { color: ${ROJO}; font-weight: 600; }
      .smx-info-pie { position: sticky; bottom: 0; padding: 12px 16px 16px; display: flex; justify-content: center;
        background: linear-gradient(rgba(245,242,238,0), #f5f2ee 35%); }
      .smx-info-ok { width: 100%; max-width: 420px; height: 52px; border: none; border-radius: 14px; cursor: pointer;
        background: #a8141b; color: #fff; font-size: 16px; font-weight: 600; }
      .smx-info-ok:hover { background: #8f1016; }
      /* en celular el interruptor Turbo flota abajo: el botón queda por encima de él */
      @media (max-width: 760px) { .smx-info-pie { padding-bottom: 92px; } body { padding-bottom: 0 !important; } }
    `);
    cuandoEsteListo(() => {
      const clicReal = el => el && ['mousedown', 'mouseup', 'click'].forEach(tipo =>
        el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, button: 0 })));
      const regresar = document.getElementById('BUTTON1');
      const emb = document.querySelector('iframe[name="EMBPAGE1"]');
      const src = emb ? emb.getAttribute('src') || '' : '';
      const esImagen = /\.(jpe?g|png|gif|webp)(\?|#|$)/i.test(src);
      const enlace = (document.getElementById('span_vDOCDIRDES')?.textContent || '').trim();

      const cont = document.createElement('div');
      cont.className = 'smx-info';
      cont.appendChild(barraCerrar('Información', regresar, clicReal));
      const cuerpo = document.createElement('div');
      cuerpo.className = 'smx-info-cuerpo';
      if (esImagen) {
        const a = document.createElement('a');
        a.href = src; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Ver la imagen completa';
        const img = document.createElement('img');
        img.src = src; img.alt = 'Aviso de Smart';
        a.appendChild(img);
        cuerpo.appendChild(a);
      } else if (src) {
        const f = document.createElement('iframe');
        f.src = src; f.title = 'Aviso de Smart';
        cuerpo.appendChild(f);
      }
      if (/^https?:\/\//i.test(enlace)) {
        const p = document.createElement('p');
        p.className = 'smx-info-link';
        smxHTML(p, 'Más información: <a target="_blank" rel="noopener"></a>');
        p.querySelector('a').href = enlace; p.querySelector('a').textContent = enlace;
        cuerpo.appendChild(p);
      }
      cont.appendChild(cuerpo);
      const pie = document.createElement('div');
      pie.className = 'smx-info-pie';
      smxHTML(pie, '<button type="button" class="smx-info-ok">Continuar</button>');
      pie.querySelector('button').addEventListener('click', () => {
        if (regresar) clicReal(regresar); else smxFallo('no encontré el botón Regresar del aviso');
      });
      cont.appendChild(pie);
      document.body.insertBefore(cont, document.body.firstChild);
      avisarListo();
      marcaActiva('⚡ Turbo · aviso de información');
    });
    return;
  }

  /* ================= LOGIN (alumnos.aspx) ================= */
  // Los campos de Smart (vUSUCOD, vPASS) se MUEVEN a una tarjeta nueva dentro del mismo formulario:
  // el sistema los sigue enviando como siempre. El script nunca lee ni guarda lo que se escribe.
  const esLogin = !!document.getElementById('vUSUCOD') && !!document.getElementById('vPASS');
  if (esLogin) {
    sessionStorage.removeItem('smartAutoProg');   // al entrar, que vuelva a saltar a Programación
    insertarCSS(`
      ${FUENTE_CSS}
      html, body.Form { background: #f5f2ee !important; margin: 0 !important; min-height: 100%; }
      body, body * { font-family: ${FUENTE} !important; }
      #TABLE4 { display: none !important; }   /* el login original (sus campos ya no están ahí) */
      body > form > p { display: none !important; }
      .smx-login { min-height: 100vh; min-height: 100dvh; display: flex; align-items: center; justify-content: center;
        padding: 24px 16px 96px; box-sizing: border-box; }
      .smx-lg { width: 100%; max-width: 400px; background: #fff; border: 1px solid #ece7e1; border-radius: 22px;
        overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,.06); }
      .smx-lg-top { background: ${ROJO}; }
      .smx-lg-top img { display: block; width: 100%; height: auto; }
      .smx-lg-cuerpo { padding: 24px 24px 20px; }
      .smx-lg h1 { margin: 0 0 4px; font-size: 22px; font-weight: 600; color: #1f2937; }
      .smx-lg-sub { margin: 0 0 20px; font-size: 14px; color: #6b7280; }
      .smx-lg label { display: block; font-size: 13px; font-weight: 600; color: #374151; margin: 0 0 6px; }
      .smx-lg-campo { position: relative; margin-bottom: 16px; }
      .smx-lg input#vUSUCOD, .smx-lg input#vPASS {
        width: 100% !important; height: 50px !important; box-sizing: border-box; font-size: 16px !important;
        border: 1px solid #e5e7eb !important; border-radius: 12px !important; padding: 0 14px !important;
        background: #fff !important; color: #1f2937 !important; outline: none; text-transform: none; }
      .smx-lg input#vPASS { padding-right: 84px !important; }
      .smx-lg input#vUSUCOD:focus, .smx-lg input#vPASS:focus { border-color: ${ROJO} !important; box-shadow: 0 0 0 3px rgba(200,22,29,.12); }
      .smx-lg-ver { position: absolute; right: 6px; bottom: 7px; height: 36px; padding: 0 12px; border: none;
        background: none; color: #6b7280; font-size: 13px; font-weight: 600; cursor: pointer; border-radius: 8px; }
      .smx-lg-ver:hover { background: #f3f4f6; }
      .smx-lg .gx_ev:not(:empty) { display: block; background: #fdecec; color: #8f1016 !important; border-radius: 12px;
        padding: 10px 14px; font-size: 13px !important; margin: 0 0 14px; }
      .smx-lg input#BUTTON1 { width: 100% !important; height: 52px !important; border: none !important; border-radius: 14px !important;
        background: #a8141b !important; background-image: none !important; color: #fff !important;
        font-size: 16px !important; font-weight: 600 !important; cursor: pointer; margin: 4px 0 10px !important; }
      .smx-lg input#BUTTON1:hover { background: #8f1016 !important; }
      .smx-lg input#BUTTON2 { width: 100% !important; height: 40px !important; border: none !important; background: none !important;
        background-image: none !important; color: #6b7280 !important; font-size: 14px !important; text-decoration: underline;
        cursor: pointer; }
      .smx-lg-nota { margin: 14px 0 0; padding-top: 14px; border-top: 1px solid #f0ece7; font-size: 12px; color: #9ca3af; line-height: 1.5; text-align: center; }
      @media (min-width: 900px) { .smx-lg h1 { font-size: 24px; } }
    `);
    cuandoEsteListo(() => {
      const $id = id => document.getElementById(id);
      const form = $id('MAINFORM') || document.forms[0];
      const banner = $id('IMAGE4')?.getAttribute('src') || 'Resources/Encabezado.jpg';
      const caja = document.createElement('div');
      caja.className = 'smx-login';
      smxHTML(caja, `
        <div class="smx-lg">
          <div class="smx-lg-top"><img src="${smxEsc(banner)}" alt="Academia de Idiomas Smart"></div>
          <div class="smx-lg-cuerpo">
            <h1>Ingresa a Smart</h1>
            <p class="smx-lg-sub">Programa tus clases más rápido.</p>
            <div id="smxLgError"></div>
            <div class="smx-lg-campo"><label for="vUSUCOD">Usuario (tu número de documento)</label><span id="smxLgUsu"></span></div>
            <div class="smx-lg-campo"><label for="vPASS">Contraseña</label><span id="smxLgPass"></span>
              <button type="button" class="smx-lg-ver" id="smxLgVer" aria-label="Mostrar contraseña">Mostrar</button></div>
            <div id="smxLgBotones"></div>
            <p class="smx-lg-nota">Modo Turbo es una herramienta independiente, no oficial de Smart.<br>
              Tu usuario y contraseña van directo a Smart.</p>
          </div>
        </div>`);
      form.insertBefore(caja, form.firstChild);
      // Mover (no copiar) los controles reales de Smart a la tarjeta
      const mover = (id, destino) => { const el = $id(id); if (el) caja.querySelector('#' + destino).appendChild(el); };
      mover('vUSUCOD', 'smxLgUsu');
      mover('vPASS', 'smxLgPass');
      const ev = document.querySelector('.gx_ev');
      if (ev) caja.querySelector('#smxLgError').appendChild(ev.parentElement || ev);
      mover('BUTTON1', 'smxLgBotones');
      mover('BUTTON2', 'smxLgBotones');
      const usu = $id('vUSUCOD'), pass = $id('vPASS'), ok = $id('BUTTON1'), olv = $id('BUTTON2');
      if (ok) ok.value = 'Ingresar';
      if (olv) olv.value = '¿Olvidaste tu contraseña?';
      if (usu) { usu.setAttribute('inputmode', 'numeric'); usu.setAttribute('autocomplete', 'username'); usu.placeholder = 'Ej.: 1012345678'; }
      if (pass) pass.setAttribute('autocomplete', 'current-password');
      // Mostrar/ocultar: solo cambia el tipo del campo, no lee su contenido
      const ver = caja.querySelector('#smxLgVer');
      ver.addEventListener('click', () => {
        const oculto = pass.type === 'password';
        pass.type = oculto ? 'text' : 'password';
        ver.textContent = oculto ? 'Ocultar' : 'Mostrar';
        ver.setAttribute('aria-label', oculto ? 'Ocultar contraseña' : 'Mostrar contraseña');
        pass.focus();
      });
      // Si se envía con la contraseña visible, vuelve a ocultarla antes (el navegador no la recuerda como texto)
      ok && ok.addEventListener('mousedown', () => { pass.type = 'password'; }, true);
      marcaActiva('⚡ Turbo · login');
    });
    return;
  }

  /* ================= MENÚ PRINCIPAL ================= */
  if (esMenu) {
    cuandoEsteListo(() => {
      marcaActiva('⚡ Turbo · menú');
      const prog = document.getElementById('IMAGE18');

      const salir = document.getElementById('SALIR');
      if (salir) salir.addEventListener('click', () => sessionStorage.removeItem('smartAutoProg'));

      if (sessionStorage.getItem('smartAutoProg') !== '1') {
        let intentos = 0;
        const timer = setInterval(() => {
          if (++intentos > 10) return clearInterval(timer);
          prog.click();
        }, 500);
        window.addEventListener('pagehide', () => {
          clearInterval(timer);
          sessionStorage.setItem('smartAutoProg', '1');
        });
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '📅  Ir a Programación de clases';
      Object.assign(btn.style, {
        position: 'fixed', top: '16px', right: '16px', zIndex: 99999,
        background: ROJO, color: '#fff', border: 'none', borderRadius: '12px',
        padding: '12px 20px', font: '600 15px system-ui, sans-serif',
        cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,.2)'
      });
      btn.addEventListener('click', () => prog.click());
      document.body.appendChild(btn);
    });
    return;
  }

  /* ================= VENTANA "SELECCIÓN DE CLASES" (wv0614a) ================= */
  if (esPopupSeleccion) {
    // Ciudad y dirección de cada sede: SEDES_CIUDAD / SEDES_DIR (arriba, compartidos)
    // Opciones que no son sedes físicas: van al final de la lista
    const esEspecial = n => /^\d|ONLINE|PERSONALIZADO|FLEX|MULTIDRIVE/i.test(n);

    insertarCSS(`
      ${FUENTE_CSS}
      body, body * { font-family: ${FUENTE} !important; }
      body.Form { background: #f5f2ee !important; }
      /* Lo original queda escondido (el sistema lo sigue usando) */
      #TEXTBLOCK3, #TABLE3, #BUTTON1, #BUTTON3 { display: none !important; }
      #Grid1ContainerDiv {
        position: absolute !important; left: -10000px !important; top: 0 !important;
        width: 600px !important; height: 1px !important; overflow: hidden !important;
      }
      #TABLE1, #TABLE2 { width: 100% !important; height: auto !important; }
      .gx_ev:not(:empty) {
        display: block; background: #fdecec; color: #8f1016 !important; border-radius: 12px;
        padding: 10px 14px; font-size: 13px !important; margin: 0 0 10px;
      }

      ${CSS_COMUN}
      .smx-wrap { padding: 0 0 4px; max-width: 760px; }
      .smx-res-tit { display: none; font-size: 17px; font-weight: 700; color: #1f2937; margin-bottom: 14px; }
      .smx-sum-clase { grid-column: 1 / -1; }
      /* PC: opciones a la izquierda y resumen fijo a la derecha */
      @media (min-width: 900px) {
        .smx-wrap { max-width: 1100px; }
        .smx-cuerpo { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 0 18px; align-items: start; padding: 16px 24px 0; }
        .smx-cuerpo > * { grid-column: 1; }
        .smx-cuerpo > .smx-c-res { grid-column: 2; grid-row: 1 / span 4; position: sticky; top: 76px; }
        .smx-res-tit { display: block; }
        .smx-c-res .smx-sum { grid-template-columns: 1fr; }
        .smx-hours { grid-template-columns: repeat(4, 1fr); }
        .smx-bar { padding: 14px 24px; }
      }
      .smx-cuerpo { padding: 12px 14px 0; }
      .smx-card { background: #fff; border: 1px solid #ece7e1; border-radius: 18px; padding: 20px 22px; margin-bottom: 14px; }
      .smx-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
      .smx-num { width: 30px; height: 30px; border-radius: 50%; background: ${ROJO}; color: #fff;
        display: inline-flex; align-items: center; justify-content: center; font-weight: 600; font-size: 13px; }
      .smx-title { font-size: 17px; font-weight: 600; color: #1f2937; }
      .smx-tag { background: #eef5d9; color: #4d6b12; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 999px; }
      .smx-tag[hidden] { display: none; }
      .smx-label { display: block; font-size: 12px; font-weight: 600; color: #6b7280; margin: 4px 0 8px; }

      /* Sede con buscador */
      .smx-sede { position: relative; }
      .smx-sede-box { display: flex; align-items: center; gap: 10px; border: 1px solid #e5e7eb;
        border-radius: 12px; padding: 0 14px; background: #fff; }
      .smx-sede-box:focus-within { border-color: ${ROJO}; box-shadow: 0 0 0 3px rgba(200,22,29,.12); }
      .smx-sede-box svg { width: 18px; height: 18px; color: #6b7280; flex: none; }
      .smx-sede-input { flex: 1; min-width: 0; border: none !important; outline: none; font-size: 15px !important;
        padding: 13px 0 !important; background: transparent; color: #1f2937; }
      .smx-x { border: none; background: none; color: #9ca3af; font-size: 18px; cursor: pointer; padding: 4px; }
      .smx-list { position: absolute; left: 0; right: 0; top: calc(100% + 6px); z-index: 50; background: #fff;
        border: 1px solid #e5e7eb; border-radius: 12px; max-height: 260px; overflow: auto;
        box-shadow: 0 10px 30px rgba(0,0,0,.12); display: none; }
      .smx-list.open { display: block; }
      .smx-opt { padding: 10px 14px; font-size: 14px; cursor: pointer; color: #1f2937; }
      .smx-opt small { display: block; color: #9ca3af; font-size: 12px; }
      .smx-sede-dir { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding: 10px 12px;
        background: #fff; border: 1px solid #ece7e1; border-radius: 12px; font-size: 13px; color: #374151; line-height: 1.4; }
      .smx-sede-dir[hidden] { display: none; }
      .smx-sede-dir .pin { flex: none; }
      .smx-sede-dir b { display: block; font-weight: 600; color: #1f2937; }
      .smx-sede-dir a { color: #c8161d; font-weight: 600; text-decoration: none; white-space: nowrap; }
      .smx-sede-dir a:hover { text-decoration: underline; }
      .smx-opt:hover, .smx-opt.act { background: #fdf2f2; }
      .smx-opt.sel { font-weight: 600; color: ${ROJO}; }
      .smx-sep { padding: 8px 14px 4px; font-size: 11px; font-weight: 600; color: #9ca3af; text-transform: uppercase; }
      .smx-hint { margin-top: 8px; font-size: 13px; color: #4d6b12; }

      /* Días */
      .smx-days { display: flex; gap: 10px; flex-wrap: wrap; }
      .smx-day { width: 96px; border: 1px solid #e5e7eb; border-radius: 14px; background: #fff; cursor: pointer;
        padding: 10px 6px; text-align: center; transition: all .15s; }
      .smx-day:hover { border-color: ${ROJO}; }
      .smx-day .d1 { font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; }
      .smx-day .d2 { font-size: 26px; font-weight: 700; color: #1f2937; line-height: 1.2; }
      .smx-day .d3 { font-size: 11px; color: #6b7280; }
      .smx-day.sel { background: ${ROJO}; border-color: ${ROJO}; box-shadow: 0 6px 16px rgba(200,22,29,.25); }
      .smx-day.sel .d1, .smx-day.sel .d2, .smx-day.sel .d3 { color: #fff; }
      .smx-day.off { background: #f3f1ee; border-style: dashed; cursor: not-allowed; box-shadow: none; }
      .smx-day.off .d2 { color: #b8b2ab; text-decoration: line-through; }
      .smx-day.off .d3 { color: #a8141b; font-weight: 600; }
      .smx-day.off:hover { border-color: #e5e7eb; }

      /* Horas */
      .smx-hours { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
      .smx-hour { border: 1px solid #e5e7eb; border-radius: 12px; background: #fff; cursor: pointer;
        padding: 12px 14px; text-align: left; transition: all .15s; }
      .smx-hour:hover { border-color: ${ROJO}; }
      .smx-hour b { display: block; font-size: 15px; font-weight: 600; color: #1f2937; }
      .smx-hour small { font-size: 12px; color: #6b7280; }
      .smx-hour .hab { display: inline-block; background: #a3c23a; color: #fff; font-size: 10px; font-weight: 700;
        padding: 1px 8px; border-radius: 999px; margin: 3px 0; }
      .smx-hour.sel { background: #fdecec; border: 2px solid ${ROJO}; padding: 11px 13px; }
      .smx-hour.sel b { color: ${ROJO}; }
      .smx-empty { color: #6b7280; font-size: 14px; }
      .smx-foot { font-size: 12px; color: #9ca3af; margin-top: 12px; }

      /* Resumen y confirmar */
      .smx-sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 14px; }
      .smx-sum span { display: block; font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; }
      .smx-sum b { font-size: 15px; color: #1f2937; }
      .smx-confirm { width: 100%; background: #a8141b; color: #fff; border: none; border-radius: 14px;
        padding: 15px; font-size: 16px; font-weight: 600; cursor: pointer; }
      .smx-confirm:hover { background: #8f1016; }
      .smx-confirm:disabled { opacity: .5; cursor: not-allowed; }
      .smx-back { display: block; margin: 10px auto 0; background: none; border: none; color: #6b7280;
        font-size: 14px; cursor: pointer; text-decoration: underline; }
    `);

    avisarCargando('Buscando sedes y horarios…');
    const selSede = document.getElementById('vREGCONREG');
    const selDia = document.querySelector('select#vDIA');
    const gridDiv = document.getElementById('Grid1ContainerDiv');
    const btnConfirmar = document.getElementById('BUTTON1');
    const btnRegresar = document.getElementById('BUTTON3');

    const clicReal = el => ['mousedown', 'mouseup', 'click'].forEach(tipo =>
      el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, button: 0 })));
    const cambiar = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const MENORES = ['de', 'del', 'la', 'las', 'los', 'el', 'al', 'y'];
    const titulo = s => s.toLowerCase().split(' ')
      .map((w, i) => i > 0 && MENORES.includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    const ls = {
      get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
    };
    const DIAS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
    const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    // "Viernes 20/11/26" → Date
    const fechaDe = txt => { const m = txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return null;
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[2] - 1, +m[1]); };
    const hora12 = h => { const [H, M] = h.split(':').map(Number); const p = H >= 12 ? 'p. m.' : 'a. m.';
      return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${p}`; };

    /* ---------- Estructura ---------- */
    const root = document.createElement('div');
    root.className = 'smx-wrap';
    smxHTML(root, `
      <div class="smx-cuerpo">
      <div id="smxAvisos"></div>
      <div class="smx-card">
        <div class="smx-head"><span class="smx-num">2</span><span class="smx-title">Sede y día</span>
          <span class="smx-tag" id="smxTagSede" hidden>🪄 Tu sede habitual</span></div>
        <label class="smx-label">Sede</label>
        <div class="smx-sede">
          <div class="smx-sede-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
            <input class="smx-sede-input" id="smxSedeInput" autocomplete="off" placeholder="Escribe para buscar una sede">
            <button type="button" class="smx-x" id="smxSedeX" title="Borrar">×</button>
          </div>
          <div class="smx-list" id="smxSedeList"></div>
        </div>
        <div class="smx-sede-dir" id="smxSedeDir" hidden></div>
        <div class="smx-hint" id="smxSedeHint"></div>
        <label class="smx-label" style="margin-top:16px">Día</label>
        <div class="smx-days" id="smxDays"></div>
      </div>
      <div class="smx-card">
        <div class="smx-head"><span class="smx-num">3</span><span class="smx-title" id="smxHoraTitulo">Hora</span>
          <span class="smx-tag" id="smxTagHora" hidden>🪄 Tu hora habitual</span></div>
        <div class="smx-hours" id="smxHours"></div>
        <div class="smx-foot">Cada clase dura 1 h 30 min.</div>
      </div>
      <div class="smx-card smx-c-res">
        <div class="smx-res-tit">Resumen</div>
        <div class="smx-sum">
          <div class="smx-sum-clase"><span>Clase</span><b id="smxSumClase">—</b></div>
          <div><span>Sede</span><b id="smxSumSede">—</b></div>
          <div><span>Día</span><b id="smxSumDia">—</b></div>
          <div><span>Hora</span><b id="smxSumHora">—</b></div>
        </div>
        <button type="button" class="smx-confirm" id="smxConfirm" disabled>Confirmar clase</button>
        <button type="button" class="smx-back" id="smxBack">Regresar</button>
      </div>
      </div>`);
    root.insertBefore(barraCerrar('Elige sede, día y hora', btnRegresar, clicReal), root.firstChild);
    const tabla1 = document.getElementById('TABLE1');
    tabla1.parentNode.insertBefore(root, tabla1);
    const $ = id => root.querySelector('#' + id);

    /* ---------- Sede con buscador ---------- */
    const sedes = [...selSede.options].map(o => ({ v: o.value, n: titulo(o.text.trim()), raw: o.text.trim() }));
    const normal = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const input = $('smxSedeInput'), lista = $('smxSedeList');
    const nombreSede = v => (sedes.find(s => s.v === v) || {}).n || '';
    const esSedeExamenes = v => SEDE_EXAMENES.test((sedes.find(s => s.v === v) || {}).raw || '');
    // '' si se programa una clase; 'quiz' o 'examen' si es eso
    const examenElegido = () => { const c = ls.get('smxClaseElegida'); return ES_QUIZ(c) ? tipoExamen(c) : ''; };

    function pintarLista(filtro) {
      const f = normal(filtro || '');
      const ok = sedes.filter(s => !f || normal(s.raw).includes(f));
      const fis = ok.filter(s => !esEspecial(s.raw)).sort((a, b) => a.n.localeCompare(b.n));
      const esp = ok.filter(s => esEspecial(s.raw));
      const item = s => {
        const extra = esEspecial(s.raw) ? '' : [dirSede(s.raw), ciudadSede(s.raw)].filter(Boolean).join(' · ');
        return `<div class="smx-opt${s.v === selSede.value ? ' sel' : ''}" data-v="${smxEsc(s.v)}">${smxEsc(s.n)}` +
          (extra ? `<small>${smxEsc(extra)}</small>` : '') + `</div>`;
      };
      smxHTML(lista, (fis.map(item).join('') || '') +
        (esp.length ? `<div class="smx-sep">Otras opciones</div>` + esp.map(item).join('') : '') ||
        `<div class="smx-sep">Sin resultados</div>`);
    }
    const abrir = () => { pintarLista(input.value === nombreSede(selSede.value) ? '' : input.value); lista.classList.add('open'); };
    const cerrar = () => { lista.classList.remove('open'); input.value = nombreSede(selSede.value); };
    input.addEventListener('focus', () => { input.select(); abrir(); });
    input.addEventListener('input', () => { pintarLista(input.value); lista.classList.add('open'); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { input.blur(); cerrar(); }
      if (e.key === 'Enter') { e.preventDefault(); const p = lista.querySelector('.smx-opt'); if (p) elegirSede(p.dataset.v); }
    });
    $('smxSedeX').addEventListener('click', () => { input.value = ''; input.focus(); pintarLista(''); lista.classList.add('open'); });
    lista.addEventListener('mousedown', e => {
      const o = e.target.closest('.smx-opt'); if (!o) return;
      e.preventDefault(); elegirSede(o.dataset.v);
    });
    document.addEventListener('mousedown', e => { if (!e.target.closest('.smx-sede')) cerrar(); });

    function elegirSede(v) {
      lista.classList.remove('open'); input.blur();
      if (v !== selSede.value) {
        console.log('[Smart UI] cambiar sede a', nombreSede(v));
        smxHTML($('smxHours'), esqueletos(4, 'Buscando horarios…', true));
        cambiar(selSede, v); // el sistema recarga días y horas
      }
      input.value = nombreSede(v);
      pintarTodo();
    }

    /* ---------- Días ---------- */
    /* ---------- Reglas: domingos, festivos y sábado desde las 4 p. m. ---------- */
    const cerradoOpt = o => { const f = o && fechaDe(o.text); return f ? diaCerrado(f) : null; };
    const diaElegidoCerrado = () => cerradoOpt(selDia.options[selDia.selectedIndex]);

    function pintarAvisos() {
      const cerr = [...selDia.options].map(o => ({ o, m: cerradoOpt(o), f: fechaDe(o.text) })).filter(x => x.m);
      let html = '';
      if (programacionCerrada()) html += avisoHTML('smxAvisoHora', 'alto', ...AVISO_CERRADO);
      if (cerr.length) {
        const lista = cerr.map(x => `${x.m === 'Festivo' ? 'el festivo' : 'el domingo'} ${x.f.getDate()} de ${MESES[x.f.getMonth()]}`).join(' ni ');
        html += avisoHTML('smxAvisoDia', '', '📅', 'La academia no abre domingos ni festivos',
          `Por eso no puedes elegir ${lista}.`);
      }
      smxHTML($('smxAvisos'), html);
    }

    function pintarDias() {
      const hoy = ahora(); hoy.setHours(0, 0, 0, 0);
      smxHTML($('smxDays'), [...selDia.options].map(o => {
        const f = fechaDe(o.text);
        const dif = f ? Math.round((f - hoy) / 86400000) : null;
        const rel = dif === 0 ? 'Hoy' : dif === 1 ? 'Mañana' : (f ? `${f.getDate()} ${MESES[f.getMonth()].slice(0, 3)}` : '');
        const cerr = cerradoOpt(o);
        return `<button type="button" class="smx-day${cerr ? ' off' : o.value === selDia.value ? ' sel' : ''}" data-v="${smxEsc(o.value)}"` +
          `${cerr ? ` aria-disabled="true" title="${cerr}: la academia no abre"` : ''}>
          <div class="d1">${f ? DIAS[f.getDay()] : ''}</div><div class="d2">${f ? f.getDate() : smxEsc(o.text)}</div><div class="d3">${cerr ? (cerr === 'Festivo' ? 'Festivo' : 'Cerrado') : rel}</div></button>`;
      }).join('') || '<div class="smx-empty">No hay días disponibles en esta sede.</div>');
    }
    // Si Smart trae elegido un día cerrado y hay otro abierto, nos pasamos al abierto (una vez)
    function evitarDiaCerrado() {
      if (!diaElegidoCerrado()) return false;
      const abierto = [...selDia.options].find(o => !cerradoOpt(o));
      const ultimo = +sessionStorage.getItem('smxDiaAplicado') || 0;
      if (!abierto || Date.now() - ultimo < 5000) return false;
      sessionStorage.setItem('smxDiaAplicado', String(Date.now()));
      console.log('[Smart UI] día cerrado; paso a', abierto.text);
      smxHTML($('smxHours'), esqueletos(4, 'Buscando horarios…', true));
      cambiar(selDia, abierto.value);
      return true;
    }
    $('smxDays').addEventListener('click', e => {
      const b = e.target.closest('.smx-day'); if (!b || b.dataset.v === selDia.value) return;
      if (b.classList.contains('off')) {
        const av = $('smxAvisoDia');
        if (av) { av.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); av.animate?.([{ transform: 'scale(1.02)' }, { transform: 'none' }], 300); }
        return;
      }
      smxHTML($('smxHours'), esqueletos(4, 'Buscando horarios…', true));
      cambiar(selDia, b.dataset.v);
      pintarTodo();
    });

    /* ---------- Horas (filas de la tabla escondida) ---------- */
    const filas = () => [...document.querySelectorAll('#Grid1ContainerTbl tbody tr[data-gxrow]')];
    const txt = (tr, i) => (tr.querySelector(`td[data-colindex="${i}"]`)?.textContent || '').trim();
    const filaSel = () => filas().find(tr => tr.classList.contains('gx-row-selected'));
    let horaElegida = null;   // gxrow que eligió el usuario (o la habitual)

    function pintarHoras() {
      const habitual = ls.get('smxHora');
      const rows = filas();
      const opt = selDia.options[selDia.selectedIndex];
      const f = opt && fechaDe(opt.text);
      $('smxHoraTitulo').textContent = f
        ? `Hora · ${['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'][f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]}`
        : 'Hora';
      const cerr = diaElegidoCerrado();
      if (cerr) {
        smxHTML($('smxHours'), `<div class="smx-empty">${cerr === 'Festivo' ? 'Es festivo' : 'Es domingo'}: la academia no abre. Elige otro día.</div>`);
        horaElegida = null; $('smxTagHora').hidden = true; return;
      }
      if (!rows.length) {
        smxHTML($('smxHours'), '<div class="smx-empty">No hay horarios disponibles para este día.</div>');
        horaElegida = null; $('smxTagHora').hidden = true; return;
      }
      // Si nada elegido todavía, proponer la hora habitual
      if (!horaElegida || !rows.some(r => r.dataset.gxrow === horaElegida)) {
        const hab = habitual && rows.find(r => txt(r, 2) === habitual);
        horaElegida = hab ? hab.dataset.gxrow : null;
        if (hab) seleccionarFila(hab);
      }
      smxHTML($('smxHours'), rows.map(r => {
        const ini = txt(r, 2), fin = txt(r, 3), id = r.dataset.gxrow;
        return `<button type="button" class="smx-hour${id === horaElegida ? ' sel' : ''}" data-v="${smxEsc(id)}">
          <b>${smxEsc(hora12(ini))}</b>${ini === habitual ? '<span class="hab">Habitual</span><br>' : ''}<small>hasta ${smxEsc(hora12(fin))}</small></button>`;
      }).join(''));
      const hr = rows.find(r => r.dataset.gxrow === horaElegida);
      $('smxTagHora').hidden = !(hr && txt(hr, 2) === habitual);
    }
    function seleccionarFila(tr) {
      if (!tr.classList.contains('gx-row-selected')) clicReal(tr.querySelector('td[data-colindex="1"]') || tr);
    }
    $('smxHours').addEventListener('click', e => {
      const b = e.target.closest('.smx-hour'); if (!b) return;
      horaElegida = b.dataset.v;
      const tr = filas().find(r => r.dataset.gxrow === horaElegida);
      if (tr) seleccionarFila(tr);
      pintarHoras(); pintarResumen();
    });

    /* ---------- Resumen y confirmar ---------- */
    function pintarResumen() {
      $('smxSumSede').textContent = nombreSede(selSede.value) || '—';
      $('smxSumClase').textContent = ls.get('smxClaseElegida') || '—';
      const o = selDia.options[selDia.selectedIndex];
      const f = o && fechaDe(o.text);
      $('smxSumDia').textContent = f ? `${['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'][f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]}` : '—';
      const tr = filas().find(r => r.dataset.gxrow === horaElegida);
      $('smxSumHora').textContent = tr ? `${hora12(txt(tr, 2))} – ${hora12(txt(tr, 3))}` : '—';
      const bloqueo = programacionCerrada() ? 'Ahora no se puede programar' : diaElegidoCerrado() ? 'Ese día no hay clases' : '';
      const ex = examenElegido();
      $('smxConfirm').disabled = !tr || !!bloqueo;
      $('smxConfirm').textContent = bloqueo || (ex ? `Confirmar ${ex}` : 'Confirmar clase');
      const hab = ls.get('smxSede');
      $('smxTagSede').hidden = !!ex || !(hab && hab === selSede.value);
      $('smxSedeHint').textContent = ex
        ? (esSedeExamenes(selSede.value) ? `Los quizzes y exámenes se programan en esta opción` : `Ojo: los quizzes y exámenes van en "Programar exámenes/quizzes/test"`)
        : hab && hab === selSede.value ? 'Tu sede habitual · escribe para buscar otra' : 'Escribe para buscar otra sede';
      root.querySelector('.smx-sum-clase span').textContent = ex === 'quiz' ? 'Quiz' : ex ? 'Examen' : 'Clase';
      // Dirección (o ciudad) de la sede elegida + enlace al mapa
      const opSede = selSede.options[selSede.selectedIndex];
      const rawSede = opSede ? opSede.text.trim() : '';
      const cajaDir = $('smxSedeDir');
      if (rawSede && !esEspecial(rawSede)) {
        const dir = dirSede(rawSede), ciudad = ciudadSede(rawSede);
        smxHTML(cajaDir, `<span class="pin">📍</span><div><b></b><span class="det"></span> <a target="_blank" rel="noopener">Ver en el mapa ↗</a></div>`);
        cajaDir.querySelector('b').textContent = dir || `Sede ${nombreSede(selSede.value)}`;
        cajaDir.querySelector('.det').textContent = ciudad ? ciudad + ' ·' : '';
        cajaDir.querySelector('a').href = mapaSede(rawSede);
        cajaDir.hidden = false;
      } else cajaDir.hidden = true;
    }

    $('smxConfirm').addEventListener('click', () => {
      const tr = filas().find(r => r.dataset.gxrow === horaElegida);
      if (!tr || programacionCerrada() || diaElegidoCerrado()) return;
      const btn = $('smxConfirm');
      btn.disabled = true;
      seleccionarFila(tr);
      let n = 0;
      const t = setInterval(() => {
        if (tr.classList.contains('gx-row-selected')) {
          clearInterval(t);
          // Recordar sede y hora para la próxima vez (un quiz/examen no cambia la sede habitual)
          if (!examenElegido()) {
            ls.set('smxSede', selSede.value);
            ls.set('smxHora', txt(tr, 2));
          }
          console.log('[Smart UI] confirmar', nombreSede(selSede.value), selDia.value, txt(tr, 2));
          registrarReserva(tr);
          clicReal(btnConfirmar);
          setTimeout(() => { btn.disabled = false; }, 2000);
        } else if (++n > 20) {
          clearInterval(t); btn.disabled = false;
          smxFallo('no pude seleccionar la hora ' + txt(tr, 2));
        }
      }, 100);
    });
    $('smxBack').addEventListener('click', () => btnRegresar && clicReal(btnRegresar));

    // Guarda la reserva y decide si salió bien:
    //  - si aparece un mensaje de error de Smart → no se muestra nada
    //  - si aparece un mensaje de éxito o la ventana se cierra → panel de "¡Clase programada!"
    function registrarReserva(tr) {
      const o = selDia.options[selDia.selectedIndex];
      const f = o && fechaDe(o.text);
      if (!f) return;
      const nombre = nombreSede(selSede.value);
      const r = {
        clase: ls.get('smxClaseElegida') || '',
        examen: examenElegido(),
        idioma: ls.get('smxIdioma') || '',
        sede: nombre, sedeV: selSede.value,
        dir: destinoSede(selSede.options[selSede.selectedIndex].text.trim()),
        online: esEspecial(selSede.options[selSede.selectedIndex].text),
        fecha: `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`,
        ini: txt(tr, 2), fin: txt(tr, 3), estado: 'pendiente', ts: Date.now()
      };
      const guardar = () => ls.set('smxReserva', JSON.stringify(r));
      guardar();
      const exito = () => {
        if (r.estado !== 'pendiente') return;
        r.estado = 'ok'; guardar();
        console.log('[Smart UI] reserva OK', r);
        try { window.top.smxMostrarReserva && window.top.smxMostrarReserva(); } catch (e) {}
      };
      const ev = document.querySelector('.gx_ev');
      const antes = (ev?.textContent || '').trim();
      let n = 0;
      const t = setInterval(() => {
        const msg = (ev?.textContent || '').trim();
        if (msg && msg !== antes) {
          clearInterval(t);
          if (/éxito|exito|exitosa|programad|asignad|registrad|reservad/i.test(msg)) exito();
          else { r.estado = 'error'; guardar(); console.warn('[Smart UI] Smart respondió:', msg); }
        } else if (++n > 100) clearInterval(t); // 10 s
      }, 100);
      window.addEventListener('pagehide', () => { clearInterval(t); exito(); }, { once: true });
    }

    const pintarTodo = smxSeguro(() => {
      if (document.activeElement !== input) input.value = nombreSede(selSede.value);
      pintarAvisos(); pintarDias(); pintarHoras(); pintarResumen();
    }, 'al pintar sede, día y hora');

    cuandoEsteListo(() => {
      // Sede habitual: si la recordamos y no es la que trae el sistema, la ponemos (una vez).
      // Si lo que se programa es un quiz/examen, va la opción "Programar exámenes/quizzes/test".
      const hab = examenElegido() ? (sedes.find(s => SEDE_EXAMENES.test(s.raw)) || {}).v : ls.get('smxSede');
      const ultimo = +sessionStorage.getItem('smxSedeAplicada') || 0;
      if (hab && hab !== selSede.value && sedes.some(s => s.v === hab) && Date.now() - ultimo > 5000) {
        sessionStorage.setItem('smxSedeAplicada', String(Date.now())); // evita bucles
        cambiar(selSede, hab);
      } else evitarDiaCerrado();
      pintarTodo();
      // El sistema redibuja días/horas al cambiar sede o día: repintamos
      let p = false;
      new MutationObserver(muts => {
        if (muts.every(m => root.contains(m.target))) return; // cambios nuestros
        if (p) return; p = true;
        setTimeout(() => { p = false; if (!evitarDiaCerrado()) pintarTodo(); }, 120);
      }).observe(document.body, { childList: true, subtree: true });
      // Si el usuario cambia algo en el select original (por ejemplo, el sistema), también
      selSede.addEventListener('change', () => setTimeout(pintarTodo, 300));
      selDia.addEventListener('change', () => setTimeout(pintarTodo, 300));
      marcaActiva('⚡ Turbo · selección');
      avisarListo();
    });
    return;
  }

  /* ================= VENTANA "PROGRAMAR CLASES" (wv0613) ================= */
  if (esPopupProgramar) {
    if (sessionStorage.getItem('smxAuto') !== '1') avisarCargando('Abriendo tus clases…');
    const T = '#Grid1ContainerTbl';
    insertarCSS(`
      ${FUENTE_CSS}
      body, body * { font-family: ${FUENTE} !important; }
      body { background: #f5f2ee !important; color: #1f2937; }
      #TABLE2 { width: 100% !important; }
      #TABLE3 td { vertical-align: middle; }

      /* Botones */
      #BUTTON1, #BUTTON2, #BUTTON3 {
        border: none !important; border-radius: 10px !important;
        padding: 10px 20px !important; margin-right: 8px !important;
        width: auto !important; height: auto !important;
        font-size: 14px !important; font-weight: 600 !important;
        background-image: none !important; cursor: pointer; transition: filter .15s;
      }
      #BUTTON1:hover, #BUTTON2:hover, #BUTTON3:hover { filter: brightness(.95); }
      #BUTTON1 { background: ${ROJO} !important; color: #fff !important; }
      #BUTTON2 { background: #fff !important; color: #374151 !important; box-shadow: inset 0 0 0 1px #e5e7eb !important; }
      #BUTTON3 { background: #eef5d9 !important; color: #4d6b12 !important; }

      /* Filtro de estado: el select original se esconde y se reemplaza por chips */
      #TEXTBLOCK3, #vTPEAPROBO { display: none !important; }
      /* Recuadro del filtro: deja claro que los chips filtran por estado */
      .smx-filtro { background: #fff; border: 1px solid #ece7e1; border-radius: 16px; padding: 12px 14px 8px;
        margin-top: 12px; max-width: 720px; box-sizing: border-box; }
      .smx-filtro-tit { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600;
        color: #6b7280; text-transform: uppercase; letter-spacing: .05em; }
      .smx-filtro-tit svg { width: 14px; height: 14px; }
      .smx-chips { display: flex; gap: 8px; overflow-x: auto; padding: 8px 0 4px;
        scrollbar-width: none; }
      .smx-chips::-webkit-scrollbar { display: none; }
      .smx-chip { flex: none; border: none; border-radius: 10px; padding: 8px 14px; cursor: pointer;
        background: #ebe6e0; color: #1f2937; font-size: 14px; font-weight: 600; transition: background .15s; }
      .smx-chip:hover { background: #ddd6ce; }
      .smx-chip.sel { background: #1f2937; color: #fff; }
      .smx-chip:disabled { opacity: .6; cursor: wait; }

      /* La tabla sigue existiendo (el sistema la necesita), pero no se ve */
      #Grid1ContainerDiv {
        position: absolute !important; left: -10000px !important; top: 0 !important;
        width: 900px !important; height: 1px !important; overflow: hidden !important;
      }

      /* Tarjeta nueva */
      .smx-card {
        background: #fff; border: 1px solid #ece7e1; border-radius: 18px;
        padding: 22px 24px; margin: 14px 0; max-width: 720px;
      }
      .smx-head { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
      .smx-num {
        width: 32px; height: 32px; border-radius: 50%; background: ${ROJO}; color: #fff;
        display: inline-flex; align-items: center; justify-content: center; font-weight: 600; font-size: 14px;
      }
      .smx-title { font-size: 18px; font-weight: 600; color: #1f2937; }
      .smx-tag {
        background: #eef5d9; color: #4d6b12; font-size: 13px; font-weight: 600;
        padding: 4px 12px; border-radius: 999px;
      }
      .smx-tag[hidden] { display: none; }
      .smx-label { display: block; font-size: 13px; font-weight: 600; color: #6b7280; margin-bottom: 8px; }
      /* Lista de clases (reemplaza el select nativo) */
      .smx-clases { display: flex; flex-direction: column; gap: 8px; }
      .smx-clase { display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; text-align: left; cursor: pointer;
        background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 12px 14px; transition: all .15s; }
      .smx-clase:hover { border-color: ${ROJO}; }
      .smx-clase .radio { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 2px solid #d1d5db; background: #fff; }
      .smx-clase .txt { flex: 1; min-width: 0; }
      .smx-clase b { display: block; font-size: 16px; font-weight: 600; color: #1f2937; }
      .smx-clase small { display: block; font-size: 12px; color: #6b7280; margin-top: 1px; }
      .smx-clase .sig { flex: none; background: #eef5d9; color: #4d6b12; font-size: 11px; font-weight: 700;
        padding: 3px 10px; border-radius: 999px; }
      .smx-clase.sel { background: #fdf2f2; border: 2px solid ${ROJO}; padding: 11px 13px; }
      .smx-clase.sel .radio { border-color: ${ROJO}; box-shadow: inset 0 0 0 4px #fff; background: ${ROJO}; }
      .smx-clase.sel b { color: ${ROJO}; }
      .smx-clase.off { background: #f3f1ee; cursor: not-allowed; border-style: dashed; }
      .smx-clase.off b { color: #9ca3af; }
      .smx-clase.off .radio { border-color: #e5e7eb; background: #f3f1ee; }
      .smx-clase.off:hover { border-color: #e5e7eb; }
      /* Quiz / examen: ámbar, para que se distinga de las clases */
      /* Quiz / examen: tarjeta verde claro, solo el ícono en rojo (llama la atención sin robarse la pantalla) */
      .smx-clase.examen { background: #eef5d9; border: 1px solid #d6e6ad; }
      .smx-clase.examen:hover { border-color: #4d6b12; }
      .smx-clase.examen .ico { flex: none; width: 40px; height: 40px; border-radius: 50%; background: ${ROJO}; color: #fff;
        display: flex; align-items: center; justify-content: center; }
      .smx-clase.examen .ico svg { width: 20px; height: 20px; }
      .smx-clase.examen small.eti { color: #4d6b12; font-size: 11px; font-weight: 700; letter-spacing: .08em; margin: 0; }
      .smx-clase.examen .radio { border-color: ${ROJO}; }
      .smx-clase.examen .sig { background: #fff; }
      .smx-clase.examen.sel { background: #e6f0c8; border: 2px solid #4d6b12; padding: 11px 13px; }
      .smx-clase.examen.sel b { color: #1f2937; }
      .smx-clase.examen.off { background: #f3f1ee; border: 1px dashed #d6d0c8; }
      .smx-clase.examen.off .ico { background: #d6d0c8; }
      .smx-clase.examen.off small.eti { color: #9ca3af; }
      .smx-vacio { color: #6b7280; font-size: 14px; padding: 6px 0; }
      @media (min-width: 900px) {
        body { padding-left: 24px !important; padding-right: 24px !important; }
        .smx-card, .smx-filtro { max-width: 1040px; }
        .smx-clases { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
        /* El quiz es lo importante: ocupa toda la fila y se ve más grande */
        .smx-clase.examen { grid-column: 1 / -1; padding: 16px 20px; gap: 16px; }
        .smx-clase.examen.sel { padding: 15px 19px; }
        .smx-clase.examen .ico { width: 48px; height: 48px; }
        .smx-clase.examen .ico svg { width: 24px; height: 24px; }
        .smx-clase.examen b { font-size: 18px; }
        .smx-clase.examen small { font-size: 13px; }
        .smx-bar { margin: 0 -24px 4px; padding: 14px 24px; }
      }
      /* Tomadas: solo para ver */
      .smx-clase.ver { cursor: default; background: #fafaf9; }
      .smx-clase.ver:hover { border-color: #e5e7eb; }
      .smx-clase .ok { flex: none; background: #eef5d9; color: #4d6b12; font-size: 11px; font-weight: 700;
        padding: 3px 10px; border-radius: 999px; }
      body.smx-ver #BUTTON1, body.smx-ver #BUTTON2 { display: none !important; }
      body.smx-ver .smx-hint { display: none; }
      body.smx-ver .smx-num { display: none; }   /* en Tomadas no hay pasos que seguir */
      .smx-hint { margin-top: 10px; font-size: 13px; color: #6b7280; }
      ${CSS_COMUN}
    `);

    const sel = document.getElementById('vTPEAPROBO');
    const gridDiv = document.getElementById('Grid1ContainerDiv');

    function filtrarPendientes() {
      if (!sel || sel.value === '2') return;
      const ultimo = +sessionStorage.getItem('smxFiltro') || 0;
      if (Date.now() - ultimo < 4000) return;
      sessionStorage.setItem('smxFiltro', String(Date.now()));
      sel.value = '2';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // "SMART ZONE - A2" → "Smart Zone – A2"; "2. CLASE 36" → "Clase 36"
    function bonito(txt) {
      return txt.trim()
        .replace(/^\d+\.\s*/, '')
        .replace(/\*/g, '·')
        .replace(/\s+-\s+/g, ' – ')
        .split(' ')
        .map(w => /^[A-Z]\d$/i.test(w) ? w.toUpperCase()
                : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
    }

    const celda = (tr, i) => tr.querySelector(`td[data-colindex="${i}"]`);
    const texto = (tr, i) => (celda(tr, i)?.textContent || '').trim();

    // Construye la tarjeta con el select
    const card = document.createElement('div');
    card.className = 'smx-card';
    smxHTML(card, `
      <div class="smx-head">
        <span class="smx-num">1</span>
        <span class="smx-title">¿Qué clase vas a tomar?</span>
        <span class="smx-tag" hidden>🪄 Siguiente en tu plan</span>
      </div>
      <div id="smxAvisos"></div>
      <div class="smx-clases" id="smxClase" role="radiogroup" aria-label="Clase"></div>
      <div class="smx-hint">Elige la clase y luego presiona <b>Asignar</b>.</div>`);
    gridDiv.parentNode.insertBefore(card, gridDiv);

    // Chips de filtro, estilo YouTube (reemplazan "Estado de las clases")
    const ETIQUETAS = { '2': 'Pendientes', '3': 'Programadas', '1': 'Tomadas', '0': 'Todas' };
    const ORDEN = ['2', '3', '1', '0'];
    const filtro = document.createElement('div');
    filtro.className = 'smx-filtro';
    filtro.setAttribute('role', 'group');
    filtro.setAttribute('aria-label', 'Filtrar por estado de las clases');
    smxHTML(filtro, `<div class="smx-filtro-tit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>Estado de tus clases</div><div class="smx-chips"></div>`);
    const chips = filtro.querySelector('.smx-chips');
    card.parentNode.insertBefore(filtro, card);
    function pintarChips() {
      if (!sel) return;
      const vals = [...sel.options].map(o => o.value);
      const orden = ORDEN.filter(v => vals.includes(v)).concat(vals.filter(v => !ORDEN.includes(v)));
      smxHTML(chips, orden.map(v => {
        const o = [...sel.options].find(x => x.value === v);
        return `<button type="button" class="smx-chip${v === sel.value ? ' sel' : ''}" data-v="${smxEsc(v)}">${smxEsc(ETIQUETAS[v] || o.text)}</button>`;
      }).join(''));
    }
    chips.addEventListener('click', e => {
      const b = e.target.closest('.smx-chip');
      if (!b || !sel || b.dataset.v === sel.value) return;
      sel.value = b.dataset.v;
      sel.dispatchEvent(new Event('change', { bubbles: true })); // el sistema recarga la lista
      pintarChips();
      const T2 = { '2': '¿Qué clase vas a tomar?', '3': 'Tus clases programadas', '1': 'Clases que ya tomaste', '0': 'Todas tus clases' };
      card.querySelector('.smx-title').textContent = T2[sel.value] || T2['0'];
      card.querySelector('.smx-tag').hidden = true;
      smxHTML(lista, esqueletos(3));
    });
    pintarChips();
    const lista = card.querySelector('#smxClase');
    const tag = card.querySelector('.smx-tag');

    let primeraPendiente = null;
    let elegida = null;          // gxrow de la clase elegida
    const nombres = {};          // gxrow → "Clase 40"

    // Clic "de verdad" (mousedown + mouseup + click), igual que en la página principal
    const clicReal = el => ['mousedown', 'mouseup', 'click'].forEach(tipo =>
      el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, button: 0 })));

    const fila = gxrow => document.querySelector(`${T} tbody tr[data-gxrow="${gxrow}"]`);
    const estaSeleccionada = gxrow => { const tr = fila(gxrow); return !!tr && tr.classList.contains('gx-row-selected'); };

    function seleccionarFila(gxrow) {
      const tr = fila(gxrow);
      if (!tr || tr.classList.contains('gx-row-selected')) return;
      // Un clic en la fila es lo que el sistema entiende como "seleccionar"
      clicReal(celda(tr, 5) || tr);
      console.log('[Smart UI] seleccionar fila', gxrow, '→', estaSeleccionada(gxrow) ? 'ok' : 'pendiente');
    }

    // Seguro: antes de "Asignar", verifica que la fila marcada sea la del select.
    // Si no lo es, la selecciona primero y luego presiona Asignar.
    const asignar = document.getElementById('BUTTON1');
    let reintentando = false;
    // Al Asignar, Smart abre "Selección de clases": loader desde ya (si Smart responde con error, se quita solo)
    if (asignar) asignar.addEventListener('click', () => {
      avisarCargando('Buscando sedes y horarios…', 6000);
      // Si Smart responde con un mensaje (p. ej. un error) en vez de abrir la ventana, quitamos el loader
      const ev = document.querySelector('.gx_ev');
      const antes = (ev?.textContent || '').trim();
      let n = 0;
      const t = setInterval(() => {
        const msg = (ev?.textContent || '').trim();
        if (msg && msg !== antes) { clearInterval(t); avisarListo(); }
        else if (++n > 60) clearInterval(t);
      }, 100);
    });
    if (asignar) asignar.addEventListener('click', ev => {
      const v = elegida;
      // Recordar qué clase se está programando (para el calendario)
      try { if (v && nombres[v]) localStorage.setItem('smxClaseElegida', nombres[v]); } catch (e) {}
      if (reintentando || !v || estaSeleccionada(v)) return; // todo en orden
      ev.preventDefault();
      ev.stopImmediatePropagation();
      console.warn('[Smart UI] la fila elegida no estaba seleccionada; corrigiendo antes de Asignar');
      seleccionarFila(v);
      let n = 0;
      const t = setInterval(() => {
        if (estaSeleccionada(v)) {
          clearInterval(t);
          reintentando = true;
          clicReal(asignar);
          setTimeout(() => { reintentando = false; }, 500);
        } else if (++n > 20) {
          clearInterval(t);
          smxFallo('no pude seleccionar la clase ' + (nombres[v] || v));
        }
      }, 100);
    }, true); // fase de captura: corre antes que el sistema

    const ES_CLASE = t => /\b(CLASE|CLASS|LESSON|LE[ÇC]ON|LEZIONE|AULA|LEKTION)\s+\d+/i.test(t);
    const TOMADA = e => /tomad/i.test(e);

    /* ---------- Resumen para la pantalla de inicio (smxResumen) ----------
       Solo clase, fecha, hora y sede: nada de nombre ni documento. */
    let sondeando = false;
    const filasGrid = () => [...document.querySelectorAll(`${T} tbody tr[data-gxrow]`)];
    // "29/11/26 18:00" → { fecha: '2026-11-29', hora: '18:00' }
    const fechaHora = txt => {
      const m = (txt || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})/);
      if (!m) return null;
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      return { fecha: `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, hora: `${m[4].padStart(2, '0')}:${m[5]}` };
    };
    const tituloSede = t => t.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
    function guardarResumen(todas) {
      if (!sel) return;
      let res; try { res = JSON.parse(localStorage.getItem('smxResumen') || '{}') || {}; } catch (e) { res = {}; }
      const datos = tr => {
        const fh = fechaHora(texto(tr, 11));
        return { nro: parseInt(texto(tr, 4), 10), clase: bonito(texto(tr, 5)), sede: tituloSede(texto(tr, 14)),
          estado: texto(tr, 10), nivel: texto(tr, 3), ...(fh || {}) };
      };
      const v = sel.value;
      if (v === '3') {
        res.programadas = todas.map(datos).filter(d => d.fecha)
          .map(({ nro, clase, fecha, hora, sede }) => ({ nro, clase, fecha, hora, sede, ...(ES_QUIZ(clase) ? { examen: tipoExamen(clase) } : {}) }));
        res.tsProg = Date.now();
      } else if (v === '1') {
        const t = todas.map(datos).filter(d => d.fecha).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).pop();
        const prev = res.ultimaTomada;
        if (t && (!prev || (t.fecha + t.hora) >= (prev.fecha + prev.hora)))
          res.ultimaTomada = { clase: t.clase, fecha: t.fecha, hora: t.hora, sede: t.sede };
        const tom = todas.map(datos).filter(d => d.nro).sort((a, b) => a.nro - b.nro);
        const q = tom.filter(d => ES_QUIZ(d.clase)).pop();
        if (q && (!res.ultQuiz || q.nro >= res.ultQuiz.nro))
          res.ultQuiz = { nro: q.nro, despues: tom.filter(d => ES_CLASE(d.clase) && d.nro > q.nro).length };
      } else if (v === '2') {
        const pend = todas.map(datos).filter(d => !TOMADA(d.estado));
        // "Clase N" y quizzes/exámenes (Smart Zone queda para otra entrega)
        res.pendientes = pend.filter(d => ES_CLASE(d.clase) || ES_QUIZ(d.clase)).slice(0, 3)
          .map(d => ES_QUIZ(d.clase) ? { nro: d.nro, desc: d.clase, examen: tipoExamen(d.clase) } : { nro: d.nro, desc: d.clase });
        const sig = pend.find(d => ES_CLASE(d.clase));
        if (sig) res.nivel = sig.nivel;
        // Próximo quiz/examen y las clases pendientes que van antes (solo lo que se ve en esta página)
        const ex = pend.find(d => ES_QUIZ(d.clase));
        res.proxExamen = ex ? { nro: ex.nro, nombre: ex.clase, tipo: tipoExamen(ex.clase),
          antes: pend.filter(d => ES_CLASE(d.clase) && d.nro < ex.nro).map(d => d.nro) } : null;
      } else return;
      res.ts = Date.now();
      try { localStorage.setItem('smxResumen', JSON.stringify(res)); } catch (e) {}
      try { window.top.smxRepintarInicio && window.top.smxRepintarInicio(); } catch (e) {}
    }
    // Espera a que Smart redibuje la tabla (o 5 s)
    const esperarGrid = () => new Promise(ok => {
      let t2;
      const fin = () => { obs.disconnect(); clearTimeout(t1); clearTimeout(t2); setTimeout(ok, 150); };
      const obs = new MutationObserver(() => { clearTimeout(t2); t2 = setTimeout(fin, 200); });
      obs.observe(gridDiv, { childList: true, subtree: true, characterData: true });
      const t1 = setTimeout(fin, 5000);
    });
    const cambiarFiltro = v => {
      if (!sel || sel.value === v) return Promise.resolve();
      sel.value = v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return esperarGrid();
    };
    // Al abrir: mira Programadas (y si no hay, la última página de Tomadas) y vuelve a Pendientes
    async function sondear() {
      let res; try { res = JSON.parse(localStorage.getItem('smxResumen') || '{}') || {}; } catch (e) { res = {}; }
      if (res.tsProg && Date.now() - res.tsProg < 2 * 60000) return;   // recién revisado
      sondeando = true;
      sessionStorage.setItem('smxFiltro', String(Date.now()));
      smxHTML(lista, esqueletos(3, 'Revisando tus clases…'));
      try {
        await cambiarFiltro('3');
        guardarResumen(filasGrid());
        const hoy = claveFecha(ahora());
        const res2 = JSON.parse(localStorage.getItem('smxResumen') || '{}') || {};
        if (!(res2.programadas || []).some(p => p.fecha >= hoy)) {
          await cambiarFiltro('1');
          const ultima = document.querySelector('.PagingButtonsLast');
          if (ultima && !ultima.classList.contains('gx-grid-paging-disabled')) { clicReal(ultima); await esperarGrid(); }
          guardarResumen(filasGrid());
        }
      } catch (e) {
        console.warn('[Smart UI] no pude revisar tus clases', e);
      } finally {
        sondeando = false;
        await cambiarFiltro('2');
        construirSeguro();
      }
    }

    function construir() {
      const MAX = 5;            // cuántas clases mostrar
      const todas = filasGrid();
      guardarResumen(todas);
      if (sondeando) return;
      const soloPend = sel && sel.value === '2';
      const soloVer = sel && sel.value === '1';   // Tomadas: no hay nada que hacer con ellas
      document.body.classList.toggle('smx-ver', !!soloVer);

      // Quiz pendiente: Smart no deja asignar clases que vengan después de él
      // ("Solo pueden asignarse clases ... posteriores a exámenes y quiz ya tomados").
      let quiz = null;
      const bloqueadas = new Set();
      todas.forEach(tr => {
        const d = texto(tr, 5);
        if (!quiz && ES_QUIZ(d) && !TOMADA(texto(tr, 10))) quiz = tr;
        else if (quiz && (ES_CLASE(d) || ES_QUIZ(d))) bloqueadas.add(tr.dataset.gxrow);
      });
      const nombreQuiz = quiz ? bonito(texto(quiz, 5)) : '';
      // Lo siguiente pendiente del plan (sin contar Smart Zone): ¿es un quiz?
      const siguiente = todas.find(tr => { const d = texto(tr, 5); return (ES_CLASE(d) || ES_QUIZ(d)) && !TOMADA(texto(tr, 10)); });
      const quizPrimero = !!siguiente && siguiente === quiz;

      // Clases y quizzes/exámenes (el quiz se puede elegir: es lo que hay que presentar)
      const filas = todas.filter(tr => ES_CLASE(texto(tr, 5)) || ES_QUIZ(texto(tr, 5))).slice(0, MAX);
      primeraPendiente = null;
      let seleccionada = null;
      filas.forEach(tr => {
        const id = tr.dataset.gxrow;
        nombres[id] = bonito(texto(tr, 5));
        if (!primeraPendiente && texto(tr, 10) === 'Pendiente' && !bloqueadas.has(id)) primeraPendiente = id;
        if (tr.classList.contains('gx-row-selected') && !bloqueadas.has(id)) seleccionada = id;
      });
      if (elegida && !filas.some(tr => tr.dataset.gxrow === elegida && !bloqueadas.has(elegida))) elegida = null;
      elegida = soloVer ? null : (elegida || seleccionada || primeraPendiente ||
        (filas.find(tr => !bloqueadas.has(tr.dataset.gxrow)) || {}).dataset?.gxrow || null);

      const examen = tr => ES_QUIZ(texto(tr, 5)) ? tipoExamen(texto(tr, 5)) : '';
      const ETI_EX = { quiz: 'QUIZ', examen: 'EXAMEN' };
      if (soloVer) smxHTML(lista, filas.map(tr =>
        `<div class="smx-clase ver"><span class="txt"><b>${smxEsc(nombres[tr.dataset.gxrow])}</b>` +
        `<small>${examen(tr) === 'quiz' ? 'Quiz · ' : examen(tr) ? 'Examen · ' : ''}N.º ${parseInt(texto(tr, 4), 10)} en tu plan</small></span><span class="ok">✓ Tomada</span></div>`
      ).join('') || '<div class="smx-vacio">Todavía no tienes clases tomadas.</div>');
      else smxHTML(lista, filas.map(tr => {
        const id = tr.dataset.gxrow, bloq = bloqueadas.has(id);
        const nro = parseInt(texto(tr, 4), 10), estado = texto(tr, 10);
        const ex = examen(tr);
        let det = bloq ? `Primero presenta el ${nombreQuiz}` : `N.º ${nro} en tu plan` + (soloPend ? '' : ` · ${estado}`);
        if (ex && tr === quiz && soloPend) {
          const pendNros = todas.filter(r => ES_CLASE(texto(r, 5)) && !TOMADA(texto(r, 10))).map(r => parseInt(texto(r, 4), 10));
          let rs; try { rs = JSON.parse(localStorage.getItem('smxResumen') || '{}') || {}; } catch (e) { rs = {}; }
          det = textoFaltan(clasesAntesDe({ nro }, pendNros, rs.programadas)) + ` · N.º ${nro}`;
        }
        const sig = id === primeraPendiente && soloPend ? '<span class="sig">Siguiente</span>' : '';
        const attrs = `data-v="${smxEsc(id)}" role="radio" aria-checked="${id === elegida}"${bloq ? ' aria-disabled="true"' : ''}`;
        const cls = bloq ? ' off' : id === elegida ? ' sel' : '';
        if (ex) return `<button type="button" class="smx-clase examen${cls}" ${attrs}>
          <span class="ico">${ICO_QUIZ}</span><span class="txt"><small class="eti">${ETI_EX[ex]} · META DEL NIVEL</small>
          <b>${smxEsc(nombres[id])}</b><small>${smxEsc(det)}</small></span>${sig}<span class="radio"></span></button>`;
        return `<button type="button" class="smx-clase${cls}" ${attrs}>
          <span class="radio"></span><span class="txt"><b>${smxEsc(nombres[id])}</b><small>${smxEsc(det)}</small></span>${sig}</button>`;
      }).join('') || '<div class="smx-vacio">No hay clases para mostrar.</div>');
      lista.setAttribute('role', soloVer ? 'list' : 'radiogroup');

      // Avisos: cierre de fin de semana y quiz pendiente
      let avisos = '';
      if (soloPend && programacionCerrada()) avisos += avisoHTML('smxAvisoHora', 'alto', ...AVISO_CERRADO);
      if (soloPend && quizPrimero) avisos += avisoHTML('smxAvisoQuiz', 'alto', '📝',
        `Te toca presentar el ${nombreQuiz}`,
        'Elígelo abajo y presiona <b>Asignar</b> para agendarlo. Smart no deja programar más clases hasta que aparezca como <b>Tomado</b>.');
      smxHTML(card.querySelector('#smxAvisos'), avisos);

      if (elegida) seleccionarFila(elegida);
      tag.hidden = !(soloPend && elegida && elegida === primeraPendiente);
      // Título según el filtro
      const TITULOS = { '2': '¿Qué clase vas a tomar?', '3': 'Tus clases programadas', '1': 'Clases que ya tomaste', '0': 'Todas tus clases' };
      card.querySelector('.smx-title').textContent = TITULOS[sel && sel.value] || TITULOS['0'];
      pintarChips();
    }

    lista.addEventListener('click', e => {
      const b = e.target.closest('.smx-clase');
      if (!b || b.classList.contains('off') || b.classList.contains('ver')) return;
      elegida = b.dataset.v;
      lista.querySelectorAll('.smx-clase').forEach(x => {
        const si = x.dataset.v === elegida;
        x.classList.toggle('sel', si); x.setAttribute('aria-checked', String(si));
      });
      seleccionarFila(elegida);
      tag.hidden = elegida !== primeraPendiente;
    });

    const construirSeguro = smxSeguro(construir, 'al armar la lista de clases');
    // Barra con ✕ para cerrar la ventana (usa el "Regresar" de Smart)
    document.body.insertBefore(barraCerrar('Programar clase', document.getElementById('BUTTON3'), clicReal), document.body.firstChild);
    cuandoEsteListo(() => {
      if (sel && sel.value === '2') guardarResumen(filasGrid());
      const auto = sessionStorage.getItem('smxAuto') === '1';
      sondear().catch(e => console.warn('[Smart UI] al revisar tus clases', e)).finally(() => {
        avisarListo();
        if (!auto) return;
        // La abrió la carga automática del inicio: avisamos y nos cerramos con "Regresar"
        sessionStorage.removeItem('smxAuto');
        try { window.top.smxFinCarga && window.top.smxFinCarga(); } catch (e) {}
        const reg = document.getElementById('BUTTON3');
        if (reg) clicReal(reg);
      });
      if (!sondeando) { filtrarPendientes(); construirSeguro(); }
      // Cuando el sistema redibuja la tabla (filtro, páginas), reconstruimos el select
      let pendiente = false;
      new MutationObserver(() => {
        if (pendiente) return;
        pendiente = true;
        setTimeout(() => { pendiente = false; construirSeguro(); }, 80);
      }).observe(gridDiv, { childList: true, subtree: true });
      marcaActiva('⚡ Turbo · programar');
    });
    return;
  }

  /* ================= PROGRAMACIÓN DE CLASES (inicio) ================= */
  // Lo original (TABLE1) queda fuera de pantalla: el script sigue haciendo clic en sus botones.
  // La tarjeta de "Próxima clase" usa el resumen que guarda la ventana "Programar clases" (smxResumen).
  if (esProgramacion) {
    insertarCSS(`
      ${FUENTE_CSS}
      body.Form { background: #f5f2ee !important; }
      body, body * { font-family: ${FUENTE} !important; }
      body:not(.smx-orig) #TABLE1 { position: absolute !important; left: -10000px !important; top: 0 !important; width: 900px !important; }
      body.smx-orig .smx-home { display: none; }
      #W0030BUTTON1 { display: none !important; }

      .smx-home { max-width: 560px; margin: 0 auto; padding-bottom: 120px; color: #1f2937; } /* espacio para el botón flotante */
      body:not(.smx-orig) form > p { margin: 0 !important; }   /* <p> vacío de Smart: dejaba un espacio arriba */
      .smx-top { background: #c91312; padding: 10px 12px 64px;   /* mismo rojo del logo de Smart */ display: flex; align-items: center; justify-content: space-between;
        gap: 8px; overflow: hidden; border-radius: 0 0 22px 22px; }
      .smx-logo { height: 64px; overflow: hidden; flex: 1; min-width: 0; }
      .smx-logo img { height: 64px; width: auto; display: block; }
      .smx-iconos { display: flex; gap: 8px; flex: none; }
      .smx-ib { width: 42px; height: 42px; border-radius: 50%; border: none; cursor: pointer; display: flex;
        align-items: center; justify-content: center; background: rgba(255,255,255,.16); color: #fff; }
      .smx-ib:hover { background: rgba(255,255,255,.28); }
      .smx-ib svg { width: 20px; height: 20px; }
      .smx-saludo { margin: -52px 16px 0; color: #fff; }
      .smx-saludo h1 { margin: 0; font-size: 22px; font-weight: 700; line-height: 1.2; color: #fff; }
      .smx-saludo p { margin: 2px 0 0; font-size: 13px; opacity: .9; }
      .smx-hc { background: #fff; border-radius: 20px; padding: 18px; margin: 14px 12px 0; border: 1px solid #ece7e1; }
      .smx-hc.flota { box-shadow: 0 12px 30px rgba(0,0,0,.10); border: none; }
      .smx-hc-cab { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; }
      .smx-eti { font-size: 11px; font-weight: 700; color: ${ROJO}; letter-spacing: .08em; text-transform: uppercase; }
      .smx-eti.gris { color: #6b7280; }
      .smx-pill { background: #fdecec; color: ${ROJO}; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
      .smx-pill.verde { background: #eef5d9; color: #4d6b12; }
      .smx-prox { display: flex; gap: 14px; align-items: center; }
      .smx-cal { flex: none; width: 60px; height: 64px; border-radius: 14px; background: ${ROJO}; color: #fff;
        display: flex; flex-direction: column; align-items: center; justify-content: center; }
      .smx-cal.gris { background: #ebe6e0; color: #1f2937; }
      .smx-cal small { font-size: 11px; font-weight: 600; text-transform: uppercase; }
      .smx-cal b { font-size: 24px; font-weight: 700; line-height: 1; }
      .smx-prox h2 { margin: 0; font-size: 20px; font-weight: 700; }
      .smx-prox p { margin: 2px 0 0; font-size: 13px; color: #6b7280; }
      .smx-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }
      .smx-btns.uno { grid-template-columns: 1fr; }
      .smx-b { display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 12px; padding: 12px;
        font-size: 14px; font-weight: 600; cursor: pointer; text-decoration: none; border: 1px solid #e5e7eb; background: #fff; color: #1f2937; }
      .smx-b.prim { background: ${ROJO}; border-color: ${ROJO}; color: #fff; }
      .smx-b:hover { filter: brightness(.96); }
      .smx-acc { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 12px 0; }
      .smx-a { background: #fff; border: 1px solid #ece7e1; border-radius: 18px; padding: 14px 6px; cursor: pointer;
        display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #1f2937; }
      .smx-a:hover { border-color: ${ROJO}; }
      .smx-a span { width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
      .smx-a svg { width: 22px; height: 22px; }
      .smx-plan-niv { display: flex; gap: 8px; }
      .smx-niv { flex: 1; text-align: center; padding: 9px 0; border-radius: 10px; background: #f3f1ee; font-size: 14px;
        font-weight: 600; color: #6b7280; }
      .smx-niv.act { background: ${ROJO}; color: #fff; }
      .smx-sec { display: flex; justify-content: space-between; align-items: baseline; margin: 20px 16px 8px; }
      .smx-sec h3 { margin: 0; font-size: 17px; font-weight: 700; }
      .smx-sec button { background: none; border: none; color: ${ROJO}; font-size: 14px; font-weight: 600; text-decoration: underline; cursor: pointer; }
      .smx-item { display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid #ece7e1; border-radius: 16px;
        padding: 12px 14px; margin: 0 12px 8px; cursor: pointer; width: calc(100% - 24px); text-align: left; }
      .smx-item:hover { border-color: ${ROJO}; }
      .smx-item .n { flex: none; width: 44px; height: 44px; border-radius: 12px; background: #f3f1ee; color: #6b7280;
        display: flex; align-items: center; justify-content: center; font-size: 14px; }
      .smx-item .t { flex: 1; min-width: 0; }
      .smx-item b { display: block; font-size: 15px; }
      .smx-item small { color: #6b7280; font-size: 12px; }
      .smx-item .flecha { color: ${ROJO}; font-size: 20px; }
      .smx-exa { display: flex; align-items: center; gap: 14px; width: calc(100% - 24px); margin: 14px 12px 0; padding: 16px;
        text-align: left; cursor: pointer; background: #eef5d9; color: #1f2937; border: 1px solid #d6e6ad; border-radius: 20px; }
      .smx-exa:hover { border-color: #4d6b12; }
      .smx-anillo { position: relative; flex: none; width: 68px; height: 68px; }
      .smx-anillo svg { width: 68px; height: 68px; display: block; transform: rotate(-90deg); }
      .smx-anillo .c { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: ${ROJO}; }
      .smx-anillo b { font-size: 22px; line-height: 1; font-weight: 700; }
      .smx-anillo small { font-size: 10px; color: #6b7280; }
      .smx-exa .t { flex: 1; min-width: 0; }
      .smx-exa .t small { display: block; font-size: 11px; font-weight: 700; color: #4d6b12; letter-spacing: .08em; text-transform: uppercase; }
      .smx-exa .t b { display: block; font-size: 17px; }
      .smx-exa .det { display: block; font-size: 13px; color: #4b5563; margin-top: 1px; }
      .smx-exa .flecha { font-size: 24px; color: #4d6b12; }
      .smx-item.examen { border-color: #d6e6ad; background: #eef5d9; }
      .smx-item.examen .n { background: ${ROJO}; color: #fff; border-radius: 50%; }
      .smx-item.examen .n svg { width: 22px; height: 22px; }
      .smx-item.examen small { color: #4d6b12; font-weight: 600; }
      .smx-nota { font-size: 11px; color: #9ca3af; margin: 10px 0 0; }
      .smx-volver { position: fixed; top: 10px; left: 10px; z-index: 100000; border: none; border-radius: 999px;
        background: #1f2937; color: #fff; padding: 8px 14px; font: 600 13px system-ui, sans-serif; cursor: pointer; }
      body:not(.smx-orig) .smx-volver { display: none; }

      /* Menú lateral: solo en PC */
      .smx-side { display: none; }
      @media (min-width: 900px) {
        .smx-home { max-width: none; display: grid; grid-template-columns: 260px minmax(0, 1fr); min-height: 100vh; padding-bottom: 0; }
        .smx-side { display: flex; flex-direction: column; gap: 22px; position: sticky; top: 0; height: 100vh;
          background: #c91312; padding: 20px 16px 80px; box-sizing: border-box; }
        .smx-side-logo { height: 64px; overflow: hidden; border-radius: 12px; }
        .smx-side-logo img { height: 64px; width: auto; display: block; }
        .smx-side nav { display: flex; flex-direction: column; gap: 6px; flex: 1; }
        .smx-side nav button { display: flex; align-items: center; gap: 12px; border: none; background: none; color: #fff;
          font-size: 15px; font-weight: 500; padding: 12px 14px; border-radius: 12px; cursor: pointer; text-align: left; }
        .smx-side nav button svg { width: 20px; height: 20px; flex: none; }
        .smx-side nav button:hover { background: rgba(255,255,255,.12); }
        .smx-side nav button.act { background: #fff; color: ${ROJO}; font-weight: 600; }
        .smx-side-user { display: flex; align-items: center; gap: 10px; background: rgba(0,0,0,.14); border-radius: 16px; padding: 12px; color: #fff; }
        .smx-side-user .av { flex: none; width: 40px; height: 40px; border-radius: 50%; background: #a3c23a; color: #1f2937;
          display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; }
        .smx-side-user div { flex: 1; min-width: 0; }
        .smx-side-user b { display: block; font-size: 14px; }
        .smx-side-user div button { background: none; border: none; color: #fff; font-size: 12px; text-decoration: underline; padding: 0; cursor: pointer; opacity: .9; }
        .smx-side-user .salir { background: none; border: none; color: #fff; cursor: pointer; padding: 4px; }
        .smx-side-user .salir svg { width: 20px; height: 20px; }
        .smx-main { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 18px; align-content: start;
          padding: 32px 32px 90px; max-width: 1180px; }
        .smx-top, .smx-acc { display: none; }
        .smx-saludo { grid-column: 1 / -1; margin: 0; color: #1f2937; }
        .smx-saludo h1 { color: #1f2937; font-size: 30px; }
        .smx-saludo p { color: #6b7280; font-size: 14px; }
        .smx-hc { margin: 0; }
        #smxPorProg { grid-column: 1 / -1; }
        .smx-exa { margin: 0; width: 100%; }
        #smxExamen:empty { display: none; }
        .smx-sec { margin: 6px 0 10px; }
        .smx-item { margin: 0 0 8px; width: 100%; }
      }

      /* Carga automática: la ventana de Smart se abre por debajo, sin verse */
      body.smx-cargando .gx-popup, body.smx-cargando .gx-mask { opacity: 0 !important; pointer-events: none !important; }
      .smx-carga { position: fixed; inset: 0; z-index: 100002; background: #f5f2ee; display: flex; flex-direction: column;
        align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; }
      .smx-carga img { width: min(260px, 70vw); border-radius: 14px; }
      .smx-carga p { margin: 0; font-size: 15px; color: #4b5563; }
      .smx-carga small { font-size: 12px; color: #9ca3af; }
      .smx-spin { width: 38px; height: 38px; border-radius: 50%; border: 4px solid #ebe6e0; border-top-color: ${ROJO};
        animation: smxGira .8s linear infinite; }
      @keyframes smxGira { to { transform: rotate(360deg); } }
    `);

    cuandoEsteListo(() => {
      marcaActiva('⚡ Turbo · programación');
      const $id = id => document.getElementById(id);
      const iniciar = $id('W0030BUTTON1');
      const clicReal = el => el && ['mousedown', 'mouseup', 'click'].forEach(tipo =>
        el.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window, button: 0 })));
      const filasPlan = () => [...document.querySelectorAll('#W0030Grid1ContainerDiv tbody tr[data-gxrow]')];
      const celdaVisible = tr => [...tr.querySelectorAll('td')].find(td => getComputedStyle(td).display !== 'none') || tr;
      // Datos de cada plan (fila de la tabla de Smart). No se busca un texto fijo como "ING":
      // el idioma sale de las primeras letras del código, así sirve para Inglés, Francés, etc.
      const planesDOM = () => filasPlan().map(tr => {
        const r = tr.dataset.gxrow;
        const cod = (document.getElementById('span_W0030TMPCODART_' + r)?.textContent || '').trim();
        const desc = (document.getElementById('span_W0030TMPDESART_' + r)?.textContent || '').trim();
        return { tr, row: r, cod, desc, idioma: idiomaDe(cod, desc) };
      });

      // "+ Programar clase": selecciona el plan e Inicia (abre la ventana de Smart).
      // Con varios planes (p. ej. Inglés y Francés) primero pregunta cuál.
      function abrirProgramar(btn) {
        if (!iniciar) return smxFallo('no encontré el botón Iniciar');
        const planes = planesDOM();
        if (planes.length > 1) return elegirPlan(planes, btn);
        iniciarPlan(planes[0], btn);
      }
      function iniciarPlan(plan, btn) {
        if (window.smxLoaderModal) window.smxLoaderModal('Abriendo tus clases…', 10000);
        try { localStorage.setItem('smxIdioma', plan ? plan.idioma : idiomaDe(codPlan, descPlan)); } catch (e) {}
        if (!plan) { clicReal(iniciar); return; }
        if (btn) btn.disabled = true;
        clicReal(celdaVisible(plan.tr));
        let n = 0;
        const t = setInterval(() => {
          // Busca de nuevo la fila por si Smart la redibujó
          const actual = filasPlan().find(tr => tr.dataset.gxrow === plan.row);
          if ((actual && actual.classList.contains('gx-row-selected')) || ++n > 20) {
            clearInterval(t);
            if (!(actual && actual.classList.contains('gx-row-selected')))
              console.warn('[Smart UI] el plan', plan.cod, 'no quedó seleccionado; presiono Iniciar igual');
            clicReal(iniciar);
            setTimeout(() => { if (btn) btn.disabled = false; }, 1500);
          }
        }, 100);
      }
      // Menú pequeño para escoger plan (solo aparece si hay más de uno)
      function elegirPlan(planes, btn) {
        document.getElementById('smxElegirPlan')?.remove();
        const m = document.createElement('div');
        m.id = 'smxElegirPlan';
        smxHTML(m, `<div class="smx-ep" role="dialog" aria-label="¿Qué idioma vas a programar?">
          <h3>¿Qué vas a programar?</h3>
          ${planes.map((p, i) => `<button type="button" data-i="${i}"><b>${smxEsc(p.idioma)}</b><small>${smxEsc(p.cod + (p.desc ? ' · ' + p.desc : ''))}</small></button>`).join('')}
          <button type="button" class="cancelar">Cancelar</button></div>`);
        document.body.appendChild(m);
        m.addEventListener('click', e => {
          const b = e.target.closest('button');
          if (e.target === m || (b && b.classList.contains('cancelar'))) return m.remove();
          if (!b) return;
          m.remove();
          iniciarPlan(planes[+b.dataset.i], btn);
        });
      }
      insertarCSS(`
        #smxElegirPlan { position: fixed; inset: 0; z-index: 100002; background: rgba(17,24,39,.45);
          display: flex; align-items: center; justify-content: center; padding: 16px; }
        #smxElegirPlan .smx-ep { background: #fff; border-radius: 18px; padding: 20px; width: min(420px, 100%);
          display: flex; flex-direction: column; gap: 8px; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
        #smxElegirPlan h3 { margin: 0 0 6px; font-size: 18px; color: #1f2937; }
        #smxElegirPlan button { text-align: left; border: 1px solid #e5e7eb; background: #fff; border-radius: 12px;
          padding: 12px 14px; cursor: pointer; font-family: inherit; }
        #smxElegirPlan button:hover { border-color: ${ROJO}; }
        #smxElegirPlan button b { display: block; font-size: 15px; color: #1f2937; }
        #smxElegirPlan button small { font-size: 12px; color: #6b7280; }
        #smxElegirPlan .cancelar { text-align: center; background: #f3f4f6; border: none; color: #374151; }
      `);
      // Horario y Plan de estudios: se muestran en la pantalla original de Smart
      function abrirOriginal(id) {
        document.body.classList.add('smx-orig');
        clicReal($id(id));
      }

      /* ---------- Datos de la página (no se guardan) ---------- */
      const nombreCompleto = ($id('span_vUSUNOMBRE')?.textContent || '').trim();
      const palabras = nombreCompleto.split(/\s+/).filter(Boolean);
      // Smart escribe "APELLIDO APELLIDO NOMBRE(S)": saludamos con los nombres
      const nombres = (palabras.length >= 3 ? palabras.slice(2) : palabras)
        .map(w => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
      const documento = ($id('span_W0030vPERNUMDOC')?.textContent || '').trim();
      // El plan sale de la tabla; si aún no está pintada, del JSON escondido que GeneXus usa para pintarla
      let planJSON = [];
      try { planJSON = JSON.parse(document.querySelector('input[name="W0030Grid1ContainerDataV"]')?.value || '[]')[0] || []; } catch (e) {}
      const codPlan = ($id('span_W0030TMPCODART_0001')?.textContent || planJSON[2] || '').trim();
      const descPlan = ($id('span_W0030TMPDESART_0001')?.textContent || planJSON[3] || '').trim();
      const niveles = ((descPlan.match(/-\s*([A-C][12](?:\s*(?:,|Y)\s*[A-C][12])*)/i) || [])[1] || '')
        .split(/\s*(?:,|Y)\s*/i).map(x => x.toUpperCase()).filter(Boolean);
      const horas = (descPlan.match(/(\d+)\s*H\b/i) || [])[1];

      /* ---------- Estructura ---------- */
      const ICO = {
        casa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
        salir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h11"/></svg>',
        prog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg>',
        reloj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        libro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/></svg>'
      };
      const home = document.createElement('div');
      home.className = 'smx-home';
      const banner = $id('IMAGE1')?.getAttribute('src') || '';
      const iniciales = ((palabras[2] || palabras[0] || '')[0] || '') + ((palabras[0] || '')[0] || '');
      const corto = [palabras[2] || '', palabras[0] || ''].filter(Boolean).map(w => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
      smxHTML(home, `
        <aside class="smx-side">
          <div class="smx-side-logo">${banner ? `<img src="${smxEsc(banner)}" alt="Academia de Idiomas Smart">` : ''}</div>
          <nav>
            <button type="button" class="act">${ICO.casa}Inicio</button>
            <button type="button" id="smxNavProg">${ICO.prog}Programar clase</button>
            <button type="button" id="smxNavHor">${ICO.reloj}Mi horario</button>
            <button type="button" id="smxNavPlan">${ICO.libro}Plan de estudios</button>
          </nav>
          <div class="smx-side-user"><span class="av">${smxEsc(iniciales.toUpperCase())}</span>
            <div><b>${smxEsc(corto)}</b><button type="button" id="smxNavMenu">Menú de Smart</button></div>
            <button type="button" class="salir" id="smxNavSalir" title="Salir" aria-label="Salir">${ICO.salir}</button></div>
        </aside>
        <div class="smx-main">
        <div class="smx-top">
          <div class="smx-logo">${banner ? `<img src="${smxEsc(banner)}" alt="Academia de Idiomas Smart">` : ''}</div>
          <div class="smx-iconos">
            <button type="button" class="smx-ib" id="smxCasa" title="Página principal" aria-label="Página principal">${ICO.casa}</button>
            <button type="button" class="smx-ib" id="smxSalir" title="Salir" aria-label="Salir">${ICO.salir}</button>
          </div>
        </div>
        <div class="smx-saludo"><h1>Hola, ${smxEsc(nombres || 'bienvenido')} 👋</h1>${documento ? `<p>Documento ${smxEsc(documento)}</p>` : ''}</div>
        <div class="smx-hc flota" id="smxProxima"></div>
        <div id="smxExamen"></div>
        <div class="smx-acc">
          <button type="button" class="smx-a" id="smxAccProg"><span style="background:#fdecec;color:${ROJO}">${ICO.prog}</span>Programar</button>
          <button type="button" class="smx-a" id="smxAccHor"><span style="background:#e6f2ef;color:#2f7d6b">${ICO.reloj}</span>Horario</button>
          <button type="button" class="smx-a" id="smxAccPlan"><span style="background:#eef5d9;color:#4d6b12">${ICO.libro}</span>Plan de estudios</button>
        </div>
        ${niveles.length ? `<div class="smx-hc"><div class="smx-hc-cab"><h3 style="margin:0;font-size:17px">Tu plan</h3>
          <span style="font-size:12px;color:#6b7280">${smxEsc(idiomaDe(codPlan, descPlan) + ' · ' + codPlan + (horas ? ' · ' + horas + ' h' : ''))}</span></div>
          <div class="smx-plan-niv" id="smxNiveles"></div></div>` : ''}
        <div id="smxPorProg"></div>
        </div>`);
      const volver = document.createElement('button');
      volver.type = 'button'; volver.className = 'smx-volver'; volver.textContent = '← Volver al inicio';
      volver.addEventListener('click', () => document.body.classList.remove('smx-orig'));
      document.body.appendChild(volver);
      const t1 = $id('TABLE1');
      t1.parentNode.insertBefore(home, t1);
      const $h = id => home.querySelector('#' + id);
      $h('smxCasa').addEventListener('click', () => clicReal($id('IMAGE3')));
      $h('smxSalir').addEventListener('click', () => clicReal($id('SALIR')));
      $h('smxAccProg').addEventListener('click', e => abrirProgramar(e.currentTarget));
      $h('smxAccHor').addEventListener('click', () => abrirOriginal('BUTTON2'));
      $h('smxAccPlan').addEventListener('click', () => abrirOriginal('BUTTON7'));
      $h('smxNavProg').addEventListener('click', e => abrirProgramar(e.currentTarget));
      $h('smxNavHor').addEventListener('click', () => abrirOriginal('BUTTON2'));
      $h('smxNavPlan').addEventListener('click', () => abrirOriginal('BUTTON7'));
      $h('smxNavMenu').addEventListener('click', () => clicReal($id('IMAGE3')));
      $h('smxNavSalir').addEventListener('click', () => clicReal($id('SALIR')));

      /* ---------- Próxima clase / última tomada (desde smxResumen) ---------- */
      const DIAS3 = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
      const h12 = hhmm => { const [H, M] = hhmm.split(':').map(Number); return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H >= 12 ? 'p. m.' : 'a. m.'}`; };
      const mas90 = hhmm => { const [H, M] = hhmm.split(':').map(Number); const t = H * 60 + M + 90; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
      const aFecha = (f, h) => { const [y, m, d] = f.split('-').map(Number); const [H, M] = (h || '00:00').split(':').map(Number); return new Date(y, m - 1, d, H, M); };
      const leer = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
      const enc = encodeURIComponent;

      function pintarInicio() {
        const res = leer('smxResumen') || {};
        const n = ahora();
        // Programadas que aún no terminan (+ la reserva recién hecha con la UI)
        const prog = (res.programadas || []).slice();
        const r = leer('smxReserva');
        if (r && r.estado === 'ok' && r.fecha && r.ini && !prog.some(p => p.fecha === r.fecha && p.hora === r.ini))
          prog.push({ clase: r.clase, fecha: r.fecha, hora: r.ini, sede: r.sede });
        const futuras = prog.filter(p => p.fecha && p.hora && aFecha(p.fecha, mas90(p.hora)) > n)
          .sort((a, b) => aFecha(a.fecha, a.hora) - aFecha(b.fecha, b.hora));
        const prox = futuras[0];
        const tom = res.ultimaTomada;
        const caja = $h('smxProxima');
        const cuando = f => {
          const d0 = new Date(n); d0.setHours(0, 0, 0, 0);
          const dif = Math.round((aFecha(f) - d0) / 86400000);
          return dif === 0 ? 'Hoy' : dif === 1 ? 'Mañana' : dif === -1 ? 'Ayer' : dif > 1 ? `En ${dif} días` : `Hace ${-dif} días`;
        };
        if (prox) {
          const f = aFecha(prox.fecha, prox.hora);
          const destino = destinoSede(prox.sede || '');
          const ini = prox.hora, fin = mas90(prox.hora);
          smxHTML(caja, `
            <div class="smx-hc-cab"><span class="smx-eti">Próxima clase</span><span class="smx-pill">${cuando(prox.fecha)}</span></div>
            <div class="smx-prox"><div class="smx-cal"><small>${DIAS3[f.getDay()]}</small><b>${f.getDate()}</b></div>
              <div><h2>${h12(ini)} – ${h12(fin)}</h2><p>${smxEsc((prox.clase || 'Clase') + (prox.sede ? ' · Sede ' + prox.sede : ''))}</p></div></div>
            <div class="smx-btns">
              <a class="smx-b prim" href="https://www.google.com/maps/dir/?api=1&destination=${enc(destino)}" target="_blank" rel="noopener">Cómo llegar</a>
              <button type="button" class="smx-b" data-a="prog">Ver mis clases</button>
            </div>${futuras.length > 1 ? `<p class="smx-nota">Tienes ${futuras.length} clases programadas.</p>` : ''}`);
        } else if (tom && tom.fecha) {
          const f = aFecha(tom.fecha, tom.hora);
          smxHTML(caja, `
            <div class="smx-hc-cab"><span class="smx-eti gris">Última clase tomada</span><span class="smx-pill verde">✓ ${cuando(tom.fecha)}</span></div>
            <div class="smx-prox"><div class="smx-cal gris"><small>${DIAS3[f.getDay()]}</small><b>${f.getDate()}</b></div>
              <div><h2>${smxEsc(tom.clase || 'Clase')}</h2><p>${f.getDate()} de ${MESES[f.getMonth()]}${smxEsc(tom.sede ? ' · Sede ' + tom.sede : '')}</p></div></div>
            <div class="smx-btns uno"><button type="button" class="smx-b prim" data-a="prog">+ Programar la siguiente</button></div>
            <p class="smx-nota">No tienes clases programadas.</p>`);
        } else {
          smxHTML(caja, `
            <div class="smx-hc-cab"><span class="smx-eti">Tus clases</span></div>
            <div class="smx-prox"><div><h2>Programa tu próxima clase</h2>
              <p>Cuando abras <b>Programar</b>, revisamos tus clases y aquí verás la próxima.</p></div></div>
            <div class="smx-btns uno"><button type="button" class="smx-b prim" data-a="prog">+ Programar clase</button></div>`);
        }
        if (res.ts) smxHTMLAlFinal(caja, `<p class="smx-nota">Actualizado ${new Date(res.ts).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>`);
        caja.querySelectorAll('[data-a="prog"]').forEach(b => b.addEventListener('click', () => abrirProgramar(b)));

        // Próximo quiz/examen: cuántas clases faltan (o cuándo es, si ya está programado)
        const ex = res.proxExamen;
        const exProg = ex && futuras.find(p => (p.nro && p.nro === ex.nro) || p.clase === ex.nombre);
        const cajaEx = $h('smxExamen');
        if (ex) {
          const faltan = clasesAntesDe(ex, ex.antes, res.programadas);
          const nombreTipo = ex.tipo === 'quiz' ? 'quiz' : 'examen';
          // Tramo: clases entre el último quiz tomado y este (tomadas después de aquel + las que faltan)
          let total = 0;
          if (res.ultQuiz && res.ultQuiz.nro < ex.nro) {
            total = Math.max(res.ultQuiz.despues + faltan, res.tramo && res.tramo.nro === ex.nro ? res.tramo.total : 0);
            if (!res.tramo || res.tramo.nro !== ex.nro || res.tramo.total !== total) {
              res.tramo = { nro: ex.nro, total };
              try { localStorage.setItem('smxResumen', JSON.stringify(res)); } catch (e) {}
            }
          }
          const hechas = total ? total - faltan : 0;
          let etiqueta, det, centro, avance;
          if (exProg) {
            const f = aFecha(exProg.fecha, exProg.hora);
            etiqueta = `${nombreTipo} programado`; centro = '<b>✓</b>'; avance = 1;
            det = `${cuando(exProg.fecha)}, ${DIAS3[f.getDay()].toLowerCase()} ${f.getDate()} de ${MESES[f.getMonth()]} · ${h12(exProg.hora)}`;
          } else if (faltan === 0) {
            etiqueta = `¡Te toca tu ${nombreTipo}!`; centro = '<b>¡Ya!</b>'; avance = 1;
            det = 'Prográmalo ya';
          } else {
            etiqueta = `Camino a tu ${nombreTipo}`; centro = `<b>${faltan}</b><small>${faltan === 1 ? 'clase' : 'clases'}</small>`;
            avance = total ? hechas / total : 0;
            det = total && hechas > 0 ? `Llevas ${hechas} de ${total} clases.${faltan <= 2 ? ' ¡Ya casi!' : ''}`
              : `Te ${faltan === 1 ? 'falta 1 clase' : `faltan ${faltan} clases`} para presentarlo`;
          }
          const C = 188.5; // 2πr con r = 30
          smxHTML(cajaEx, `<button type="button" class="smx-exa" data-a="prog">
            <span class="smx-anillo"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" fill="#fff" stroke="#f6d5d6" stroke-width="7"/>
              <circle cx="36" cy="36" r="30" fill="none" stroke="${ROJO}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(avance * C).toFixed(1)} ${C}"${avance ? '' : ' opacity="0"'}/></svg>
              <span class="c">${centro}</span></span>
            <span class="t"><small class="eti">${smxEsc(etiqueta)}</small><b>${smxEsc(ex.nombre)}</b><span class="det">${smxEsc(det)}</span></span>
            <span class="flecha">›</span></button>`);
          cajaEx.querySelector('[data-a="prog"]').addEventListener('click', e => abrirProgramar(e.currentTarget));
        } else smxHTML(cajaEx, '');

        // Niveles del plan (el actual sale del nivel de la siguiente pendiente, p. ej. INGA2 → A2)
        const nivAct = ((res.nivel || '').match(/([A-C][12])$/i) || [])[1];
        const nv = $h('smxNiveles');
        if (nv) smxHTML(nv, niveles.map(x => `<div class="smx-niv${x === (nivAct || '').toUpperCase() ? ' act' : ''}">${smxEsc(x)}</div>`).join(''));

        // Por programar
        const pend = (res.pendientes || []).filter(p => p.examen || /^Clase \d+/i.test(p.desc)).slice(0, 3);
        smxHTML($h('smxPorProg'), pend.length ? `
          <div class="smx-sec"><h3>Por programar</h3><button type="button" data-a="prog">Ver todas</button></div>
          ${pend.map(p => `<button type="button" class="smx-item${p.examen ? ' examen' : ''}" data-a="prog"><span class="n">${p.examen ? ICO_QUIZ : p.nro}</span>
            <span class="t"><b>${smxEsc(p.desc)}</b><small>${p.examen === 'quiz' ? 'Quiz · sin programar' : p.examen ? 'Examen · sin programar' : 'Sin programar'}</small></span><span class="flecha">›</span></button>`).join('')}` : '');
        $h('smxPorProg').querySelectorAll('[data-a="prog"]').forEach(b => b.addEventListener('click', () => abrirProgramar(b)));
      }
      const pintarSeguro = smxSeguro(pintarInicio, 'al pintar el inicio');
      pintarSeguro();

      /* ---------- Carga automática de tus clases ----------
         Si el resumen tiene más de 10 min, abrimos "Programar clases" por debajo (sin verse),
         esa ventana revisa Programadas/Tomadas, se cierra sola y avisa con smxFinCarga(). */
      const FRESCO = 10 * 60000;
      const res0 = leer('smxResumen') || {};
      const ultimoAuto = +sessionStorage.getItem('smxAutoTs') || 0;
      if (iniciar && (!res0.tsProg || Date.now() - res0.tsProg > FRESCO) && Date.now() - ultimoAuto > 60000) {
        sessionStorage.setItem('smxAutoTs', String(Date.now()));
        sessionStorage.setItem('smxAuto', '1');
        const carga = document.createElement('div');
        carga.className = 'smx-carga';
        carga.setAttribute('role', 'status');
        smxHTML(carga, `${banner ? `<img src="${smxEsc(banner)}" alt="Smart">` : ''}<div class="smx-spin"></div>
          <p>${nombres ? `Hola, ${smxEsc(nombres.split(' ')[0])}. ` : ''}Estamos trayendo tus clases…</p><small>Esto tarda unos segundos.</small>`);
        document.body.appendChild(carga);
        document.body.classList.add('smx-cargando');
        let listo = false;
        const terminar = () => {
          if (listo) return; listo = true;
          sessionStorage.removeItem('smxAuto');
          pintarSeguro();
          setTimeout(() => { carga.remove(); document.body.classList.remove('smx-cargando'); }, 300);
        };
        window.smxFinCarga = terminar;
        abrirProgramar();
        // Plan B: si algo se demora, cerramos la ventana de Smart y mostramos lo que tengamos
        setTimeout(() => {
          if (listo) return;
          console.warn('[Smart UI] la carga automática se demoró; muestro lo que hay');
          try {
            const d = document.querySelector('iframe[id^="gxp"]')?.contentDocument;
            const reg = d && d.getElementById('BUTTON3');
            if (reg) clicReal(reg);
          } catch (e) {}
          terminar();
        }, 20000);
      }
      // La ventana "Programar clases" (iframe) actualiza smxResumen → repintamos solos
      window.addEventListener('storage', e => { if (e.key === 'smxResumen' || e.key === 'smxReserva') pintarSeguro(); });
      window.smxRepintarInicio = pintarSeguro;
    });
    return;
  }

  // Otra página de Smart (p. ej. el login): reinicia el salto automático
  sessionStorage.removeItem('smartAutoProg');
  cuandoEsteListo(() => marcaActiva('⚡ Turbo · otra página'));
}

// Si hay dos copias instaladas (la extensión y Tampermonkey), arranca solo la primera
if (!window.smxTurboCargado) {
  window.smxTurboCargado = true;
  const smxArrancar = smxSeguro(smxPrincipal, 'al iniciar');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', smxArrancar);
  else smxArrancar();
}
