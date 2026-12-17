# Cassata Pedidos — historial detallado

Este documento es el registro cronológico completo de todo lo construido y arreglado en Cassata Pedidos, para quien necesite el detalle fino de una fase concreta. Para las reglas de trabajo del día a día (arquitectura, qué no tocar, cómo probar cambios) usa `CLAUDE.md` en la raíz del repo — ese se lee siempre; este archivo es para consultarlo bajo demanda.

## Qué es y cómo está montado

- **Frontend**: un único archivo `index.html` (~262 KB, ~4500 líneas) servido como sitio estático en GitHub Pages: `https://hcassata.github.io/cassata-pedidos/`
- **Repo**: `github.com/hcassata/cassata-pedidos` (rama `main`, público). Estructura actual:
  - `index.html` — toda la app (HTML + CSS + JS inline, sin build step, sin dependencias npm)
  - `assets/logo-cassata.png`, `assets/logo-icono.png`, `assets/fondo-diamantes.jpg` — imágenes extraídas del HTML (antes iban embebidas en base64)
  - `manifest.json`, `icon.png` — PWA básica (instalable, sin service worker todavía)
  - Librería externa usada: Leaflet (mapa del panel de fábrica), cargada por CDN
- **Backend**: Google Apps Script **vinculado** (bound script) a la hoja de cálculo "Pedidos Cassata" (`Código.gs`). No está en este repo de GitHub — vive dentro de Google Sheets (Extensiones → Apps Script). Expone un Web App (JSONP/GET, no REST) con un `dispatch()` que enruta por parámetro `action`.
- **Base de datos**: todo en Google Sheets, no hay DB real.
  - Hoja de pedidos: ID `1cum6WWFhlzJ7vmXU_3G7KLKDb52-BHPL6iIYh0baPlM` ("Pedidos Cassata")
  - Hoja de productos: ID `194gy0_Sgz3cldc_0Ic2EymSloBupqHYidWN0Yhffz8M` ("Cassata productos")
  - Notificaciones push simples vía ntfy.sh, topic `cassata-pedidos-jmgil`
- **Despliegue**: no hay CI/CD. Cada cambio se sube a mano a `main` (históricamente vía "Add files via upload" en la web de GitHub, o `git push` normal) y GitHub Pages lo publica solo (workflow "pages-build-deployment" se dispara automático). Verificar siempre en `https://hcassata.github.io/cassata-pedidos/?v=N` con un query param nuevo para evitar caché.
- **Dueño/usuario**: Chemari (José María Gil Ramos), email `jmgil@heladeriascassata.es`. Accede desde varios dispositivos, por eso **nunca se ha aceptado una solución basada solo en localStorage** para nada que deba persistir — todo lo que importa vive en Sheets.

## Acceso y credenciales (de prueba/operación, no secretos de producción reales)

- PIN franquicias (4 dígitos cada uno, hardcodeados en el cliente — ver "deuda técnica" más abajo):
  - Petrer: `1100` (PET)
  - Elda: `3300` (ELD)
  - Alicante PAU5: `4400` (PAU)
  - Villena: `5500` (VIL)
  - Toledo: `6600` (TOL)
  - Mismico Caudete: `7700` (MIS — solo pestaña Helados)
  - Otra: `0000` (OTR)
- Panel de fábrica (vista interna de Chemari): contraseña `cassata2025` (también hardcodeada en el cliente)

## Qué funciona hoy (producción, confirmado en vivo)

