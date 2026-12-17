# CLAUDE.md — Mask Smart Academy

Contexto para Claude Code. Responde siempre en **español** (Colombia). El dueño del proyecto es
**Alex Monroy**: dile Alex.

## Qué es

Un **userscript de Tampermonkey** (`smart-mejorado.user.js`) que pone una interfaz más simple encima
del sistema de programación de clases de la Academia de Idiomas Smart
(`https://schoolpack.smart.edu.co/idiomas/...`). No es oficial de Smart. Es un piloto para Alex y
sus cercanos, en PC (Chrome/Edge/Firefox) y en Android (Firefox + Tampermonkey).

Reglas que no se negocian:
- La interfaz **no reemplaza** la lógica de Smart: los controles originales se esconden (no se
  borran) y el script hace clic en ellos. El sistema sigue haciendo todo.
- **Nunca** leer, guardar ni enviar contraseñas o datos del estudiante a otro lado. Solo se guarda en
  `localStorage` lo necesario (sede/hora habituales, interruptor, última reserva).
- Alex pedirá permiso a Smart antes de compartirlo ampliamente.

## Cómo se distribuye

- Se instala desde el raw de GitHub:
  `https://raw.githubusercontent.com/AlexWebpuro/Mask-Smart-Academy/main/smart-mejorado.user.js`
- La cabecera tiene `@updateURL`/`@downloadURL` → Tampermonkey se actualiza solo desde `main`.
- **Sube `@version` en cada cambio** que vaya a `main` (si no cambia, nadie recibe la actualización).
  Usa semver: `0.x.0` funcionalidad nueva, `0.x.y` arreglos.
- Copia el script a `android-app/app/src/main/assets/smart-ui.js` cuando cambie (o deja que el
  workflow lo haga al compilar).

## El sistema de Smart (GeneXus)

Es una app **GeneXus C# 16** muy antigua: tablas con anchos fijos, IDs generados, y el `<body>` en
`opacity:0` hasta que termina de cargar. Puntos clave aprendidos:

- **Esperar a que cargue**: `cuandoEsteListo()` espera `window.gx` y `opacity != 0`.
- **Clics**: el sistema NO reacciona a `el.click()` simple en filas de tabla. Hay que mandar
  `mousedown` + `mouseup` + `click` (`clicReal()`). Para botones también se usa `clicReal`.
- **Fila seleccionada** = la fila tiene la clase `gx-row-selected`. Antes de presionar un botón que
  depende de la fila (Asignar, Confirmar, Iniciar) **verificar** que la fila correcta esté marcada.
- **Selects**: cambiar `value` y disparar `change` (con `bubbles: true`); el sistema recarga por AJAX.
  Por eso se usan `MutationObserver` para repintar la interfaz propia.
- Las ventanas emergentes son **iframes** (`iframe#gxp0_ifrm`) de la misma origen. El script corre
  también dentro de ellos (Tampermonkey sin `@noframes`).

### Páginas

| Página | Qué es | Detección en el script | IDs útiles |
|---|---|---|---|
| `alumnos.aspx` | Login | existen `#vUSUCOD` y `#vPASS` | `vUSUCOD` usuario, `vPASS` contraseña, `BUTTON1` Confirmar, `BUTTON2` Recordar clave. Los campos se MUEVEN a la tarjeta Turbo (dentro de `MAINFORM`) |
| `msje.aspx` | Ventana "Información" que sale al iniciar sesión (aviso con imagen) | `msje.aspx` en la URL, o `iframe[name=EMBPAGE1]` + título "Información" | `EMBPAGE1` (iframe con la imagen, 790 px), `BUTTON1` Regresar (sigue al menú). Se muestra la imagen ajustada y un botón "Continuar" |
| `wv0480.aspx` | Menú principal | `#IMAGE18` + título "Menú" | `IMAGE18` (Programación), `SALIR` |
| `wv0527.aspx` | Programación de clases | `#TEXTBLOCK17` = "Programación…" | `W0030BUTTON1` (Iniciar), `#W0030Grid1ContainerDiv` (plan) |
| `wv0613.aspx` | Ventana "Programar clases" | texto "Estado de las clases" | `vTPEAPROBO` (filtro 0 Todos, 1 Tomadas, 2 Pendientes, 3 Programadas), `BUTTON1` Asignar, `BUTTON2` Cancelar, `BUTTON3` Regresar, `#Grid1ContainerTbl` (col 4 nro, 5 descripción, 10 estado) |
| `wv0614a.aspx` | Ventana "Selección de clases" | existe `#vREGCONREG` y `select#vDIA` | `vREGCONREG` (sede), `select#vDIA` (solo hoy y mañana), `BUTTON1` Confirmar, `BUTTON3` Regresar, grid col 1 nro, 2 hora inicio, 3 hora fin |

Ojo: en `wv0614a` hay **dos** elementos con id `vDIA` (un select y un input escondido) → usar
`select#vDIA`.

