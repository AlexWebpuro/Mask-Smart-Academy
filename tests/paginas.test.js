const test = require('node:test');
const assert = require('node:assert');
const { cargar, correr, esperar } = require('./helpers');

test('Programación (wv0527): "Programar" selecciona el plan y presiona Iniciar', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  let iniciado = false;
  w.document.getElementById('W0030BUTTON1').addEventListener('click', () => { iniciado = true; });
  correr(w);
  await esperar(400);
  const btn = w.document.getElementById('smxAccProg');
  assert.ok(btn, 'debe existir el botón Programar');
  btn.click();
  await esperar(600);
  assert.ok(iniciado, 'debe presionar Iniciar');
});

test('Inicio (wv0527): saludo, próxima clase, plan y por programar', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(), nivel: 'INGA2',
    programadas: [{ clase: 'Clase 20', fecha: '2026-11-21', hora: '06:00', sede: 'Fiesta Suba' }],
    ultimaTomada: { clase: 'Clase 19', fecha: '2026-11-18', hora: '18:00', sede: 'Fiesta Suba' },
    pendientes: [{ nro: 120, desc: 'Smart Zone – A2' }, { nro: 123, desc: 'Clase 21' }]
  }));
  correr(w);
  await esperar(400);
  const d = w.document;
  assert.ok(/^Hola, /.test(d.querySelector('.smx-saludo h1').textContent));
  const prox = d.getElementById('smxProxima').textContent;
  assert.ok(/Próxima clase/.test(prox) && /Mañana/.test(prox) && /6:00 a\. m\. – 7:30 a\. m\./.test(prox) && /Clase 20 · Sede Fiesta Suba/.test(prox), prox);
  assert.ok(d.querySelector('.smx-niv.act') && d.querySelector('.smx-niv.act').textContent === 'A2');
  const items = [...d.querySelectorAll('#smxPorProg .smx-item')].map(b => b.querySelector('b').textContent);
  assert.deepStrictEqual(items, ['Clase 21'], 'sin Smart Zone');
  assert.ok(d.getElementById('smxCasa') && d.getElementById('smxSalir'));
});

test('Inicio (wv0527): sin programadas muestra la última clase tomada', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(), programadas: [{ clase: 'Clase 18', fecha: '2026-11-10', hora: '06:00', sede: 'Fiesta Suba' }],
    ultimaTomada: { clase: 'Clase 19', fecha: '2026-11-18', hora: '18:00', sede: 'Fiesta Suba' }
  }));
  correr(w);
  await esperar(400);
  const prox = w.document.getElementById('smxProxima').textContent;
  assert.ok(/Última clase tomada/.test(prox) && /Clase 19/.test(prox), prox);
});

test('Inicio (wv0527): sin datos recientes, pantalla de carga y abre Programar por debajo', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.localStorage.removeItem('smxResumen');
  let iniciado = false;
  w.document.getElementById('W0030BUTTON1').addEventListener('click', () => { iniciado = true; });
  correr(w);
  await esperar(700);
  const d = w.document;
  assert.ok(d.querySelector('.smx-carga'), 'pantalla de carga');
  assert.ok(d.body.classList.contains('smx-cargando'), 'la ventana de Smart se abre sin verse');
  assert.ok(iniciado, 'abre Programar por debajo');
  w.smxFinCarga(); // lo que hace la ventana "Programar clases" al terminar
  await esperar(400);
  assert.strictEqual(d.querySelector('.smx-carga'), null);
  assert.ok(!d.body.classList.contains('smx-cargando'));
  w.close();
});