Lado franquiciado:
- Login por PIN, selección de productos (helados, panadería/bollería "pan", auxiliares "aux" — vasos/tarrinas etc.)
- Carrito con cantidades por tamaño (5,5L / 2,5L en helados), buscador de productos con normalización de acentos y sugerencia "¿quizás quisiste decir...?" cuando no hay resultados
- Favoritos (⭐) por producto
- Autoguardado de borrador de pedido en localStorage (con banner de restauración, caduca a los 7 días)
- Tarjeta de insight de consumo ("Pides cada ~N días de media · Tu producto más pedido: X")
- Envío de pedido (no-cors/fire-and-forget hacia el Web App — ver limitación conocida abajo), pantalla de éxito con confeti y check animado
- Historial de "Mis pedidos" con detalle de cada uno
- Checklist de recepción: en un pedido ya "Enviado", el franquiciado puede marcar cada línea como OK/Falta/Dañado + nota; si hay alguna incidencia se envía email inmediato a Chemari; una vez enviado el checklist queda en modo solo lectura
- Avisos de fábrica: popup que aparece al hacer login si fábrica ha publicado un aviso dirigido a esa franquicia (o a todas)
- Modo oscuro (toggle 🌙/☀️, con alcance deliberadamente limitado — ver detalle en el changelog)
- Transiciones: deslizado entre pasos del pedido, fade entre pestañas de categoría, total flotante durante selección, conteo animado del total en el resumen, spinner en el botón de enviar, botón flotante de volver arriba

Lado fábrica (panel interno):
- Lista de pedidos activos agrupada por urgencia de entrega (🔴 Atrasados / 🟢 Hoy / 🔵 Mañana / 📅 Esta semana / 🗓️ Más adelante / ❔ Sin fecha), con toggle a vista Histórico (filtros por franquicia y mes)
- Cambiar estado de pedido (Pendiente → En preparación → Enviado), exportar hoja de pedido en CSV/imprimible
- RESUMEN: facturación/pedidos por periodo, comparativa interanual (cuando hay datos del año anterior), Top 15 productos (ya corregido para no agrupar auxiliares bajo "AUX")
- Mapa de franquicias (Leaflet)
- Gestión de PINs de franquicia
- Asistente de negocio con IA (vía proxy del propio Apps Script, no llama a Anthropic directo desde el navegador)
- Composer de Avisos con plantillas rápidas (Poco stock / Ya no se fabrica / Oferta-Descuento) y selector de producto

## Changelog detallado (orden cronológico, todo verificado en vivo salvo que se indique lo contrario)

**Abril–Junio 2026** — desarrollo inicial de la app (en paralelo con "IL CARRETTO CASSATA", otro proyecto de Chemari para carritos de evento). No hay un registro detallado turno a turno de esta fase; el repo tiene ~60 commits genéricos "Add files via upload" de este periodo.

**26 ago** — ronda de bugs de fondo:
- El panel de fábrica tenía un límite duro de 50 pedidos en todas partes (RESUMEN/Informes/Mapa salían mal, "Cargar todos" no funcionaba). Se separó en dos datasets: Activos sin límite (rápido) vs histórico completo bajo demanda (`limit=all`).
- El asistente de IA del panel de fábrica llamaba a `api.anthropic.com` directo desde el navegador con una clave expuesta (se revocó sola al hacerse pública). Se arregló enrutándolo por el proxy JSONP de Apps Script (`action=ai_chat`), igual que ya hacía el asistente del franquiciado. Además esa acción devuelve `{ok:true, content:"texto"}` (string), no un array de bloques — había que ajustar ambos asistentes a ese formato real.
- Se añadió vista Histórico en Pedidos (toggle Activos/Histórico + filtros). De paso salieron dos bugs más: el auto-refresh de 20s pisaba la vista Histórico (se hizo consciente del modo), y `showOrderModal` tenía un `ReferenceError` (`_isPanH` sin definir) que rompía silenciosamente el detalle de cualquier pedido con productos normales (no solo pan/aux) — afectaba también al historial de franquicia y a "mis pedidos".
- Bug de agrupación: el ranking "Top 15 productos" de RESUMEN metía todos los auxiliares (vasos, tarrinas...) bajo una etiqueta genérica "AUX" en vez de su nombre real, porque no quitaba el prefijo interno `AUX|`/`PAN|` antes de partir la clave. Corregido.
- Se acordó con Chemari aplazar el trabajo más arriesgado de backend (PINs y contraseña de fábrica en claro en el cliente, fiabilidad del guardado de pedidos vía no-cors/sendBeacon sin confirmación de entrega, lógica de parseo de claves de producto duplicada ~13 veces) **hasta que terminara la temporada en octubre**. **Nota para quien retome esto: ya estamos en diciembre — esa conversación de "lo hacemos en octubre" nunca se ha retomado explícitamente en las sesiones registradas.** Merece la pena preguntarle a Chemari si quiere abordarlo ahora.