### Idiomas y varios planes
- **No se busca un texto fijo** como "ING" o "Inglés". El idioma sale de las 3 primeras letras del
  código del plan (`INGA2C1` → Inglés, `FRA…` → Francés) con `idiomaDe()` y la tabla `IDIOMAS`.
  Si llega un prefijo desconocido se muestra tal cual (p. ej. "Xyz"): agrégalo a `IDIOMAS`.
- Si el estudiante tiene **más de un plan**, "Programar" abre un menú para elegir cuál; con uno solo
  va directo. El plan elegido se guarda en `localStorage.smxIdioma` y se usa en el calendario.
- `ES_CLASE` acepta "Clase N" y equivalentes (Class, Lesson, Leçon, Lezione, Aula, Lektion).
  Aún no hemos visto el HTML real de un plan que no sea de inglés: confirmar cuando haya uno.

### HTML seguro (requisito de Firefox Add-ons)
**Nunca** asignes `innerHTML`/`insertAdjacentHTML` directamente: usa `smxHTML(el, html)` o
`smxHTMLAlFinal(el, html)` (DOMParser + `replaceChildren`). Todo texto que venga de Smart o de
`localStorage` (nombres, sedes, clases, documento, src de imágenes) va con `smxEsc()` dentro de la
plantilla. `npx web-ext lint --source-dir extension` debe dar 0 errores y 0 advertencias.

### Enlaces externos
Todo enlace `http(s)` a otro dominio (Maps, Waze, Google Calendar…) se abre en una pestaña nueva:
un manejador de `click` en `window` (fase de captura) hace `window.open(href, '_blank')` y, si el
navegador lo bloquea, deja seguir el clic con `target=_blank`. Las descargas (`download`, el `.ics`)
y los enlaces de la propia Smart no se tocan. Aun así, pon `target="_blank" rel="noopener"` en los
enlaces nuevos.

### Reglas de negocio conocidas
- Smart solo deja programar **hoy y mañana** (no hay calendario de semanas).
- Smart **no expone cupos** por horario.
- Error "Solo pueden asignarse clases no tomadas, programadas o posteriores a exámenes y quiz ya
  tomados": aparece si se asigna una fila que no corresponde (antes pasaba porque la fila no quedaba
  seleccionada).
- El sistema cierra a las 10 p. m. (no se puede probar en vivo de noche).

## Qué hace hoy el script (v0.28.2)

1. **Modo Turbo / clásico**: un solo interruptor tipo switch abajo a la izquierda (encendido/apagado,
   `localStorage.smxUiOff`). En celular va centrado abajo y compensa el zoom (`visualViewport`), porque
   en modo clásico Firefox aleja la página y el switch se perdía. No hay más etiquetas en pantalla (`marcaActiva` solo escribe en consola).
   Red de seguridad: si algo falla (`smxSeguro`/`smxFallo`) sale una tarjeta con "Cambiar a modo clásico".
2. **Viewport**: el script corre en `document-start` y pone `<meta viewport>` antes de pintar
   (si se pone tarde, Firefox Android queda con zoom 2×–6×).
3. **Menú** → salta solo a Programación (una vez por pestaña; `sessionStorage.smartAutoProg`).
4. **Programación = inicio** (TABLE1 original fuera de pantalla): saludo, documento, tarjeta
   "Próxima clase" (o "Última clase tomada"), accesos Programar/Horario/Plan de estudios, niveles del
   plan y "Por programar" ("Clase N" y quizzes). Datos de `localStorage.smxResumen` (clase, fecha, hora,
   sede; nunca nombre ni documento). Si tiene más de 10 min, **carga automática**: pantalla de carga,
   abre "Programar clases" por debajo (`sessionStorage.smxAuto`), revisa y se cierra sola.
5. **Programar clases** → tarjetas (no select) con las próximas 5 "Clase N"; filtro de estado en
   recuadro; Tomadas solo lectura; al abrir revisa Programadas y la última página de Tomadas
   (`sondear`). **Quizzes/exámenes** (`ES_QUIZ`: Quiz, Examen, Exam, Test, Evaluación) salen en la
   lista con el diseño que eligió Alex (opción F): **tarjeta verde claro** y solo el ícono en rojo
   (llama la atención sin robarse la pantalla; nada de rojo chillón ni franjas), y se pueden elegir; lo que viene después del
   primer quiz pendiente sale bloqueado. Si lo siguiente es el quiz: aviso "Te toca presentar…".
   En Selección de clases, un quiz pone sola la opción "2. PROGRAMAR EXÁMENES/QUIZZES/TEST"
   (`SEDE_EXAMENES`) y **no** cambia la sede/hora habituales. También sale en "Por programar".
   En el inicio, tarjeta verde claro **"Camino a tu quiz"** con anillo rojo: cuántas clases faltan
   (`clasesAntesDe`: pendientes + programadas antes del quiz, `smxResumen.proxExamen`) y cuántas
   llevas desde el último quiz tomado (`ultQuiz`, sale de Tomadas; `tramo` guarda el total).
