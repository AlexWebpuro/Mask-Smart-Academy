const test = require('node:test');
const assert = require('node:assert');
const { cargar, correr, esperar } = require('./helpers');

test('Programación (wv0527): botón "+ Programar clase" selecciona el plan y presiona Iniciar', async () => {
  const w = cargar('wv0527-programacion.html', 'wv0527.aspx');
  let iniciado = false;
  w.document.getElementById('W0030BUTTON1').addEventListener('click', () => { iniciado = true; });
  correr(w);
  await esperar(400);
  const btn = w.document.querySelector('.smx-prog-btn');
  assert.ok(btn, 'debe existir el botón');
  btn.click();
  await esperar(600);
  assert.ok(iniciado, 'debe presionar Iniciar');
});

test('Programar clases (wv0613): select con 5 clases "Clase N" y chips de filtro', async () => {
  const w = cargar('wv0613-programar.html', 'wv0613.aspx');
  correr(w);
  await esperar(400);
  const d = w.document;
  const opciones = [...d.getElementById('smxClase').options].map(o => o.text);
  assert.strictEqual(opciones.length, 5);
  assert.ok(opciones.every(t => /Clase \d+/.test(t)), opciones.join(', '));
  const chips = [...d.querySelectorAll('.smx-chip')].map(c => c.textContent);
  assert.deepStrictEqual(chips, ['Pendientes', 'Programadas', 'Tomadas', 'Todas']);
  chips && d.querySelectorAll('.smx-chip')[1].click();
  await esperar(100);
  assert.strictEqual(d.getElementById('vTPEAPROBO').value, '3');
  assert.strictEqual(d.querySelector('.smx-title').textContent, 'Tus clases programadas');
});

test('Selección de clases (wv0614a): días, horas, confirmar y panel de éxito', async () => {
  const w = cargar('wv0614a-seleccion.html', 'wv0614a.aspx');
  let confirmado = false;
  w.document.getElementById('BUTTON1').addEventListener('click', () => { confirmado = true; });
  w.localStorage.setItem('smxClaseElegida', 'Clase 36');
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