test('Programar clases (wv0613): lista de clases y quiz (sin select nativo), chips y aviso del quiz', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  w.smxAhora = '2026-11-20T10:00'; // viernes en la mañana
  correr(w);
  await esperar(400);
  const d = w.document;
  assert.strictEqual(d.querySelector('select#smxClase'), null, 'ya no hay select nativo');
  const items = [...d.querySelectorAll('.smx-clase')];
  assert.strictEqual(items.length, 5);
  const nombres = items.map(b => b.querySelector('b').textContent);
  assert.deepStrictEqual(nombres, ['Clase 36', 'Quiz Units 7·8 – A2', 'Clase 37', 'Clase 38', 'Clase 39']);
  // El quiz se ve distinto (etiqueta y clase "examen") y se puede elegir
  assert.ok(items[1].classList.contains('examen') && !items[1].classList.contains('off'));
  assert.ok(items[1].querySelector('.ico svg') && /QUIZ · META DEL NIVEL/.test(items[1].querySelector('.eti').textContent), 'ícono y etiqueta del quiz');
  assert.ok(!items[0].classList.contains('examen'));
  // En el plan: Clase 36 → Quiz Units 7·8 → Clase 37…: la 36 elegida, lo de después del quiz bloqueado
  assert.ok(items[0].classList.contains('sel'), 'Clase 36 elegida');
  assert.ok(items.slice(2).every(b => b.classList.contains('off')), 'las clases después del quiz quedan bloqueadas');
  assert.strictEqual(d.getElementById('smxAvisoQuiz'), null, 'lo siguiente es la Clase 36, no el quiz: sin aviso');
  assert.ok(d.querySelector('.smx-filtro') && /Estado de tus clases/.test(d.querySelector('.smx-filtro').textContent));
  items[2].click(); // bloqueada: no cambia la elección
  await esperar(50);
  assert.ok(items[0].classList.contains('sel'));
  assert.ok(d.querySelector('.smx-bar button[aria-label="Cerrar"]'), 'barra con ✕');
  const chips = [...d.querySelectorAll('.smx-chip')].map(c => c.textContent);
  assert.deepStrictEqual(chips, ['Pendientes', 'Programadas', 'Tomadas', 'Todas']);
  d.querySelectorAll('.smx-chip')[1].click();
  await esperar(100);
  assert.strictEqual(d.getElementById('vTPEAPROBO').value, '3');
  assert.strictEqual(d.querySelector('.smx-title').textContent, 'Tus clases programadas');
});

test('Programar clases (wv0613): si lo siguiente pendiente es un quiz, aviso jerárquico', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  w.smxAhora = '2026-11-20T10:00';
  // La Clase 36 ya se tomó → lo siguiente pendiente es el Quiz Units 7·8
  w.document.querySelector('#Grid1ContainerTbl tr[data-gxrow="0004"] td[data-colindex="10"]').textContent = 'Tomada';
  correr(w);
  await esperar(400);
  const d = w.document;
  const quiz = d.getElementById('smxAvisoQuiz');
  assert.ok(quiz && /Te toca presentar el Quiz Units 7·8/.test(quiz.textContent), 'aviso del quiz');
  // El quiz es lo siguiente: queda elegido, con "Siguiente", y la fila de Smart seleccionada para Asignar
  const sel = d.querySelector('.smx-clase.sel');
  assert.ok(sel && sel.classList.contains('examen') && /Quiz Units 7·8/.test(sel.textContent) && /Siguiente/.test(sel.textContent));
  assert.ok(/Es lo siguiente en tu plan/.test(sel.textContent), 'el quiz dice que es lo siguiente');
  assert.ok(d.querySelector('#Grid1ContainerTbl tr[data-gxrow="0005"]').classList.contains('gx-row-selected'));
  d.getElementById('BUTTON1').click();
  assert.strictEqual(w.localStorage.getItem('smxClaseElegida'), 'Quiz Units 7·8 – A2');
});

