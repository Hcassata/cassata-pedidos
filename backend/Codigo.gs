// BACKEND v2 (seguridad por PIN/contraseña, modo gradual). Basado en la copia de seguridad del 11-dic-2026.
// COPIA DE SEGURIDAD del backend (Google Apps Script vinculado a la hoja "Pedidos Cassata").
// Copia a 11-dic-2026. El original vive en Sheets > Extensiones > Apps Script.
// Apps Script NO se despliega desde git: cualquier cambio se pega allí y se publica como nueva versión del despliegue (misma URL).
// OJO: la clave de la API NO está en esta copia (el repo es público). En el original sigue puesta a mano.

const SHEET_NAME = 'Pedidos Cassata';
const EMAIL_TO   = 'jmgil@heladeriascassata.es';
// El canal de avisos (ntfy) es un nombre secreto: vive en la propiedad NTFY_TOPIC, no aquí.
// ── SECRETOS: viven en Propiedades del script (Configuración del proyecto > Propiedades del script), NUNCA en git ──
//   ANTHROPIC_API_KEY = la clave de la API (nueva)
//   FAB_PWD           = contraseña del panel de fábrica
//   PINS_JSON         = {"1100":"Cassata Petrer","3300":"Cassata Elda",...}
//   NTFY_TOPIC        = nombre secreto del canal de avisos al móvil (ntfy)
//   ENFORCE           = "1" para exigir PIN/contraseña; vacío = modo compatible (todo abierto como antes)
// Se rellenan una sola vez ejecutando configurarUnaVez() (ver más abajo).
function prop(k){ return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function enforce(){ return prop('ENFORCE') === '1'; }
function pinsMap(){ try { return JSON.parse(prop('PINS_JSON') || '{}'); } catch(e) { return {}; } }
// Quién llama: {role:'fab'} | {role:'franq', nombre:'Cassata Petrer'} | null
// Bloqueo anti-adivinación: 5 fallos seguidos de un mismo dispositivo => 15 min bloqueado.
// Además, si en una hora hay 40+ fallos entre todos, solo pasan los dispositivos que ya entraron bien.
var _lock = false;
function whoAmI(data) {
  var dev = String((data && data.dev) || 'anon').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'anon';
  var tieneCred = !!(data && (data.pin || data.fab));
  var cache = CacheService.getScriptCache(), gl = 0;
  if (tieneCred) {
    gl = Number(cache.get('f_all') || 0);
    if (cache.get('lk_' + dev) || (gl >= 40 && !cache.get('ok_' + dev))) { _lock = true; return null; }
  }
  var pw = prop('FAB_PWD'), who = null;
  if (pw && data && data.fab && String(data.fab) === pw) who = { role: 'fab' };
  else {
    var nombre = data && data.pin ? pinsMap()[String(data.pin)] : null;
    if (nombre) who = { role: 'franq', nombre: nombre };
  }
  if (who) { if (tieneCred) { cache.put('ok_' + dev, '1', 21600); cache.remove('f_' + dev); } return who; }
  if (tieneCred) {
    var n = Number(cache.get('f_' + dev) || 0) + 1;
    cache.put('f_' + dev, String(n), 900);
    cache.put('f_all', String(gl + 1), 3600);
    if (n >= 5) { cache.put('lk_' + dev, '1', 900); _lock = true; avisarBloqueo(dev, gl + 1); }
  }
  return null;
}
function avisarBloqueo(dev, global) {
  var cache = CacheService.getScriptCache();
  if (cache.get('nt_' + dev)) return;
  cache.put('nt_' + dev, '1', 900);
  var txt = 'Un dispositivo ha fallado 5 veces el PIN/contraseña y queda bloqueado 15 minutos. Fallos totales en la última hora: ' + global + '.';
  try { GmailApp.sendEmail(EMAIL_TO, '[SEGURIDAD] Intentos fallidos de PIN', txt); } catch (e) {}
  try { if (prop('NTFY_TOPIC')) UrlFetchApp.fetch('https://ntfy.sh/' + prop('NTFY_TOPIC'), { method: 'post', headers: { 'Title': 'Bloqueo de PIN', 'Priority': 'high' }, payload: txt }); } catch (e) {}
}
function denied() { return jsonResp({ ok: false, error: _lock ? 'Demasiados intentos' : 'No autorizado', code: _lock ? 'LOCK' : 'AUTH' }); }
// Pone la tabla de PIN (una vez). FAB_PWD y ANTHROPIC_API_KEY se añaden a mano en Propiedades del script.
function configurarUnaVez() {
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    PINS_JSON: JSON.stringify({ '1100':'Cassata Petrer','3300':'Cassata Elda','4400':'Cassata Alicante PAU5','5500':'Cassata Villena','6600':'Cassata Toledo','7700':'Mismico Caudete','0000':'Otra franquicia' })

  }, false);
}