6. **Selección de clases** → buscador de sedes, días (domingos y festivos de Colombia cerrados,
   `festivosCO`), horas, resumen y "Confirmar clase". Sábado ≥ 4 p. m. y domingo: no se programa
   (`programacionCerrada`). Recuerda sede y hora habituales (`smxSede`, `smxHora`).
7. **Al confirmar** → panel "¡Clase programada!" con calendario y cómo llegar (`smxReserva`).
8. **PC (≥ 900 px)** → inicio con menú lateral rojo; ventanas de Smart grandes y centradas; clases en
   cuadrícula; selección de sede/día/hora con resumen fijo a la derecha.
9. **Ventanas** → a pantalla completa en celular (`.gx-popup` > `.gx-popup-content` > iframe),
   barra con ✕ (usa "Regresar"), loader mientras abren (`smxLoaderModal`/`smxModalListo`) y
   esqueletos con brillo mientras Smart recarga.
10. **Pruebas en el celular**: Firefox Android por USB; `adb reverse tcp:8080` + servidor local para
   instalar el script sin subirlo, y el protocolo de depuración de Firefox
   (`adb forward tcp:6000 localabstract:org.mozilla.firefox/firefox-debugger-socket`) para leer la
   página. Para fijar la hora en pruebas: `window.smxAhora`.

Estilo visual: rojo Smart `#c8161d` (oscuro `#a8141b`), fondo `#f5f2ee`, verde suave `#eef5d9` /
`#4d6b12` para etiquetas, tipografía Poppins. Todo prefijado `smx-` para no chocar con Smart.

## Pruebas

```bash
npm install   # solo la primera vez (jsdom)
npm test
```

`tests/fixtures/` tiene HTML real de cada página **anonimizado** (sin nombre, documento ni tokens).
`tests/helpers.js` simula lo mínimo de GeneXus (página visible y selección de filas al hacer clic).
Corre las pruebas antes de cada commit. Si agregas una pantalla nueva, agrega su fixture
(anonimizado) y su prueba.

**Nunca** subas HTML sin anonimizar: el HTML de Smart trae nombre, número de documento y tokens de
sesión (`GXState`, `GX_AUTH_*`, `AJAX_SECURITY_TOKEN`).

**Ojo con `data-gxoldvalue`**: GeneXus copia lo que el usuario escribe en ese atributo, **incluida la
contraseña del login**. Un "Copiar HTML externo" desde el Inspector la trae en texto plano. Para sacar
HTML del celular usa `node tools/leer-celular.js` (borra `data-gxoldvalue`, los valores de los campos y
`GXState`). El script nunca debe leer `vPASS.value`.

## Pendientes / ideas

- **Extensión de Firefox**: lista en `extension/` (Manifest V3, `world: "MAIN"` para ver `window.gx`,
  Firefox ≥ 140 y Android ≥ 142, por `data_collection_permissions`). El empaquetado quita las líneas
  `@updateURL`/`@downloadURL` y Google Fonts (la extensión no hace peticiones a terceros). `bash tools/empaquetar-extension.sh` → `dist/turbo-smart-<versión>.zip`
  (copia el script y sincroniza la versión). **Enviada a addons.mozilla.org el 14 dic 2026** como
  "Modo Turbo para clases Smart" (v0.28.2), en revisión. Ícono: isotipo de Alex Monroy en rojo
  (`extension/iconos/icono.svg`; el PNG de 128 px para la ficha sale con `magick`). Las versiones
  nuevas se suben a mano como "Nueva versión" (no se actualiza sola desde GitHub). Política: `PRIVACIDAD.md`. Chrome: en pausa (Alex no quiere
  pagar los USD 5 por ahora). Si están la extensión y Tampermonkey, `window.smxTurboCargado` evita
  que arranque dos veces.
- **Video explicativo en YouTube** de cómo instalarlo y usarlo (grabar con datos de prueba o
  difuminando nombre y documento).
- Confirmar en vivo que los quizzes se agendan en "2. PROGRAMAR EXÁMENES/QUIZZES/TEST" (dic 2026:
  Alex tenía el Quiz Units 7·8 pendiente). Confirmar con Alex: si el sábado es "no se programa desde las 4 p. m." o "no hay clases después de las 4 p. m.".
- Probar en vivo Horario y Plan de estudios, y la tarjeta con una clase programada.
- Llenar `SEDES_DIR` (arriba en el script, compartido) con la dirección exacta de cada sede, solo
  con datos confirmados. Hoy `SEDES_CIUDAD` da la ciudad y Maps/Waze buscan "Smart Academia de
  Idiomas <sede>, <ciudad>". Ciudad sin confirmar (no puestas): CARNAVAL, GRAN VIA, GUACARI, OLAYA,
  SEDE PRINCIPAL. A futuro: coordenadas y sugerir la sede más cercana.
- Opcional: mostrar más de 5 clases en los filtros Programadas/Tomadas.
- `android-app/`: app WebView que inyecta el mismo script (en pausa hasta validar el flujo).
  Compila con el workflow manual `.github/workflows/build-apk.yml`.