**27 ago** — mejoras visuales/prácticas de bajo riesgo:
- Las 3 imágenes embebidas en base64 se extrajeron a `assets/` (el HTML bajó de 1.14MB a ~214KB); se mantuvo una URL absoluta solo en el CSV descargable de hoja de pedido (es un archivo standalone que se abre fuera del sitio).
- Activos agrupado por urgencia de entrega (ver arriba) — esto sacó a la luz un pedido real atrasado que estaba pasando desapercibido.
- Avisos de fábrica a franquiciado: nueva pestaña "📢 Avisos" en el panel, dirigible a franquicias concretas o a todas, se quita manualmente (sin caducidad automática). Backend: nueva pestaña de Sheet "Avisos" + 3 acciones nuevas (`get_avisos`/`set_aviso`/`clear_aviso`), sin tocar nada existente.

**28 ago** — cuatro mejoras pequeñas de bajo riesgo (a petición explícita de Chemari tras un brainstorm): autoguardado de borrador, tarjeta de insight de consumo, plantillas rápidas en el composer de Avisos, comparativa interanual en RESUMEN. Se descartaron explícitamente (por alcance, no por mal): un agregador de planificación de producción y notificaciones push reales vía service worker.

**29 ago** — **bug crítico de producción encontrado y arreglado**: "marcar como enviado" no actualizaba pedidos activos. Causa raíz: el franquiciado calculaba su propio ID de pedido en el cliente (a partir de una caché que solo existe en sesiones de fábrica, vacía para franquiciados), así que casi todos los pedidos nuevos acababan con un ID bajo/reutilizado que colisionaba con uno antiguo ya enviado; el backend actualizaba por ID y se quedaba con la PRIMERA fila encontrada (la vieja). Se encontraron 4 grupos de IDs duplicados; los 3 pedidos activos reales en ese momento estaban TODOS afectados. Arreglo de raíz: el ID siempre se calcula en el servidor ahora (nunca se confía en el que manda el cliente), se añadió un `LockService` para evitar carreras, y las funciones de actualización escanean de atrás hacia adelante (gana la fila más reciente) como defensa adicional. Efecto colateral cosmético conocido y NO arreglado: la pantalla de confirmación tras enviar un pedido puede mostrar un número de pedido "adivinado" por el cliente que no coincide exactamente con el ID real asignado por el servidor (el envío es fire-and-forget, nunca se lee la respuesta real) — bajo impacto, solo afecta a ese número mostrado una vez.

**30 ago** — buscador de productos + checklist de recepción:
- El buscador ya existía (igual que los favoritos ⭐) pero era sensible a acentos (buscar "turron" no encontraba "Turrón"). Se arregló con un normalizador que preserva longitud de cadena (para que los índices de resaltado sigan siendo válidos).
- Checklist de recepción (ver sección "qué funciona" arriba) — nueva columna "Recepcion" en el Sheet, nueva acción `set_receipt`.

**30 ago (mismo día, más tarde)** — primera tanda estética (7 ideas, a petición de "Vamos a dejar la app superbonita"):
- Arreglo de contraste en la cabecera de login + logo en negro corregido (era un `filter:brightness(0)` suelto, no un problema de la imagen)
- Sombras en reposo + feedback táctil en tarjetas (antes solo hover, invisible en el móvil que es como se usa realmente la app)
- `showToast()` unificado (reemplazó 3 bloques de toast duplicados)
- Iconos en estados vacíos
- Skeleton loaders (existían pero estaban rotos/muertos; además apuntaban a los contenedores equivocados y habrían roto los avisos `.nota`)
- Confeti al completar un pedido
- Animación de "bump" en los botones +/- de cantidad

