// COPIA DE SEGURIDAD del backend (Google Apps Script vinculado a la hoja "Pedidos Cassata").
// Copia a 11-dic-2026. El original vive en Sheets > Extensiones > Apps Script.
// Apps Script NO se despliega desde git: cualquier cambio se pega allí y se publica como nueva versión del despliegue (misma URL).
// OJO: la clave de la API NO está en esta copia (el repo es público). En el original sigue puesta a mano.

const SHEET_NAME = 'Pedidos Cassata';
const EMAIL_TO   = 'jmgil@heladeriascassata.es';
const NTFY_TOPIC = 'cassata-pedidos-jmgil';
const ANTHROPIC_API_KEY = '<<CLAVE-NO-SE-GUARDA-EN-GIT>>';

var FRANQ_CODES = {
  'Cassata Elda':          'ELD',
  'Cassata Petrer':        'PET',
  'Cassata Villena':       'VIL',
  'Cassata Alicante PAU5': 'PAU',
  'Cassata Toledo':        'TOL',
  'Otra franquicia':       'OTR'
};

function getNextOrderNumber(heladeria) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  var code  = FRANQ_CODES[heladeria] || 'PED';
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
  if (action === 'save')         return saveOrder(data);
  if (action === 'save_with_id') return saveOrderWithId(data);
  if (action === 'update_items') return updateItems(data);
  if (action === 'ai_chat')      return aiChat(data);
  if (action === 'list')         return listOrders(data ? data.limit : null, data ? data.status : null);
  if (action === 'status')       return updateStatus(data);
  if (action === 'get_avisos') return getAvisos(data);
  if (action === 'set_aviso') return setAviso(data);
  if (action === 'clear_aviso') return clearAviso(data);
  if (action === 'set_receipt') return setReceipt(data);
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
    UrlFetchApp.fetch('https://ntfy.sh/' + NTFY_TOPIC, {
      method: 'post',
      headers: { 'Title': '[' + id + '] ' + franquicia, 'Priority': 'high' },
      payload: 'Entrega: ' + fechaLeg
    });
  } catch(ex) {}
}

function listOrders(limit, status) {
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
        'x-api-key': ANTHROPIC_API_KEY,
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
    sheet.appendRow(['ID', 'Mensaje', 'Franquicias', 'Activo', 'Creado']);
  }
  return sheet;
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
    avisos.push({ id: r[0], mensaje: r[1], franquicias: r[2], creado: r[4] });
  }
  return jsonResp({ ok: true, avisos: avisos });
}

function setAviso(data) {
  if (!data.mensaje) return jsonResp({ ok: false, error: 'Mensaje requerido' });
  var sheet = getAvisosSheet();
  var id = 'AV-' + new Date().getTime();
  var now = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm');
  var franquicias = data.franquicias || 'Todas';
  sheet.appendRow([id, data.mensaje, franquicias, true, now]);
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


function setReceipt(data) {
  if (!data.id) return jsonResp({ ok: false, error: 'Id requerido' });
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  var rows  = sheet.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (rows[i][0] === data.id) {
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
