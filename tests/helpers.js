// Carga una página de ejemplo de Smart (tests/fixtures) en jsdom y le aplica el userscript.
// Simula lo mínimo del sistema GeneXus: que un clic en una fila la marque como seleccionada.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'smart-mejorado.user.js'), 'utf8');

function cargar(fixture, pagina) {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', fixture), 'utf8');
  const dom = new JSDOM(html, {
    url: `https://schoolpack.smart.edu.co/idiomas/${pagina}`,
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.gx = {};                                   // el script espera a que exista window.gx
  w.document.body.style.opacity = '1';         // GeneXus muestra la página al terminar de cargar
  w.URL.createObjectURL = () => 'blob:prueba'; // jsdom no lo trae
  w.console.log = w.console.warn = () => {};
  // La revisión de Programadas/Tomadas espera a que Smart redibuje la tabla (aquí no pasa): se da por hecha
  w.localStorage.setItem('smxResumen', JSON.stringify({ tsProg: Date.now() }));
  w.document.addEventListener('click', e => {
    const tr = e.target.closest && e.target.closest('tr[data-gxrow]');
    if (!tr) return;
    tr.closest('tbody').querySelectorAll('tr.gx-row-selected').forEach(r => r.classList.remove('gx-row-selected'));
    tr.classList.add('gx-row-selected');
  });
  return w;
}

const correr = w => w.eval(SCRIPT);
const esperar = ms => new Promise(r => setTimeout(r, ms));

module.exports = { cargar, correr, esperar };