var FRANQ_CODES = {
  'Cassata Elda':          'ELD',
  'Cassata Petrer':        'PET',
  'Cassata Villena':       'VIL',
  'Cassata Alicante PAU5': 'PAU',
  'Cassata Toledo':        'TOL',
  'Mismico Caudete':       'MIS',
  'Otra franquicia':       'OTR'
};

function getNextOrderNumber(heladeria) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  var code  = FRANQ_CODES[heladeria] || (String(heladeria).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'PED');
  var max   = 0;
  for (var i = 1; i < rows.length; i++) {
    var id = String(rows[i][0]);
    if (id.startsWith(code + '-')) {
      var n = parseInt(id.split('-')[1]) || 0;
      if (n > max) max = n;
    }
  }
  return code + '-' + String(max + 1).padStart(3, '0');
}

function doGet(e) {
  try {
    var callback = (e.parameter && e.parameter.callback) || '';
    var action   = (e.parameter && e.parameter.action)   || 'list';
    var data     = { action: action };
    if (e.parameter && e.parameter.data) {
      try { data = JSON.parse(e.parameter.data); } catch(ex) {}
    }
    if (e.parameter && e.parameter.limit  && !data.limit)  data.limit  = e.parameter.limit;
    if (e.parameter && e.parameter.status && !data.status) data.status = e.parameter.status;
    if (e.parameter && e.parameter.franquicia && !data.franquicia) data.franquicia = e.parameter.franquicia;
    var result = dispatch(data);
    var json   = result.getContent();
    if (callback) {
      return ContentService.createTextOutput(callback + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    var cb  = (e.parameter && e.parameter.callback) || '';
    var out = JSON.stringify({ ok: false, error: err.toString() });
    if (cb) return ContentService.createTextOutput(cb + '(' + out + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
    return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    var raw = '';
    if (e.postData && e.postData.contents) raw = e.postData.contents;
    else if (e.parameters && e.parameters.data) raw = e.parameters.data[0];
    var data = JSON.parse(raw);
    var result = dispatch(data);
    return ContentService.createTextOutput(result.getContent()).setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

function dispatch(data) {
  var action = data.action || 'save';
  var who = whoAmI(data);
  var strict = enforce();
  // Comprobación de credenciales (sirve para el login de fábrica y de franquicia)
  if (action === 'auth_check') return jsonResp(who ? { ok: true, role: who.role, nombre: who.nombre || '' } : { ok: false, code: _lock ? 'LOCK' : 'AUTH' });
  // Gestión de accesos (solo fábrica) y solicitudes (solo franquicias): siempre exigen credenciales
  if (action === 'get_pins' || action === 'set_pin' || action === 'set_fab_pwd') {
    if (!(who && who.role === 'fab')) return denied();
    if (action === 'get_pins')    return getPins();
    if (action === 'set_pin')     return setPin(data);
    return setFabPwd(data);
  }
  if (action === 'get_ajustes') {
    if (!who) return denied();
    return getAjustes(who);
  }
  if (action === 'add_cliente' || action === 'set_precios') {
    if (!(who && who.role === 'fab')) return denied();
    return action === 'add_cliente' ? addCliente(data) : setPrecios(data);
  }
  if (action === 'set_ajustes') {
    if (!(who && who.role === 'fab')) return denied();
    return setAjustes(data);
  }
  if (action === 'excepcion') {
    if (!(who && who.role === 'franq')) return denied();
    return solicitarExcepcion(data, who);
  }
  if (action === 'save' || action === 'save_with_id') {
    if (strict) {
      if (!who) return denied();
      if (who.role === 'franq' && who.nombre !== data.heladeria) return denied();
    }
    return action === 'save' ? saveOrder(data) : saveOrderWithId(data);
  }
  if (action === 'list') {
    if (who && who.role === 'franq') return listOrders(data.limit, data.status, who.nombre);
    if (strict && !(who && who.role === 'fab')) return denied();
    return listOrders(data.limit, data.status, null);
  }
  if (action === 'get_avisos') {
    if (strict && !who) return denied();
    if (who && who.role === 'franq') data.franquicia = who.nombre;
    return getAvisos(data);
  }
  if (action === 'ai_chat') {
    if (strict && !who) return denied();
    return aiChat(data);
  }
  if (action === 'set_receipt') {
    if (strict && !who) return denied();
    return setReceipt(data, who);
  }
  if (action === 'salud' || action === 'restaurar') {
    if (strict && !(who && who.role === 'fab')) return denied();
    return action === 'salud' ? getSalud() : restaurarCopia(data);
  }
  // Solo fábrica
  if (action === 'update_items' || action === 'status' || action === 'set_aviso' || action === 'clear_aviso') {
    if (strict && !(who && who.role === 'fab')) return denied();
    if (action === 'update_items') return updateItems(data);
    if (action === 'status')       return updateStatus(data);
    if (action === 'set_aviso')    return setAviso(data);
    return clearAviso(data);
  }
  return jsonResp({ ok: false, error: 'Unknown action: ' + action });
}

function saveOrderWithId(data) {
  if (!data.heladeria || data.heladeria === 'Test' || !data.items || data.items.length === 0) {
    return jsonResp({ ok: false, error: 'Invalid order' });
  }
  // NOTE: the client-supplied data.id is intentionally ignored — it was computed from an
  // incomplete local order list and could collide with an existing id. The server always
  // assigns the authoritative id from the full sheet, under a lock to avoid races.
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var id, now;
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME);
    id    = getNextOrderNumber(data.heladeria || '');
    now   = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm');
    var fechaTxt = data.fecha_servicio ? ("'" + data.fecha_servicio) : '';
    sheet.appendRow([id, now, data.heladeria||'', data.contacto||'', data.telefono||'', fechaTxt, data.observaciones||'', JSON.stringify(data.items||[]), data.total||0, 'Pendiente', '', data.email||'']);
  } finally {
    lock.releaseLock();
  }
  sendEmailAndNtfy(data, now, id);
  return jsonResp({ ok: true, id: id });
}

function saveOrder(data) {
  if (!data.heladeria || data.heladeria === 'Test' || !data.items || data.items.length === 0) {
    return jsonResp({ ok: false, error: 'Invalid order' });
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var id, now;
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME);
    id    = getNextOrderNumber(data.heladeria || '');
    now   = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm');
    var fechaTxt = data.fecha_servicio ? ("'" + data.fecha_servicio) : '';
    sheet.appendRow([id, now, data.heladeria||'', data.contacto||'', data.telefono||'', fechaTxt, data.observaciones||'', JSON.stringify(data.items||[]), data.total||0, 'Pendiente', '', data.email||'']);
  } finally {
    lock.releaseLock();
  }
  sendEmailAndNtfy(data, now, id);
  return jsonResp({ ok: true, id: id });
}

function updateItems(data) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  // Iterate from the last row backward: if a duplicate id ever exists, the most recently
  // appended (i.e. the active) row is always the correct one to update.
  for (var i = rows.length - 1; i >= 1; i--) {
    if (rows[i][0] === data.id) {
      sheet.getRange(i+1, 8).setValue(JSON.stringify(data.items||[]));
      if (data.total !== undefined) sheet.getRange(i+1, 9).setValue(data.total);
      return jsonResp({ ok: true });
    }
  }
  return jsonResp({ ok: false, error: 'Not found: ' + data.id });
}

function sendEmailAndNtfy(data, now, id) {
  var fechaLeg = data.fecha_servicio || '-';
  try {
    var p = data.fecha_servicio.split('-');
    var d = new Date(parseInt(p[0]), parseInt(p[1])-1, parseInt(p[2]));
    var meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    fechaLeg = d.getDate() + ' de ' + meses[d.getMonth()] + ' de ' + d.getFullYear();
  } catch(ex) {}
  var franquicia = (data.heladeria || '').replace(/^cassata\s*/i, '');
  var asunto = '[' + id + '] Pedido Cassata ' + franquicia;
  var cuerpo = 'Nuevo pedido.\nN: ' + id + '\nHeladeria: ' + (data.heladeria||'-') + '\nEntrega: ' + fechaLeg;
  try { GmailApp.sendEmail(EMAIL_TO, asunto, cuerpo); } catch(ex) {}
  try {
    if (!prop('NTFY_TOPIC')) throw new Error('sin NTFY_TOPIC');
    UrlFetchApp.fetch('https://ntfy.sh/' + prop('NTFY_TOPIC'), {
      method: 'post',
      headers: { 'Title': '[' + id + '] ' + franquicia, 'Priority': 'high' },
      payload: 'Entrega: ' + fechaLeg
    });
  } catch(ex) {}
}

function listOrders(limit, status, soloFranquicia) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  var orders = [];
  var activeOnly = status === 'activos';
  var maxRows = 50;
  if (activeOnly || limit === 'all') maxRows = 0;
  else if (limit) maxRows = parseInt(limit) || 50;
  var count = 0;
  for (var i = rows.length - 1; i >= 1; i--) {
    if (maxRows > 0 && count >= maxRows) break;
    var r = rows[i];
    if (soloFranquicia && r[2] !== soloFranquicia) continue;
    var st = r[9];
    if (activeOnly && st !== 'Pendiente' && st !== 'En preparación') continue;
    var items = [];
    try { items = JSON.parse(r[7]); } catch(ex) {}
    count++;
    orders.push({ id:r[0], createdAt:r[1], heladeria:r[2], contacto:r[3], telefono:r[4], fecha:r[5], obs:r[6], items:items, total:parseFloat(r[8])||0, status:r[9], mensaje:r[10]||'', email:r[11]||'', recepcion:r[12]||'' });
  }
  return jsonResp({ ok: true, orders: orders });
}