**30 ago (mismo día, segunda tanda estética)** — 13 ideas más, a petición de "Dale a todas. Eres el/la mejor!!":
- Modo oscuro (🌙/☀️) — **con alcance deliberadamente limitado**: usa una variable alias `--navy-text` y los overrides oscuros solo aplican dentro de `.main`/`#pin-overlay`/`.bottom-bar`/`.steps-wrap`/`.floating-total`, así que modales añadidos directamente al `<body>` por JS se quedan claros a propósito. También se dejaron claros a propósito (confirmado que no quedan ilegibles): la caja de búsqueda, la tarjeta de insight de consumo, y los avisos `.nota`.
- Transiciones deslizantes entre pasos, fade entre pestañas, total flotante, conteo animado del total, check animado (SVG) en pantalla de éxito, animación "pop" en el botón de favorito, iconos de categoría con color de fondo por panel, sugerencia de búsqueda sin resultados, spinner en enviar, botón flotante de volver arriba, ajuste de contraste/tamaño de badges de estado, patrón de fondo sutil en estados vacíos.
- **Dos bugs reales encontrados y arreglados sobre la marcha** (no solo estética):
  1. El modo oscuro no hacía nada al principio: el atributo `data-theme` se ponía en `document.documentElement` pero todo el CSS comprobaba `body[data-theme=...]`. Arreglado cambiando las 3 funciones a `document.body`.
  2. La sugerencia de búsqueda tuvo DOS bugs seguidos: primero comparaba contra el nombre completo del producto (nunca encontraba nada útil) — se arregló comparando palabra por palabra; luego, una vez resuelto eso, el botón de la sugerencia no funcionaba al pulsarlo porque `JSON.stringify()` metía comillas dobles dentro de un atributo `onclick="..."` también delimitado por comillas dobles, cortando el atributo a la mitad. Se arregló pasando a un atributo `data-suggest` escapado + `addEventListener` real (el mismo patrón de delegación que ya usaban los botones `.srch-btn`). Esta última corrección se verificó comparando el archivo servido en vivo byte a byte contra el archivo corregido localmente (idénticos) — no se llegó a hacer el clic real en pantalla porque la extensión de Chrome se desconectó a media verificación y Chemari aceptó darlo por cerrado con esa evidencia.

**24 nov** — commit pequeño y aislado, hecho directamente por Chemari (no en una sesión de Claude registrada): corrección del código postal de Petrer en el pie del CSV de hoja de pedido descargable (`03600` → `03610`).

**Diciembre 2026** — Chemari planteó una idea para más adelante: que cada franquicia pueda ver en esta misma app sus facturas, lo pendiente de pago, sus albaranes y los lotes de lo recibido, enlazado con otro proyecto suyo ("Cassata · Gestión" / réplica de Nemesis — ver `/areas/replica-nemesis.md` y `/areas/cassata-obrador.md` si se retoma). **De momento lo dejó aparcado explícitamente ("ahora no")** — no construir nada de esto sin que ella lo pida.

**8 dic 2026** — ejercicios por año + festivos 2027:
- Festivos 2027 añadidos (solo oficiales, decisión de Chemari): Decreto 42/2026 del Consell + locales de Petrer 17 may y 7 oct (estos dos aún sin confirmar en DOGV a esta fecha). Jueves Santo y San Juan ya NO se bloquean en 2027.
- Separación por ejercicio: cada pedido pertenece al año de su **fecha de entrega** (si no tiene, al de creación). La app abre en el año en curso y hay un desplegable "Ejercicio AAAA" (desde 2026) en el panel de fábrica y en "Mis pedidos". Filtra Histórico, Resumen, Informes, Red, IA y ficha de franquicia. Los pedidos no enviados se ven siempre. `fabAllOrdersRaw` guarda todo (para la comparativa interanual); `fabAllOrders` es el ejercicio seleccionado. Al consultar un año cerrado, "Mis pedidos" pide `limit=all` (sin el tope de 50 globales) y no se autorrefresca.
- Bug arreglado de paso: el Resumen no se redibujaba cuando el periodo no tenía pedidos (se quedaba con lo anterior).

**11 dic 2026** — botón 🖨️ Imprimir en el detalle de pedido del panel de fábrica: abre el diálogo de impresión directo (iframe oculto, `printHTML`) con la misma hoja que Descargar Excel, sin pasar por descarga. Pendiente de confirmar el aspecto impreso con un pedido real.

