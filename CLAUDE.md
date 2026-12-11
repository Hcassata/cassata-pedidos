# Cassata Pedidos

Portal de pedidos de las franquicias de Heladerías Cassata al obrador de Petrer. Usuario: Chemari (José María Gil). Háblale siempre en español.

Para el historial detallado de todo lo construido y arreglado hasta ahora (changelog cronológico completo), lee `HISTORIAL.md` en la raíz del repo.

## Arquitectura

- Una sola página (`index.html`) publicada con GitHub Pages en https://hcassata.github.io/cassata-pedidos/. Es una PWA y se usa sobre todo **en el móvil**.
- Backend: Google Apps Script (`Código.gs`) desplegado como Web App, con los datos en Google Sheets (hojas de pedidos, productos y avisos). Vive solo en el editor de Apps Script vinculado a la hoja "Pedidos Cassata" (ID `1cum6WWFhlzJ7vmXU_3G7KLKDb52-BHPL6iIYh0baPlM`) — **no está en este repo**. Cada cambio del backend es una versión nueva del despliegue **con la misma URL**.
- Lecturas por GET + JSONP con respuesta real. El guardado de pedidos sale con no-cors, sin confirmación.
- El asistente de IA pasa por el proxy de Apps Script (`action=ai_chat`), que devuelve `{ok:true, content:"texto"}`. **Nunca llames a la API de Anthropic desde el navegador ni pongas claves en el código.**
- Imágenes en `assets/`, no incrustadas en base64.

## Datos y reglas del negocio

- Franquicias: Petrer (PIN 1100), Elda (3300), Alicante PAU5 (4400), Villena (5500), Toledo (6600), Mismico Caudete (7700, solo pestaña Helados) y Otra (0000). Contraseña del panel de fábrica: `cassata2025`. (Ambas cosas en claro en el cliente — ver deuda técnica abajo.)
- Los ids de pedido **los asigna siempre el servidor** (`getNextOrderNumber` con `LockService`). No vuelvas a generarlos en el cliente.
- `updateStatus` y `updateItems` buscan de abajo arriba (gana la última coincidencia).
- Los prefijos `AUX|` y `PAN|` son internos (envases y panadería). Quítalos antes de partir la clave del artículo.
- Chemari usa la app desde varios dispositivos: **nada que dependa solo de localStorage** salvo comodidades como el borrador del pedido. Lo importante va a Sheets.

## Pendiente (no lo empieces sin que Chemari lo pida)

- Lote de backend aplazado desde agosto ("para después de octubre" — a fecha de hoy sigue sin retomarse, pregúntale si quiere abordarlo ya): la contraseña del panel de fábrica y los PIN están en claro en el cliente; el guardado de pedidos no tiene confirmación de entrega; la lógica de partir la clave del artículo está duplicada unas 13 veces; el backend no está en control de versiones.
- Más adelante: que cada franquicia vea sus facturas, lo pendiente de pago, sus albaranes y los lotes recibidos, enlazado con Cassata · Gestión. Aparcado por ahora ("ahora no", dic 2026).
- Ideas no construidas: agregador de planificación de producción y notificaciones push con service worker.

## Forma de trabajar

- Durante la temporada lo primero es la **estabilidad**: cambios de bajo riesgo y solo en el frontend, salvo errores graves.
- Antes de subir ejecuta `node tests/check.js` (pruebas automáticas, tardan 1 s).
- Prueba cada cambio en la web real (`?v=N` para forzar caché nueva) antes de darlo por bueno y borra los datos de prueba que crees.
- Chemari no es programador. Explica en lenguaje llano.