function updateStatus(data) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  // Iterate from the last row backward: if a duplicate id ever exists, the most recently
  // appended (i.e. the active) row is always the correct one to update.
  for (var i = rows.length - 1; i >= 1; i--) {
    if (rows[i][0] === data.id) {
      sheet.getRange(i+1, 10).setValue(data.status);
      if (data.mensaje !== undefined) sheet.getRange(i+1, 11).setValue(data.mensaje||'');
      if (data.status === 'Enviado' || data.status === 'En preparación') {
        var emailFranq = rows[i][11] || '';
        if (emailFranq) sendStatusEmailToFranquicia(rows[i], data.status, data.mensaje||'', emailFranq);
      }
      return jsonResp({ ok: true });
    }
  }
  return jsonResp({ ok: false, error: 'Not found' });
}

function sendStatusEmailToFranquicia(row, status, mensaje, emailTo) {
  try {
    var id=row[0]||'', heladeria=row[2]||'', contacto=row[3]||'';
    var titulo = status === 'Enviado' ? 'Tu pedido esta en camino' : 'Tu pedido esta preparado';
    MailApp.sendEmail({ to: emailTo, subject: 'Pedido '+id+' - '+titulo, body: 'Hola '+contacto+', tu pedido '+id+' de '+heladeria+'. '+titulo+'.' });
  } catch(e) { Logger.log('Error: '+e.toString()); }
}

