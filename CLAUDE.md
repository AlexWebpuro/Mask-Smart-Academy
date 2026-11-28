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
| `wv0480.aspx` | Menú principal | `#IMAGE18` + título "Menú" | `IMAGE18` (Programación), `SALIR` |
| `wv0527.aspx` | Programación de clases | `#TEXTBLOCK17` = "Programación…" | `W0030BUTTON1` (Iniciar), `#W0030Grid1ContainerDiv` (plan) |
| `wv0613.aspx` | Ventana "Programar clases" | texto "Estado de las clases" | `vTPEAPROBO` (filtro 0 Todos, 1 Tomadas, 2 Pendientes, 3 Programadas), `BUTTON1` Asignar, `BUTTON2` Cancelar, `BUTTON3` Regresar, `#Grid1ContainerTbl` (col 4 nro, 5 descripción, 10 estado) |
| `wv0614a.aspx` | Ventana "Selección de clases" | existe `#vREGCONREG` y `select#vDIA` | `vREGCONREG` (sede), `select#vDIA` (solo hoy y mañana), `BUTTON1` Confirmar, `BUTTON3` Regresar, grid col 1 nro, 2 hora inicio, 3 hora fin |

Ojo: en `wv0614a` hay **dos** elementos con id `vDIA` (un select y un input escondido) → usar
`select#vDIA`.

### Reglas de negocio conocidas
- Smart solo deja programar **hoy y mañana** (no hay calendario de semanas).
- Smart **no expone cupos** por horario.
- Error "Solo pueden asignarse clases no tomadas, programadas o posteriores a exámenes y quiz ya
  tomados": aparece si se asigna una fila que no corresponde (antes pasaba porque la fila no quedaba
  seleccionada).
- El sistema cierra a las 10 p. m. (no se puede probar en vivo de noche).

## Qué hace hoy el script (v0.16.0)

1. **Interruptor** abajo a la izquierda (`localStorage.smxUiOff`) para ver la UI original.
2. **Menú** → salta solo a Programación (una vez por pestaña; `sessionStorage.smartAutoProg`).
3. **Programación** → botón "+ Programar clase" que selecciona el plan e inicia.
4. **Programar clases** → tabla escondida; select con las próximas 5 "Clase N"
   (`MAX`, `SOLO_CLASES`), chips tipo YouTube para el filtro, verificación antes de Asignar.
   Guarda la clase elegida en `localStorage.smxClaseElegida`.
5. **Selección de clases** → buscador de sedes (`SEDES_INFO` listo para direcciones/coordenadas),
   días como botones, horas en cuadrícula, resumen y "Confirmar clase". Recuerda sede y hora
   habituales (`smxSede`, `smxHora`).
6. **Al confirmar** → panel "¡Clase programada!" en la ventana principal con Google Calendar, `.ics`
   (recordatorio 1 h antes), Google Maps, Waze y "Copiar destino" para Didi/taxi
   (`localStorage.smxReserva`). Bogotá = UTC-5 fijo.
7. **Celular** → meta viewport, CSS `@media (max-width: 760px)` y ventanas emergentes a pantalla
   completa (deducido sin ver el HTML del contenedor del popup: puede requerir ajustes).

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

## Pendientes / ideas

- Afinar la vista de celular con capturas reales (sobre todo el contenedor de los popups).
- Llenar `SEDES_INFO` con direcciones y coordenadas → rutas exactas y, a futuro, sugerir la sede
  más cercana con la ubicación.
- Opcional: mostrar más de 5 clases en los filtros Programadas/Tomadas.
- `android-app/`: app WebView que inyecta el mismo script (en pausa hasta validar el flujo).
  Compila con el workflow manual `.github/workflows/build-apk.yml`.