test('Selección de clases (wv0614a): un quiz va a "Programar exámenes" y no cambia la sede habitual', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  w.localStorage.setItem('smxClaseElegida', 'Quiz Units 7·8 – A2');
  w.localStorage.setItem('smxSede', '7');
  w.localStorage.setItem('smxHora', '06:00');
  w.smxAhora = '2026-11-20T10:00';
  correr(w);
  await esperar(500);
  const d = w.document;
  assert.strictEqual(d.getElementById('vREGCONREG').value, '70', 'opción de exámenes/quizzes');
  assert.ok(/exámenes se programan en esta opción/.test(d.getElementById('smxSedeHint').textContent));
  assert.ok(d.getElementById('smxTagSede').hidden, 'no dice "Tu sede habitual"');
  assert.strictEqual(d.querySelector('.smx-sum-clase span').textContent, 'Quiz');
  d.querySelectorAll('.smx-hour')[4].click();
  await esperar(200);
  assert.strictEqual(d.getElementById('smxConfirm').textContent, 'Confirmar quiz');
  d.getElementById('smxConfirm').click();
  await esperar(400);
  assert.strictEqual(w.localStorage.getItem('smxSede'), '7', 'la sede habitual no cambia');
  assert.strictEqual(w.localStorage.getItem('smxHora'), '06:00');
  w.dispatchEvent(new w.Event('pagehide'));
  assert.ok(/¡Quiz programado!/.test(d.getElementById('smxReservaPanel').textContent));
});

test('Inicio (wv0527): un quiz pendiente sale en "Por programar" marcado distinto', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(), nivel: 'INGA2',
    pendientes: [{ nro: 141, desc: 'Quiz Units 7·8 – A2', examen: 'quiz' }, { nro: 143, desc: 'Clase 37' }]
  }));
  correr(w);
  await esperar(400);
  const items = [...w.document.querySelectorAll('#smxPorProg .smx-item')];
  assert.deepStrictEqual(items.map(b => b.querySelector('b').textContent), ['Quiz Units 7·8 – A2', 'Clase 37']);
  assert.ok(items[0].classList.contains('examen') && /Quiz · sin programar/.test(items[0].textContent));
  assert.ok(!items[1].classList.contains('examen'));
});

test('Programar clases (wv0613): en Tomadas la lista es solo para ver', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  w.sessionStorage.setItem('smxFiltro', String(Date.now())); // que no cambie el filtro a Pendientes
  w.document.getElementById('vTPEAPROBO').value = '1';
  correr(w);
  await esperar(400);
  const d = w.document;
  assert.ok(d.querySelectorAll('.smx-clase.ver').length > 0);
  assert.strictEqual(d.querySelectorAll('.smx-clase .radio, .smx-clase.sel').length, 0, 'nada para elegir');
  assert.ok(d.body.classList.contains('smx-ver'), 'Asignar y Cancelar escondidos');
});

test('Programar clases (wv0613): sábado desde las 4 p. m. avisa que no se puede programar', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  w.smxAhora = '2026-11-21T16:05'; // sábado
  correr(w);
  await esperar(400);
  assert.ok(w.document.getElementById('smxAvisoHora'), 'aviso de horario cerrado');
});

test('Selección de clases (wv0614a): días, horas, confirmar y panel de éxito', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  let confirmado = false;
  w.document.getElementById('BUTTON1').addEventListener('click', () => { confirmado = true; });
  w.localStorage.setItem('smxClaseElegida', 'Clase 36');
  w.smxAhora = '2026-11-20T10:00';
  correr(w);
  await esperar(500);
  const d = w.document;
  assert.strictEqual(d.querySelectorAll('.smx-day').length, 2);
  assert.strictEqual(d.querySelectorAll('.smx-hour').length, 6);
  assert.strictEqual(d.getElementById('smxSedeInput').value, 'Fiesta Suba');
  d.querySelectorAll('.smx-hour')[4].click(); // 6:00 p. m.
  await esperar(200);
  assert.strictEqual(d.getElementById('smxSumHora').textContent, '6:00 p. m. – 7:30 p. m.');
  d.getElementById('smxConfirm').click();
  await esperar(400);
  assert.ok(confirmado, 'debe presionar Confirmar');
  assert.strictEqual(w.localStorage.getItem('smxHora'), '18:00');
  w.dispatchEvent(new w.Event('pagehide')); // la ventana se cierra = reserva OK
  const panel = d.getElementById('smxReservaPanel');
  assert.ok(panel, 'debe aparecer el panel de clase programada');
  const gcal = [...panel.querySelectorAll('a')].find(a => a.href.includes('calendar.google.com'));
  assert.ok(gcal.href.includes('dates=20261120T230000Z/20261121T003000Z'), 'hora de Bogotá → UTC');
});