function jsonResp(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function aiChat(data) {
  try {
    var response = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-api-key': prop('ANTHROPIC_API_KEY'),
        'anthropic-version': '2023-06-01'
      },
      payload: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        system: data.system || '',
        messages: data.messages || []
      }),
      muteHttpExceptions: true
    });
    var result = JSON.parse(response.getContentText());
    if (result.error) return jsonResp({ ok: false, error: result.error.message });
    var text = result.content && result.content[0] ? result.content[0].text : 'Sin respuesta';
    return jsonResp({ ok: true, content: text });
  } catch(e) {
    return jsonResp({ ok: false, error: e.toString() });
  }
}

const AVISOS_SHEET = 'Avisos';

function getAvisosSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(AVISOS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(AVISOS_SHEET);
    sheet.appendRow(['ID', 'Mensaje', 'Franquicias', 'Activo', 'Creado', 'Desde', 'Hasta']);
  }
  return sheet;
}

function avisoFecha(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Europe/Madrid', 'yyyy-MM-dd');
  return String(v).slice(0, 10);
}
function getAvisos(data) {
  var sheet = getAvisosSheet();
  var rows = sheet.getDataRange().getValues();
  var avisos = [];
  var franquicia = (data && data.franquicia) ? data.franquicia : '';
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var activo = r[3];
    if (activo !== true && activo !== 'TRUE' && activo !== 'true') continue;
    var franqs = String(r[2] || '');
    if (franquicia && franqs !== 'Todas' && franqs.indexOf(franquicia) === -1) continue;
    var desde = avisoFecha(r[5]), hasta = avisoFecha(r[6]);
    // Las franquicias solo ven los avisos dentro de su fecha; fábrica los ve todos (con sus fechas)
    if (franquicia) {
      var hoy = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd');
      if (desde && hoy < desde) continue;
      if (hasta && hoy > hasta) continue;
    }
    avisos.push({ id: r[0], mensaje: r[1], franquicias: r[2], creado: r[4], desde: desde, hasta: hasta });
  }
  return jsonResp({ ok: true, avisos: avisos });
}