**11 dic 2026** — (PC) tecla Esc = un paso atrás (ventana abierta → asistente → calendario → detalle/panel de fábrica → paso anterior del pedido). Panel de fábrica: casilla "Recordar en este equipo" (marcada por defecto) guarda un flag `cassata_fab_ok` en localStorage y entra sin pedir clave; no guarda la contraseña.

**11 dic 2026** — envío de pedido con confirmación real (solo frontend): tras enviar, la app consulta la lista (JSONP) y busca el pedido (franquicia + fecha entrega + total/nº líneas + creado hace <2 min). Solo si aparece muestra éxito/confeti con el **nº real**; si no, avisa, mantiene el pedido y ofrece «Reintentar envío» (que primero comprueba si ya llegó, para no duplicar). Sin conexión: avisa y no envía. Pendiente: probar de punta a punta con un pedido real de prueba (franquicia Otra, PIN 0000) y borrar la fila.

**11 dic 2026** — **seguridad hecha (lote de backend)**:
- Backend v2 (versión 33 del despliegue, misma URL), copia en `backend/Codigo.gs` (sin secretos). PIN y contraseña de fábrica se validan en el servidor; secretos en *Propiedades del script* (`FAB_PWD`, `PINS_JSON`, `ENFORCE`, y `ANTHROPIC_API_KEY` pendiente de crear). `ENFORCE=1` activo: sin PIN/contraseña no se lee ni cambia nada; cada franquicia solo recibe sus pedidos.
- Cliente: ya no contiene la contraseña ni los PIN (`auth_check` contra el servidor). La contraseña de fábrica recordada se guarda en localStorage (`cassata_fab_pw`). La pestaña "PINs" ya no muestra los PIN (se editan en `PINS_JSON`).
- Mismico Caudete ahora tiene código MIS en el servidor (antes PED).
- Para cambiar un PIN o la contraseña: Apps Script > Configuración del proyecto > Propiedades del script.
- Clave de la API de Anthropic: renovada el 11-dic-2026 ("Cassata pedidos v2", sin caducidad, guardada solo en la propiedad `ANTHROPIC_API_KEY`). La antigua ("App1 pedidos") quedó desactivada, no borrada. Los móviles con la versión antigua cacheada no podrán pedir hasta recargar.

**11 dic 2026 (tarde)** — tres mejoras: (1) **auto-actualización** de la app: compara `document.lastModified` con la cabecera Last-Modified del servidor (HEAD); si hay versión nueva se recarga sola cuando no hay nada a medias, o muestra el banner "Actualizar"; comprueba al abrir, cada 5 min y al volver a la app. (2) **Canal de avisos privado**: el aviso al móvil sale solo del servidor, con nombre secreto en la propiedad `NTFY_TOPIC` (versión 34 del despliegue); el cliente ya no publica en ntfy. Hay que suscribirse en la app ntfy al canal nuevo. (3) **Copia diaria** de la hoja "Pedidos Cassata" a Drive (carpeta "Copias Cassata Pedidos", 45 últimas, a las ~3:00, función `copiaDiaria` / `instalarCopiaDiaria`). No cubre la hoja de productos.

## Deuda técnica conocida y pendiente (aplazada, no abordada todavía)

Acordado con Chemari el 26 de agosto aplazar hasta "que terminara la temporada en octubre" — sigue sin tocarse a fecha de hoy (diciembre), vale la pena preguntarle si quiere abordarlo ya:

1. **PINs de franquicia y contraseña de fábrica en texto plano en el cliente** (visibles en el HTML/JS fuente). Riesgo bajo-medio dado el uso real, pero es lo primero que arreglaría un atacante casual.
2. **Fiabilidad del guardado de pedidos**: el envío usa `no-cors`/fire-and-forget (nunca se lee la respuesta real del servidor), así que no hay confirmación real de entrega — el número de pedido mostrado al franquiciado tras enviar puede no coincidir con el real asignado por el servidor (ver bug del 29 ago arriba, efecto colateral conocido no arreglado).
3. **Lógica de parseo de claves de producto duplicada ~13 veces** en el código (prefijos `PAN|`/`AUX|` etc. se parsean de formas ligeramente distintas en distintos sitios) — ya ha causado al menos un bug real (el de "Top productos" del 26 ago). Candidato claro a refactor a una única función compartida.
4. El backend (`Código.gs`) no está en control de versiones — vive solo dentro del editor de Apps Script vinculado a la hoja "Pedidos Cassata" (Extensiones → Apps Script desde `docs.google.com/spreadsheets/d/1cum6WWFhlzJ7vmXU_3G7KLKDb52-BHPL6iIYh0baPlM`). Merecería la pena copiarlo a este mismo repo (aunque sea solo como respaldo versionado, ya que Apps Script no se despliega desde git).