test('Interruptor: con la UI apagada no se modifica la página', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  w.localStorage.setItem('smxUiOff', '1');
  correr(w);
  await esperar(300);
  assert.strictEqual(w.document.querySelector('.smx-wrap'), null);
});

test('Selección de clases (wv0614a): domingos y festivos se ven cerrados y no se pueden elegir', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  w.smxAhora = '2026-12-07T10:00'; // lunes
  const opts = w.document.querySelector('select#vDIA').options;
  opts[0].text = 'Lunes 07/12/26'; opts[1].text = 'Martes 08/12/26'; // 8 de diciembre: festivo
  correr(w);
  await esperar(500);
  const d = w.document;
  const dias = [...d.querySelectorAll('.smx-day')];
  assert.ok(!dias[0].classList.contains('off'));
  assert.ok(dias[1].classList.contains('off') && /Festivo/.test(dias[1].textContent));
  assert.ok(/no abre domingos ni festivos/.test(d.getElementById('smxAvisoDia').textContent));
  dias[1].click();
  await esperar(100);
  assert.strictEqual(d.querySelector('select#vDIA').value, opts[0].value, 'no cambia a un día cerrado');
});

test('Selección de clases (wv0614a): domingo no deja confirmar', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  w.smxAhora = '2026-11-22T09:00'; // domingo
  correr(w);
  await esperar(500);
  const d = w.document;
  assert.ok(d.getElementById('smxAvisoHora'));
  d.querySelectorAll('.smx-hour')[0].click();
  await esperar(100);
  assert.ok(d.getElementById('smxConfirm').disabled, 'Confirmar deshabilitado');
});

test('Red de seguridad: si algo falla aparece el botón para ver la versión normal', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  w.MutationObserver = function () { throw new Error('roto a propósito'); };
  correr(w);
  await esperar(400);
  const caja = w.document.getElementById('smxFallo');
  assert.ok(caja, 'aviso de fallo');
  assert.ok(caja.querySelector('[data-a="normal"]'));
});

test('Interruptor de modo Turbo: uno solo, con estado encendido/apagado', async () => {
  let w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  correr(w);
  await esperar(300);
  const sw = w.document.getElementById('smxInterruptor');
  assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
  assert.match(sw.textContent, /Modo Turbo.*Encendido/);
  assert.strictEqual(w.document.querySelectorAll('.smx-badge').length, 0, 'sin etiquetas extra');
  assert.strictEqual(w.document.getElementById('smxTanqueo'), null, 'sin enlace mientras no haya URL');
  w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.localStorage.setItem('smxUiOff', '1');
  correr(w);
  await esperar(300);
  assert.strictEqual(w.document.getElementById('smxInterruptor').getAttribute('aria-checked'), 'false');
  assert.match(w.document.getElementById('smxInterruptor').textContent, /Apagado/);
});

test('Ventanas: loader al abrir Programar y se quita cuando la ventana avisa que está lista', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  correr(w);
  await esperar(400);
  const d = w.document;
  d.getElementById('smxAccProg').click();
  await esperar(50);
  const caja = d.querySelector('.smx-mload');
  assert.ok(caja && !caja.hidden, 'loader visible');
  assert.ok(/Abriendo tus clases/.test(caja.textContent));
  w.smxModalListo();
  await esperar(250);
  assert.ok(caja.hidden, 'loader oculto');
  w.close();
});

test('Programar clases (wv0613): al cambiar de filtro se ven esqueletos, no un texto suelto', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  correr(w);
  await esperar(400);
  w.document.querySelectorAll('.smx-chip')[1].click();
  assert.ok(w.document.querySelectorAll('#smxClase .smx-skel').length >= 3);
});