function setAviso(data) {
  if (!data.mensaje) return jsonResp({ ok: false, error: 'Mensaje requerido' });
  var sheet = getAvisosSheet();
  var id = 'AV-' + new Date().getTime();
  var now = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm');
  var franquicias = data.franquicias || 'Todas';
  var re = /^\d{4}-\d{2}-\d{2}$/;
  var desde = re.test(String(data.desde || '')) ? data.desde : '', hasta = re.test(String(data.hasta || '')) ? data.hasta : '';
  sheet.appendRow([id, data.mensaje, franquicias, true, now, '', '']);
  var last = sheet.getLastRow();
  sheet.getRange(last, 6, 1, 2).setNumberFormat('@').setValues([[desde, hasta]]);
  return jsonResp({ ok: true, id: id });
}

function clearAviso(data) {
  var sheet = getAvisosSheet();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(data.id)) {
      sheet.getRange(i+1, 4).setValue(false);
      return jsonResp({ ok: true });
    }
  }
  return jsonResp({ ok: false, error: 'Not found' });
}


function setReceipt(data, who) {
  if (!data.id) return jsonResp({ ok: false, error: 'Id requerido' });
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (rows[i][0] === data.id) {
      if (who && who.role === 'franq' && rows[i][2] !== who.nombre) return denied();
      var now = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm');
      var payload = { items: data.items || [], fecha: now };
      sheet.getRange(i+1, 13).setValue(JSON.stringify(payload));
      var issues = (data.items||[]).filter(function(it){ return it.estado && it.estado !== 'ok'; });
      if (issues.length) {
        var franquicia = (rows[i][2] || data.heladeria || '').toString();
        var asunto = '⚠️ Incidencia en recepción — ' + franquicia + ' (' + data.id + ')';
        var cuerpo = 'Se han detectado incidencias al recibir el pedido ' + data.id + ' (' + franquicia + '):\n\n' +
          issues.map(function(it){
            var tag = it.estado === 'falta' ? 'FALTA' : 'DAÑADO';
            return '- ' + (it.nombre||'Producto') + ' x' + (it.qty||'') + ': ' + tag + (it.nota ? (' — ' + it.nota) : '');
          }).join('\n');
        try { GmailApp.sendEmail(EMAIL_TO, asunto, cuerpo); } catch(ex) {}
      }
      return jsonResp({ ok: true });
    }
  }
  return jsonResp({ ok: false, error: 'Pedido no encontrado: ' + data.id });
}