## Cómo se ha trabajado en este proyecto (convenciones a mantener)

- **Nunca** se asume que algo funciona por haberlo escrito: todo cambio de este historial se validó la sintaxis localmente (extrayendo el `<script>` inline y ejecutándolo con Node) antes de subir, y se verificó después en vivo en `hcassata.github.io/cassata-pedidos/?v=N` — con interacción real de UI cuando fue posible, o con comprobaciones directas por consola JS cuando la UI no era fiable (hubo problemas recurrentes de automatización de navegador).
- Los cambios de bajo riesgo (solo frontend, estética) se han podido agrupar y desplegar en lote con el visto bueno general de Chemari ("dale a todas"); los cambios con impacto en datos reales o en el backend (el bug del 29 ago, el checklist de recepción) se consultaron explícitamente antes de construir.
- Cuando se encuentra un bug de verdad mientras se hace otra cosa (han salido varios: `_isPanH`, el límite de 50, el AUX genérico, el IDs duplicados, el modo oscuro, la sugerencia de búsqueda) se arregla y se verifica en el momento, no se deja anotado para después.
- Los datos de prueba usados para verificar (pedidos marcados, checklists de recepción, emails de incidencia) se han limpiado siempre después de verificar, para no dejar basura en datos reales de producción.

## Qué NO se ha hecho todavía / ideas descartadas o aparcadas a propósito

- Notificaciones push reales vía service worker (el manifest y el botón de instalar ya existen, falta el service worker)
- Agregador de planificación de producción agregando todos los pedidos activos
- "Repetir último pedido" y "recordatorio de pedido" (se descartaron explícitamente en favor de otras dos funciones el 30 de agosto)
- Ver facturas/pagos pendientes/albaranes/lotes recibidos por franquicia (idea de diciembre, aparcada explícitamente por Chemari — "ahora no")
- Toda la deuda técnica de la sección anterior

## Dónde está todo

- Repo: `https://github.com/hcassata/cassata-pedidos` (clonable sin autenticación, es público)
- Sitio en vivo: `https://hcassata.github.io/cassata-pedidos/`
- Sheet de pedidos (con el backend Apps Script vinculado): `https://docs.google.com/spreadsheets/d/1cum6WWFhlzJ7vmXU_3G7KLKDb52-BHPL6iIYh0baPlM`
- Sheet de productos: `https://docs.google.com/spreadsheets/d/194gy0_Sgz3cldc_0Ic2EymSloBupqHYidWN0Yhffz8M`

**11 dic 2026 (noche)** — (6) aviso verde en la app de la franquicia cuando un pedido suyo cambia de estado desde la última vez que entró; (7) panel de fábrica > Franquicias > "Accesos": cambiar el PIN de cada franquicia y la contraseña de fábrica (acciones `get_pins`/`set_pin`/`set_fab_pwd`, solo fábrica, versión 35 del despliegue); (8) el calendario explica el plazo (3 días hábiles, 4 si es después de las 12:00) y permite "Pedir excepción", que manda email + aviso ntfy a fábrica (`action=excepcion`).

**11 dic 2026 (noche, 2)** — Avisos con fecha: al publicar se puede poner "desde" y "se quita solo después del" (columnas Desde/Hasta de la hoja Avisos; versión 36). Las franquicias solo ven los avisos dentro de su fecha; en fábrica salen marcados (programado / visible / caducado).