// Pinta en la tabla del plan las filas que GeneXus dibujaría (el fixture la trae vacía)
function pintarPlanes(w, planes) {
  const div = w.document.getElementById('W0030Grid1ContainerDiv');
  div.innerHTML = `<table><tbody>${planes.map(([cod, desc], i) => {
    const r = String(i + 1).padStart(4, '0');
    return `<tr data-gxrow="${r}"><td><span id="span_W0030TMPCODART_${r}">${cod}</span></td>` +
      `<td><span id="span_W0030TMPDESART_${r}">${desc}</span></td></tr>`;
  }).join('')}</tbody></table>`;
}

test('Programación (wv0527): un plan de Francés funciona igual que uno de Inglés', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  pintarPlanes(w, [['FRAA1B2', 'FRA-A1, A2, B1 Y B2 PLAN 600H']]);
  let iniciado = false;
  w.document.getElementById('W0030BUTTON1').addEventListener('click', () => { iniciado = true; });
  correr(w);
  await esperar(400);
  w.document.getElementById('smxAccProg').click();
  await esperar(600);
  assert.strictEqual(w.document.getElementById('smxElegirPlan'), null, 'con un solo plan no pregunta');
  assert.ok(w.document.querySelector('tr[data-gxrow="0001"]').classList.contains('gx-row-selected'));
  assert.ok(iniciado, 'debe presionar Iniciar');
  assert.strictEqual(w.localStorage.getItem('smxIdioma'), 'Francés');
});

test('Programación (wv0527): con Inglés y Francés pregunta cuál y selecciona ese plan', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  pintarPlanes(w, [['INGA2C1', 'ING-A2, B1, B2 Y C1 PLAN 744H'], ['FRAA1B2', 'FRA-A1, A2, B1 Y B2 PLAN 600H']]);
  let iniciado = false;
  w.document.getElementById('W0030BUTTON1').addEventListener('click', () => { iniciado = true; });
  correr(w);
  await esperar(400);
  const d = w.document;
  d.getElementById('smxAccProg').click();
  await esperar(100);
  const menu = d.getElementById('smxElegirPlan');
  assert.ok(menu, 'debe preguntar qué plan');
  const opciones = [...menu.querySelectorAll('button[data-i] b')].map(b => b.textContent);
  assert.deepStrictEqual(opciones, ['Inglés', 'Francés']);
  assert.ok(!iniciado, 'no debe iniciar antes de elegir');
  menu.querySelector('button[data-i="1"]').click();
  await esperar(600);
  assert.ok(d.querySelector('tr[data-gxrow="0002"]').classList.contains('gx-row-selected'), 'debe quedar el de Francés');
  assert.ok(iniciado);
  assert.strictEqual(w.localStorage.getItem('smxIdioma'), 'Francés');
});

test('Login (alumnos.aspx): tarjeta Turbo con los campos reales de Smart, sin tocar la contraseña', async () => {
  const w = cargar('alumnos-login.html', 'alumnos.aspx');
  correr(w);
  await esperar(400);
  const d = w.document;
  const tarjeta = d.querySelector('.smx-lg');
  assert.ok(tarjeta, 'debe existir la tarjeta de login');
  // Son los MISMOS campos de Smart (movidos), dentro del formulario original
  const usu = d.getElementById('vUSUCOD'), pass = d.getElementById('vPASS');
  assert.ok(tarjeta.contains(usu) && tarjeta.contains(pass));
  assert.ok(d.getElementById('MAINFORM').contains(tarjeta), 'la tarjeta va dentro del formulario');
  assert.strictEqual(d.querySelectorAll('#vPASS').length, 1, 'no se duplica el campo');
  assert.strictEqual(d.getElementById('BUTTON1').value, 'Ingresar');
  assert.ok(tarjeta.contains(d.getElementById('BUTTON2')));
  // Mostrar / ocultar contraseña
  const ver = d.getElementById('smxLgVer');
  ver.click();
  assert.strictEqual(pass.type, 'text');
  ver.click();
  assert.strictEqual(pass.type, 'password');
  // El botón Ingresar sigue siendo el de Smart
  let enviado = false;
  d.getElementById('BUTTON1').addEventListener('click', () => { enviado = true; });
  d.getElementById('BUTTON1').click();
  assert.ok(enviado);
  assert.strictEqual(w.sessionStorage.getItem('smartAutoProg'), null);
});