// ── COPIA DE SEGURIDAD DIARIA ─────────────────────────────────
// Cada madrugada guarda una copia de esta hoja en Drive (carpeta "Copias Cassata Pedidos")
// y conserva las 45 últimas. Se activa una vez ejecutando instalarCopiaDiaria().
function copiaDiaria() {
  try { copiaDiariaInterna(); }
  catch (e) { try { GmailApp.sendEmail(EMAIL_TO, '[AVISO] Ha fallado la copia diaria', 'Error: ' + e); } catch (x) {} }
}
function copiaDiariaInterna() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var it = DriveApp.getFoldersByName('Copias Cassata Pedidos');
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder('Copias Cassata Pedidos');
  var name = 'Pedidos Cassata ' + Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd');
  if (folder.getFilesByName(name).hasNext()) return;          // ya hecha hoy
  DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  var files = [], fi = folder.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort(function(a, b) { return b.getDateCreated() - a.getDateCreated(); });
  for (var i = 45; i < files.length; i++) files[i].setTrashed(true);
}
function listarCopias() {
  var it = DriveApp.getFoldersByName('Copias Cassata Pedidos'), out = [];
  if (!it.hasNext()) return out;
  var fi = it.next().getFiles();
  while (fi.hasNext()) { var f = fi.next(); out.push({ id: f.getId(), nombre: f.getName(), creada: f.getDateCreated().getTime() }); }
  out.sort(function(a, b) { return b.creada - a.creada; });
  return out;
}
// Estado de salud del sistema (solo fábrica)
function getSalud() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sheet = ss.getSheetByName(SHEET_NAME);
  var n = Math.max(0, sheet.getLastRow() - 1);
  var ultimo = n ? String(sheet.getRange(sheet.getLastRow(), 2).getValue()) : '';
  var copias = [], errCopias = '';
  try { copias = listarCopias(); } catch (e) { errCopias = String(e); }
  var trig = ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === 'copiaDiaria'; }).length;
  var cuota = -1; try { cuota = MailApp.getRemainingDailyQuota(); } catch (e) {}
  return jsonResp({ ok: true, pedidos: n, ultimoPedido: ultimo,
    copias: copias.slice(0, 45), ultimaCopia: copias.length ? copias[0].creada : 0, errCopias: errCopias,
    trigger: trig > 0, correosRestantes: cuota,
    claves: { ia: !!prop('ANTHROPIC_API_KEY'), ntfy: !!prop('NTFY_TOPIC'), pins: !!prop('PINS_JSON'), fab: !!prop('FAB_PWD'), enforce: prop('ENFORCE') === '1' },
    ahora: new Date().getTime() });
}
// Recupera de una copia SOLO los pedidos que faltan en la hoja actual (nunca borra ni pisa nada)
function restaurarCopia(data) {
  var id = String(data.copia || '');
  if (!listarCopias().some(function(c) { return c.id === id; })) return jsonResp({ ok: false, error: 'Copia no encontrada' });
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var cur = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    var src = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
    if (!src) return jsonResp({ ok: false, error: 'La copia no tiene hoja de pedidos' });
    var tengo = {};
    cur.getDataRange().getValues().forEach(function(r, i) { if (i > 0) tengo[String(r[0])] = 1; });
    var srows = src.getDataRange().getValues(), add = [];
    for (var i = 1; i < srows.length; i++) {
      var r = srows[i];
      if (!r[0] || tengo[String(r[0])]) continue;
      if (typeof r[5] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r[5])) r[5] = "'" + r[5];
      add.push(r);
    }
    if (add.length) cur.getRange(cur.getLastRow() + 1, 1, add.length, add[0].length).setValues(add);
    return jsonResp({ ok: true, restaurados: add.length, revisados: srows.length - 1 });
  } finally { lock.releaseLock(); }
}
function instalarCopiaDiaria() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'copiaDiaria') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('copiaDiaria').timeBased().everyDays(1).atHour(3).create();
  copiaDiaria();
}


