// Pruebas automáticas de Cassata Pedidos. Uso:  node tests/check.js
// Revisa lo básico antes de subir: sintaxis, secretos, festivos y funciones de claves/fechas.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let fallos = 0, ok = 0;
function t(nombre, cond, extra) { if (cond) { ok++; } else { fallos++; console.log('❌ ' + nombre + (extra ? ' → ' + extra : '')); } }

// 1) Sintaxis de todos los scripts y del backend
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
t('hay scripts en index.html', scripts.length > 0);
scripts.forEach((s, i) => { try { new Function(s); t('sintaxis script ' + i, true); } catch (e) { t('sintaxis script ' + i, false, e.message); } });
const back = fs.readFileSync(path.join(root, 'backend', 'Codigo.gs'), 'utf8');
try { new Function(back.replace(/^const /gm, 'var ')); t('sintaxis backend', true); } catch (e) { t('sintaxis backend', false, e.message); }

// 2) Secretos: nada de claves ni contraseñas en el repo público
['sk-ant-', 'cassata2025', 'ANTHROPIC_API_KEY *= *["\'][^"\']{10}'].forEach(p => {
  t('sin secreto "' + p + '" en index.html', !new RegExp(p).test(html));
  t('sin secreto "' + p + '" en backend', !new RegExp(p).test(back));
});
t('sin canal ntfy en claro', !/ntfy\.sh\/cassata/.test(html + back));

// 3) Funciones puras extraídas del código real
function extraer(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  if (i < 0) throw new Error('no encuentro ' + nombre);
  let j = src.indexOf('{', i), d = 0;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); } }
}
const todo = scripts.join('\n');
const festivos = todo.match(/const FESTIVOS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
t('lista de festivos encontrada', !!festivos);
const ctx = { Set };
vm.createContext(ctx);
vm.runInContext('const FESTIVOS=new Set([' + festivos[1] + ']);', ctx);
['nombreItem', 'nombreDeClave', 'isoDate', 'isHabil', 'eur', 'mesKeyPedido'].forEach(f => vm.runInContext(extraer(todo, f), ctx));
const r = (c) => vm.runInContext(c, ctx);

// claves de artículos
t("nombreItem normal", r("nombreItem('Chocolate|55')") === 'Chocolate');
t("nombreItem AUX", r("nombreItem('AUX|Cuchara Aut Inox N50|55')") === 'Cuchara Aut Inox N50');
t("nombreItem PAN", r("nombreItem('PAN|Barra|25')") === 'Barra');
t("nombreDeClave AUX", r("nombreDeClave('AUX|Gorra Cassata|55')") === 'Gorra Cassata');
t("nombreDeClave 2,5L", r("nombreDeClave('Chocolate|25')") === 'Chocolate');

// fechas y festivos
t('sábado no es hábil', r("isHabil(new Date(2026,11,12))") === false);
t('domingo no es hábil', r("isHabil(new Date(2026,11,13))") === false);
t('lunes normal es hábil', r("isHabil(new Date(2026,11,14))") === true);
t('8 dic 2026 festivo', r("isHabil(new Date(2026,11,8))") === false);
t('25 dic 2027 festivo', r("isHabil(new Date(2027,11,25))") === false);
t('1 ene 2027 festivo', r("isHabil(new Date(2027,0,1))") === false);
t('isoDate', r("isoDate(new Date(2027,2,5))") === '2027-03-05');

// precio actual a partir de una clave (usado por 'Repetir último pedido')
vm.runInContext(extraer(todo,'precioActualDe'),ctx);
vm.runInContext("var PRODUCTOS=[{cat:'x',items:[{n:'Choco',p55:10,p25:5}]}],AUX=[{cat:'y',items:[{n:'Vaso',p:2}]}];var window={};",ctx);
t('precio 5,5L',r("precioActualDe('Choco|55')")===10);
t('precio 2,5L',r("precioActualDe('Choco|25')")===5);
t('precio AUX',r("precioActualDe('AUX|Vaso|55')")===2);
t('precio desconocido',r("precioActualDe('Nada|55')")===null);

// importes y meses
t('eur formatea', r("eur(1234.5)") === '1234,50 €');
t('mes ISO', r("mesKeyPedido({fecha:'2026-12-08T00:00:00'})") === '2026-12');
t('mes dd/mm/aaaa', r("mesKeyPedido({fecha:'08/12/2026 10:00'})") === '2026-12');

// 4) Backend: acciones con credenciales
['get_pins', 'set_pin', 'set_fab_pwd', 'set_ajustes', 'set_precios', 'add_cliente', 'set_aviso', 'status', 'update_items'].forEach(a =>
  t('backend protege ' + a, new RegExp("'" + a + "'").test(back)));
t('backend tiene copia diaria', /function copiaDiaria/.test(back));

// 5) Bloqueo de PIN en el servidor (con CacheService simulado)
{
  const store={}, cacheMock={get:k=>store[k]===undefined?null:store[k],put:(k,v)=>{store[k]=v;},remove:k=>{delete store[k];}};
  const sb={CacheService:{getScriptCache:()=>cacheMock},GmailApp:{sendEmail(){}},UrlFetchApp:{fetch(){}},EMAIL_TO:'x',Object,String,Number,
    prop:k=>({FAB_PWD:'secreto-largo'}[k]||''),pinsMap:()=>({'1100':'Cassata Petrer'}),jsonResp:o=>o};
  vm.createContext(sb);
  const src=back.slice(back.indexOf('var _lock = false;'),back.indexOf('// Pone la tabla de PIN'));
  vm.runInContext(src,sb);
  const q=(d)=>vm.runInContext('whoAmI('+JSON.stringify(d)+')',sb);
  t('PIN bueno entra',q({pin:'1100',dev:'a'})&&q({pin:'1100',dev:'a'}).role==='franq');
  for(let i=0;i<5;i++) q({pin:'9999',dev:'b'});
  t('5 fallos bloquean el dispositivo',q({pin:'1100',dev:'b'})===null);
  t('otro dispositivo sigue entrando',q({pin:'1100',dev:'c'})!==null);
  t('sin credenciales no cuenta fallo',(q({dev:'d'}),store['f_d']===undefined));
  t('contraseña de fábrica entra',q({fab:'secreto-largo',dev:'e'}).role==='fab');
}

// 6) Expresiones del servidor con barra (antes se perdían y rompían PIN/fechas) y acciones nuevas solo de fábrica
t('backend: ninguna regex con d{ sin barra', !/[^\\A-Za-z]d\{\d\}/.test(back));
t('backend: ninguna regex con s* sin barra', !/\/\^[a-z]*s\*\//.test(back));
t('backend: salud y restaurar solo fábrica', /action === 'salud' \|\| action === 'restaurar'\) \{\s+if \(strict && !\(who && who\.role === 'fab'\)\) return denied/.test(back));

console.log((fallos ?'\n' + fallos + ' FALLO(S), ' : '\n') + ok + ' comprobaciones correctas.');
process.exit(fallos ? 1 : 0);