test('Aviso "Información" (msje.aspx): imagen ajustada, Continuar presiona el Regresar de Smart', async () => {
  const w = cargar('msje-informacion.html', 'msje.aspx?gxPopupLevel%3D0%3B');
  let regreso = 0;
  w.document.getElementById('BUTTON1').addEventListener('click', () => { regreso++; });
  correr(w);
  await esperar(400);
  const d = w.document;
  const img = d.querySelector('.smx-info-cuerpo img');
  assert.ok(img, 'la imagen del aviso se muestra como imagen ajustable');
  assert.match(img.getAttribute('src'), /Resources\/im2\.jpeg$/);
  assert.strictEqual(getComputedStyleSafe(w, d.getElementById('TABLE1')), 'none');
  d.querySelector('.smx-info-ok').click();
  assert.strictEqual(regreso, 1, 'Continuar presiona el Regresar original');
  d.querySelector('.smx-bar button').click();
  assert.strictEqual(regreso, 2, 'la ✕ también');
});

function getComputedStyleSafe(w, el) { return w.getComputedStyle(el).display; }

test('Selección de clases (wv0614a): la sede elegida muestra ciudad y enlace al mapa', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  correr(w);
  await esperar(500);
  const d = w.document;
  const caja = d.getElementById('smxSedeDir');
  assert.ok(caja && !caja.hidden, 'debe verse la ubicación de la sede');
  assert.match(caja.textContent, /Fiesta Suba/);
  assert.match(caja.textContent, /Bogotá/);
  const a = caja.querySelector('a');
  assert.ok(a.href.startsWith('https://www.google.com/maps/search/'));
  assert.ok(decodeURIComponent(a.href).includes('Smart Academia de Idiomas FIESTA SUBA, Bogotá'));
  // En la lista, cada sede física trae su ciudad; las de Medellín no dicen Bogotá
  d.getElementById('smxSedeInput').dispatchEvent(new w.Event('focus'));
  const opts = [...d.querySelectorAll('.smx-opt')];
  const pob = opts.find(o => /^Poblado/.test(o.textContent));
  assert.ok(pob && /Medellín/.test(pob.textContent));
  const online = opts.find(o => /Smart Online/i.test(o.textContent));
  assert.ok(online && !online.querySelector('small'), 'las opciones en línea no llevan ciudad');
});

test('Enlaces externos (Maps, Waze, calendario) se abren en una ventana nueva', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  const abiertos = [];
  w.open = (url, destino) => { abiertos.push([url, destino]); return {}; };
  correr(w);
  await esperar(500);
  const d = w.document;
  // Enlace "Ver en el mapa" de la sede
  const mapa = d.querySelector('#smxSedeDir a');
  mapa.click();
  assert.strictEqual(abiertos.length, 1);
  assert.ok(abiertos[0][0].startsWith('https://www.google.com/maps/'));
  assert.strictEqual(abiertos[0][1], '_blank');
  // Un enlace externo cualquiera, aunque no traiga target
  const a = d.createElement('a');
  a.href = 'https://waze.com/ul?q=prueba';
  a.textContent = 'Waze';
  d.body.appendChild(a);
  a.click();
  assert.strictEqual(abiertos.length, 2);
  assert.strictEqual(a.target, '_blank');
  // Un enlace de la misma Smart no se toca
  const propio = d.createElement('a');
  propio.href = 'wv0480.aspx';
  d.body.appendChild(propio);
  propio.addEventListener('click', ev => ev.preventDefault());
  propio.click();
  assert.strictEqual(abiertos.length, 2);
});