// ── GESTIÓN DE PIN Y CONTRASEÑA DESDE EL PANEL ────────────────
function getPins() {
  var m = pinsMap(), porNombre = {};
  Object.keys(m).forEach(function(pin) { porNombre[m[pin]] = pin; });
  return jsonResp({ ok: true, pins: porNombre });
}
function setPin(data) {
  var nombre = String(data.nombre || ''), nuevo = String(data.pin || '');
  if (!/^\d{4}$/.test(nuevo)) return jsonResp({ ok: false, error: 'El PIN debe tener 4 cifras' });
  var m = pinsMap(), existe = false;
  Object.keys(m).forEach(function(pin) { if (m[pin] === nombre) existe = true; });
  if (!existe) return jsonResp({ ok: false, error: 'Franquicia desconocida' });
  if (m[nuevo] && m[nuevo] !== nombre) return jsonResp({ ok: false, error: 'Ese PIN ya lo usa otra franquicia' });
  Object.keys(m).forEach(function(pin) { if (m[pin] === nombre) delete m[pin]; });
  m[nuevo] = nombre;
  PropertiesService.getScriptProperties().setProperty('PINS_JSON', JSON.stringify(m));
  return jsonResp({ ok: true });
}
function setFabPwd(data) {
  var nuevo = String(data.nuevo || '');
  if (nuevo.length < 8) return jsonResp({ ok: false, error: 'La contraseña debe tener al menos 8 caracteres' });
  PropertiesService.getScriptProperties().setProperty('FAB_PWD', nuevo);
  return jsonResp({ ok: true });
}

// ── SOLICITUD DE EXCEPCIÓN DE FECHA (la franquicia necesita entrega antes del plazo) ──
function solicitarExcepcion(data, who) {
  var fecha = String(data.fecha || '').slice(0, 10), motivo = String(data.motivo || '').slice(0, 500),
      tel = String(data.telefono || '').slice(0, 30), contacto = String(data.contacto || '').slice(0, 80);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return jsonResp({ ok: false, error: 'Fecha no válida' });
  var franq = who.nombre.replace(/^cassata\s*/i, '');
  var cuerpo = 'Solicitud de excepción de plazo\n\nFranquicia: ' + who.nombre + '\nFecha deseada: ' + fecha +
    '\nContacto: ' + (contacto || '-') + '\nTeléfono: ' + (tel || '-') + '\nMotivo: ' + (motivo || '-');
  try { GmailApp.sendEmail(EMAIL_TO, '[EXCEPCIÓN] ' + franq + ' pide entrega el ' + fecha, cuerpo); } catch (ex) {}
  try {
    if (prop('NTFY_TOPIC')) UrlFetchApp.fetch('https://ntfy.sh/' + prop('NTFY_TOPIC'), {
      method: 'post',
      headers: { 'Title': 'Excepcion de plazo - ' + franq, 'Priority': 'high' },
      payload: 'Pide entrega el ' + fecha + (tel ? ' · Tel ' + tel : '')
    });
  } catch (ex) {}
  return jsonResp({ ok: true });
}