**11 dic 2026 (noche, 3)** — Ajustes en fábrica (pestaña ⚙️ Ajustes, guardados en la propiedad AJUSTES_JSON, versión 37): **pedido mínimo** (aviso con opción de enviar igualmente), **productos agotados** (se ven atenuados y no se pueden añadir) y **precios por franquicia** (descuento  0eneral y por producto, se aplica en el catálogo y en los totales). Nueva pestaña 💶 Facturación: totales por franquicia y mes, Excel/CSV e impresión (sin IVA, sin cancelados).

**11 dic 2026 (noche, 4)** — Precios por cliente corregidos: ahora son **precios fijos por producto** (hoja "Precios" del Sheet: Cliente | Producto | 5,5L | 2,5L | Precio; fila "*" = descuento % general), editables en Ajustes con tabla y buscador. Alta de **clientes externos** desde PINs (nombre + PIN, se añaden a PINS_JSON; id de pedido = 3 primeras letras del nombre). Versión 38 del despliegue. El mínimo y agotados siguen en AJUSTES_JSON.

**11 dic 2026 (noche, 5)** — Limpieza: nuevo `nombreItem(clave)` sustituye 11 copias del troceado de claves AUX|/PAN| (las variantes con otra semántica se dejaron como estaban, por estabilidad). Pruebas automáticas: `node tests/check.js` (36 comprobaciones: sintaxis de web y backend, ausencia de secretos, festivos 2026-2027, claves, fechas, protección de acciones del backend). **Ejecutar antes de cada subida.**

**11 dic 2026 (noche, 6)** — Modo oscuro global (toda la app incl. fábrica y calendario; por defecto sigue el tema del móvil). Sin conexión: `sw.js` (service worker, página siempre red-primero para no frenar las actualizaciones) + cola de pedidos en localStorage (`cassata_cola`; se envía sola al volver la red, comprobando antes que no haya llegado) + entrada con PIN sin red (hash del último PIN correcto, `cassata_ologin`) + ajustes/precios cacheados. Pendiente de probar en móvil real con modo avión.

**11 dic 2026 (noche, 7)** — Pedido mínimo por cliente: en Ajustes > tarifa de cada cliente hay un campo "pedido mínimo de este cliente" (vacío = usa el general, 0 = sin mínimo). Se guarda en la hoja Precios (fila `#MIN`). Versión 39 del despliegue.

**11 dic 2026 (noche, 8)** — Iconos por producto (en lugar de fotos, que no hay): emoji elegido por palabra clave del nombre (tabla `ICONOS` en index.html; si no coincide, el de la sección). Se pintan con CSS `data-ico`, sin tocar el texto del nombre. Fotos reales: pendiente, si Chemari las hace con el móvil (carpeta assets/fotos).

**11 dic 2026 (noche, 9)** — "🔁 Repetir mi último pedido" (carga el último pedido no cancelado con los precios y agotados de hoy; avisa de lo que ya no existe) y aviso de **cantidades raras** al pasar al resumen (más de 3 veces la media de ese artículo, o 50+ si no hay historial). Solo frontend.

**11 dic 2026 (noche, 10)** — **Bloqueo anti-adivinación de PIN** (versión 40): 5 fallos seguidos de un mismo dispositivo (id anónimo `cassata_dev`) = 15 min bloqueado, aviso por email + ntfy; y si hay 40+ fallos en una hora entre todos, solo entran los dispositivos que ya habían entrado bien (6 h). Aplica también a la contraseña de fábrica. Contadores en CacheService (no hay que gestionar nada). Si un franquiciado se bloquea: esperar 15 minutos. Pruebas en tests/check.js.

**17 dic 2026 (11)** — Servidor v41. **Arreglo**: en `backend/Codigo.gs` se habían perdido las barras de varias regex (`\d`, `\s`), así que cambiar PIN desde el panel, crear cliente, la excepción de fecha y las fechas Desde/Hasta de avisos no funcionaban; corregido + test que lo vigila. **Nuevo**: línea de progreso del pedido (Recibido/Preparando/Enviado/Revisado) para la franquicia; panel "Salud del sistema" y "Recuperar copia" (solo añade pedidos que faltan, nunca pisa) en la pestaña PINs; la copia diaria avisa por email si falla. La confirmación de recepción ya existía (set_receipt).