test('Programar clases (wv0613): la tarjeta del quiz dice cuántas clases faltan y lo guarda para el inicio', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  w.smxAhora = '2026-11-20T10:00';
  correr(w);
  await esperar(400);
  const quiz = w.document.querySelector('.smx-clase.examen');
  assert.ok(/Falta 1 clase/.test(quiz.textContent), quiz.textContent);   // la Clase 36 va antes
  const res = JSON.parse(w.localStorage.getItem('smxResumen'));
  assert.deepStrictEqual(res.proxExamen, { nro: 141, nombre: 'Quiz Units 7·8 – A2', tipo: 'quiz', antes: [140] });
});

test('Inicio (wv0527): tarjeta del próximo quiz con las clases que faltan (pendientes + programadas)', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(), nivel: 'INGA2',
    programadas: [{ nro: 138, clase: 'Clase 34', fecha: '2026-11-21', hora: '06:00', sede: 'Fiesta Suba' }],
    proxExamen: { nro: 141, nombre: 'Quiz Units 7·8 – A2', tipo: 'quiz', antes: [139, 140] },
    pendientes: []
  }));
  correr(w);
  await esperar(400);
  const caja = w.document.querySelector('#smxExamen .smx-exa');
  assert.ok(caja, 'tarjeta del próximo quiz');
  assert.strictEqual(caja.querySelector('.smx-anillo .c').textContent, '3clases');
  assert.strictEqual(caja.querySelector('.eti').textContent, 'Camino a tu quiz');
  assert.ok(/Quiz Units 7·8/.test(caja.textContent) && /Te faltan 3 clases para presentarlo/.test(caja.textContent), caja.textContent);
});

test('Inicio (wv0527): si el quiz ya está programado, dice cuándo', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(),
    programadas: [{ nro: 141, clase: 'Quiz Units 7·8 – A2', examen: 'quiz', fecha: '2026-11-21', hora: '18:00', sede: 'X' }],
    proxExamen: { nro: 141, nombre: 'Quiz Units 7·8 – A2', tipo: 'quiz', antes: [] }
  }));
  correr(w);
  await esperar(400);
  const caja = w.document.querySelector('#smxExamen .smx-exa');
  assert.strictEqual(caja.querySelector('.eti').textContent, 'quiz programado');
  assert.ok(/Mañana, sáb 21 de noviembre · 6:00 p\. m\./.test(caja.textContent), caja.textContent);
});

test('Inicio (wv0527): el anillo muestra cuántas clases llevas desde el último quiz', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  w.smxAhora = '2026-11-20T10:00';
  w.localStorage.setItem('smxResumen', JSON.stringify({
    ts: Date.now(), tsProg: Date.now(),
    ultQuiz: { nro: 130, despues: 3 },
    proxExamen: { nro: 141, nombre: 'Quiz Units 7·8 – A2', tipo: 'quiz', antes: [140] }
  }));
  correr(w);
  await esperar(400);
  const caja = w.document.querySelector('#smxExamen .smx-exa');
  assert.ok(/Llevas 3 de 4 clases\. ¡Ya casi!/.test(caja.textContent), caja.textContent);
  const arco = caja.querySelectorAll('.smx-anillo circle')[1];
  assert.strictEqual(arco.getAttribute('stroke-dasharray'), '141.4 188.5', '3/4 del anillo');
  assert.deepStrictEqual(JSON.parse(w.localStorage.getItem('smxResumen')).tramo, { nro: 141, total: 4 });
});

test('Texto de Smart con etiquetas HTML se muestra como texto, sin ejecutarse', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  // Simula una descripción de clase "maliciosa" en la tabla de Smart
  const celda = w.document.querySelector('#Grid1ContainerTbl tbody tr td[data-colindex="5"] span');
  celda.textContent = '2. CLASE 99 <img src=x onerror="window.__hack=1">';
  correr(w);
  await esperar(400);
  const d = w.document;
  assert.strictEqual(d.querySelector('.smx-card img[src="x"], .smx-clase img'), null, 'no se crea ninguna imagen');
  assert.strictEqual(w.__hack, undefined);
  assert.ok([...d.querySelectorAll('.smx-clase b')].some(b => b.textContent.includes('<img')), 'se ve como texto');
});