// ── AJUSTES: pedido mínimo, productos agotados y precios por franquicia ──
// Se guardan en la propiedad AJUSTES_JSON: {minimo:0, agotados:[nombres], precios:{franquicia:{dto:0, prods:{nombre:%}}}}
function leerAjustes() {
  try { var a = JSON.parse(prop('AJUSTES_JSON') || '{}'); } catch (e) { a = {}; }
  return { minimo: Number(a.minimo) || 0, agotados: a.agotados || [], precios: a.precios || {} };
}
function getAjustes(who) {
  var a = leerAjustes();
  a.precios = leerPrecios(who.role === 'franq' ? who.nombre : '');
  return jsonResp({ ok: true, ajustes: a });
}
// Tarifas por cliente: hoja "Precios" (Cliente | Producto | p55 | p25 | p). Producto "*" = descuento % general.
function preciosSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Precios');
  if (!sh) { sh = ss.insertSheet('Precios'); sh.appendRow(['Cliente', 'Producto', 'Precio 5,5L / unidad', 'Precio 2,5L', 'Precio']); }
  return sh;
}
function leerPrecios(solo) {
  var rows = preciosSheet().getDataRange().getValues(), out = {};
  for (var i = 1; i < rows.length; i++) {
    var f = String(rows[i][0]), n = String(rows[i][1]);
    if (!f || (solo && f !== solo)) continue;
    if (!out[f]) out[f] = { dto: 0, prods: {} };
    if (n === '*') { out[f].dto = Number(rows[i][2]) || 0; continue; }
    if (n === '#MIN') { out[f].minimo = Number(rows[i][2]) || 0; continue; }
    var o = {};
    if (rows[i][2] !== '') o.p55 = Number(rows[i][2]);
    if (rows[i][3] !== '') o.p25 = Number(rows[i][3]);
    if (rows[i][4] !== '') o.p = Number(rows[i][4]);
    out[f].prods[n] = o;
  }
  return out;
}
function setPrecios(data) {
  var f = String(data.franq || '').slice(0, 60);
  var m = pinsMap(), existe = false;
  Object.keys(m).forEach(function(p) { if (m[p] === f) existe = true; });
  if (!existe) return jsonResp({ ok: false, error: 'Cliente desconocido' });
  var sh = preciosSheet(), rows = sh.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) if (String(rows[i][0]) === f) sh.deleteRow(i + 1);
  var nuevas = [], num = function(v) { v = Number(v); return (isNaN(v) || v < 0) ? '' : Math.round(v * 100) / 100; };
  var dto = Math.min(90, Math.max(-50, Number(data.dto) || 0));
  if (dto) nuevas.push([f, '*', dto, '', '']);
  if (data.minimo !== undefined && data.minimo !== null && data.minimo !== '') nuevas.push([f, '#MIN', Math.max(0, Number(data.minimo) || 0), '', '']);
  var pr = data.prods || {};
  Object.keys(pr).slice(0, 600).forEach(function(n) {
    var v = pr[n] || {};
    if (v.p55 === undefined && v.p25 === undefined && v.p === undefined) return;
    nuevas.push([f, String(n).slice(0, 120), v.p55 === undefined ? '' : num(v.p55), v.p25 === undefined ? '' : num(v.p25), v.p === undefined ? '' : num(v.p)]);
  });
  if (nuevas.length) {
    var r0 = sh.getLastRow() + 1;
    sh.getRange(r0, 1, nuevas.length, 5).setValues(nuevas);
  }
  return jsonResp({ ok: true, filas: nuevas.length });
}
function addCliente(data) {
  var nombre = String(data.nombre || '').trim().slice(0, 40), pin = String(data.pin || '');
  if (nombre.length < 2) return jsonResp({ ok: false, error: 'Pon un nombre' });
  if (!/^\d{4}$/.test(pin)) return jsonResp({ ok: false, error: 'El PIN debe tener 4 cifras' });
  var m = pinsMap();
  if (m[pin]) return jsonResp({ ok: false, error: 'Ese PIN ya lo usa otro cliente' });
  var existe = false;
  Object.keys(m).forEach(function(p) { if (m[p].toLowerCase() === nombre.toLowerCase()) existe = true; });
  if (existe) return jsonResp({ ok: false, error: 'Ya existe un cliente con ese nombre' });
  m[pin] = nombre;
  PropertiesService.getScriptProperties().setProperty('PINS_JSON', JSON.stringify(m));
  return jsonResp({ ok: true });
}
function setAjustes(data) {
  var a = data.ajustes || {}, out = { minimo: 0, agotados: [], precios: {} };
  out.minimo = Math.max(0, Number(a.minimo) || 0);
  (a.agotados || []).slice(0, 200).forEach(function(n) { out.agotados.push(String(n).slice(0, 120)); });
  var txt = JSON.stringify(out);
  if (txt.length > 8500) return jsonResp({ ok: false, error: 'Demasiados ajustes' });
  PropertiesService.getScriptProperties().setProperty('AJUSTES_JSON', txt);
  return jsonResp({ ok: true });
}
