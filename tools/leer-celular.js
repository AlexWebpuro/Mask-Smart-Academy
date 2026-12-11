#!/usr/bin/env node
// Lee el HTML de la pestaña de Smart abierta en Firefox del celular (Android) y lo guarda en un archivo.
//
// Antes:
//   1. Celular conectado por USB (`adb devices` lo muestra como "device").
//   2. Firefox del celular → ⋮ → Configuración → "Depuración remota vía USB" activada.
//   3. adb forward tcp:6000 localabstract:org.mozilla.firefox/firefox-debugger-socket
// Uso:
//   node tools/leer-celular.js            → guarda celular-<página>.html
//   node tools/leer-celular.js login.html → guarda en login.html
//
// Usa el protocolo de depuración remota de Firefox (paquetes "longitud:JSON").
// Solo LEE la página: no escribe nada en el celular. El archivo sale sin contraseñas, sin lo escrito
// en los campos y sin tokens; pero si estás logueado puede traer tu nombre y documento en el texto.

const net = require('net');
const fs = require('fs');

const PUERTO = 6000;
const salida = process.argv[2];

const sock = net.connect(PUERTO, '127.0.0.1');
let buf = Buffer.alloc(0);
const esperando = [];   // [{ filtro, ok }]
const sueltos = [];     // paquetes que llegaron antes de que alguien los esperara
const fallar = msg => { console.error('✗ ' + msg); process.exit(1); };
setTimeout(() => fallar('No hubo respuesta en 20 s. ¿Firefox del celular está abierto y en primer plano?'), 20000).unref();

sock.on('error', e => fallar(`No me pude conectar a localhost:${PUERTO} (${e.code}).\n` +
  '  Revisa `adb devices` y corre:\n  adb forward tcp:6000 localabstract:org.mozilla.firefox/firefox-debugger-socket'));

sock.on('data', d => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const dos = buf.indexOf(':');
    if (dos < 0) return;
    const largo = parseInt(buf.slice(0, dos).toString(), 10);
    if (buf.length < dos + 1 + largo) return;
    const paquete = JSON.parse(buf.slice(dos + 1, dos + 1 + largo).toString('utf8'));
    buf = buf.slice(dos + 1 + largo);
    const i = esperando.findIndex(e => e.filtro(paquete));
    if (i >= 0) esperando.splice(i, 1)[0].ok(paquete);
    else sueltos.push(paquete);
  }
});

const enviar = obj => { const s = Buffer.from(JSON.stringify(obj), 'utf8'); sock.write(s.length + ':'); sock.write(s); };
const recibir = filtro => new Promise(ok => {
  const i = sueltos.findIndex(filtro);
  if (i >= 0) return ok(sueltos.splice(i, 1)[0]);
  esperando.push({ filtro, ok });
});
const pedir = async (to, type, extra = {}) => {
  const r = recibir(p => p.from === to && !p.type);   // la respuesta directa no trae "type"
  enviar({ to, type, ...extra });
  const p = await r;
  if (p.error) fallar(`${type}: ${p.error} ${p.message || ''}`);
  return p;
};

(async () => {
  await recibir(p => p.from === 'root');           // saludo inicial
  const { tabs = [] } = await pedir('root', 'listTabs');
  if (!tabs.length) fallar('Firefox del celular no tiene pestañas abiertas.');
  const tab = tabs.find(t => /smart\.edu\.co/.test(t.url || '')) || tabs.find(t => t.selected) || tabs[0];
  console.log(`✓ Pestaña: ${tab.title || ''}\n  ${tab.url}`);

  const { frame } = await pedir(tab.actor, 'getTarget');
  const consola = frame.consoleActor;

  // Evalúa en la página: tamaño de pantalla + HTML completo
  const evaluar = async codigo => {
    const r = await pedir(consola, 'evaluateJSAsync', { text: codigo });
    const fin = await recibir(p => p.type === 'evaluationResult' && p.resultID === r.resultID);
    if (fin.exceptionMessage) fallar('Error en la página: ' + fin.exceptionMessage);
    let v = fin.result;
    if (v && v.type === 'longString') {
      const { substring } = await pedir(v.actor, 'substring', { start: 0, end: v.length });
      v = substring;
    }
    return v;
  };

  const info = await evaluar('JSON.stringify({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ' +
    'turbo: localStorage.getItem("smxUiOff") === "1" ? "apagado" : "encendido" })');
  console.log('  Pantalla y estado: ' + info);
  // Copia ANONIMIZADA: GeneXus guarda lo que escribiste en atributos data-gxoldvalue (¡incluida la
  // contraseña!) y tokens en GXState. Se quitan antes de guardar. Las ventanas emergentes de Smart son
  // iframes: también se copian (una por archivo).
  const limpiar = `(doc => {
    const c = doc.documentElement.cloneNode(true);
    c.querySelectorAll('[data-gxoldvalue]').forEach(e => e.removeAttribute('data-gxoldvalue'));
    c.querySelectorAll('input').forEach(e => {
      if (!/^(hidden|button|submit|checkbox|radio)$/i.test(e.type)) e.setAttribute('value', '');
    });
    const gs = c.querySelector('[name="GXState"]');
    if (gs) gs.setAttribute('value', '{}');
    c.querySelectorAll('#smxModo').forEach(e => e.remove());
    return '<!DOCTYPE html>\\n' + c.outerHTML;
  })`;
  const html = await evaluar(`${limpiar}(document)`);
  const nMarcos = await evaluar(`[...document.querySelectorAll('iframe')].filter(f => { try { return !!f.contentDocument; } catch (e) { return false; } }).length`);
  const marcos = [];
  for (let i = 0; i < nMarcos; i++) {
    marcos.push(await evaluar(`${limpiar}([...document.querySelectorAll('iframe')].filter(f => { try { return !!f.contentDocument; } catch (e) { return false; } })[${i}].contentDocument)`));
  }

  const pagina = ((tab.url || '').match(/\/([a-z0-9]+)\.aspx/i) || [])[1] || 'pagina';
  const archivo = salida || `celular-${pagina}.html`;
  fs.writeFileSync(archivo, html);
  console.log(`✓ Guardado ${archivo} (${Math.round(html.length / 1024)} KB)`);
  marcos.forEach((m, i) => {
    const a = archivo.replace(/(\.html?)?$/i, `-ventana${i + 1}.html`);
    fs.writeFileSync(a, m);
    console.log(`✓ Ventana emergente ${i + 1}: ${a} (${Math.round(m.length / 1024)} KB)`);
  });
  sock.end();
  process.exit(0);
})().catch(e => fallar(e.stack || String(e)));
