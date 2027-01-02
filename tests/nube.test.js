const test = require('node:test');
const assert = require('node:assert');
const W = require('./cargar.js')();
const githubFalso = require('./github-falso.js');
const FOTO = (t) => `data:image/jpeg;base64,${Buffer.from(t).toString('base64')}`;
const ids = (l) => l.map((x) => x.id).sort().join();

// un dispositivo: su disco, su memoria y su motor. «medidas» hace de funcionalidad futura: la app aún no la tiene
async function dispositivo(g, datos = {}, conectar = true) {
  const disco = new Map(), ST = {perfil: {nombre: ''}, acts: [], salud: [], ajustes: {}, comidas: [], nutricion: {}, medidas: [], ...datos};
  const DB = {get: async (k) => structuredClone(disco.get(k)), set: async (k, v) => { disco.set(k, structuredClone(v)); }, del: async (k) => { disco.delete(k); }, claves: async () => [...disco.keys()]};
  const nube = W.crearNube({DB, ST, http: g.http});
  const poner = async (k, v) => { ST[k] = v; await DB.set(k, v); };
  for (const k of Object.keys(ST)) await DB.set(k, ST[k]);
  if (conectar) await nube.conectar('ana/entreno-datos', 'tok');
  return {ST, DB, disco, nube, poner, sync: () => nube.sincronizar()};
}

test('lo apuntado en el móvil aparece en el iPad y al revés, también en una lista que la app aún no tiene', async () => {
  const g = githubFalso(), movil = await dispositivo(g, {perfil: {nombre: 'Ana ñ €'}, medidas: [{id: 'm1', cintura: 80}]}), ipad = await dispositivo(g);
  await movil.sync(); await ipad.sync();
  assert.equal(ipad.ST.perfil.nombre, 'Ana ñ €');
  assert.equal(ids(ipad.ST.medidas), 'm1');
  await ipad.poner('medidas', [...ipad.ST.medidas, {id: 'm2', cintura: 79}]);
  await ipad.sync(); await movil.sync();
  assert.equal(ids(movil.ST.medidas), 'm1,m2');
  assert.equal(ids(movil.disco.get('medidas')), 'm1,m2');
});
test('un borrado llega al otro dispositivo y no reaparece', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'm1'}, {id: 'm2'}]}), b = await dispositivo(g);
  await a.sync(); await b.sync();
  await b.poner('medidas', b.ST.medidas.filter((x) => x.id !== 'm1'));
  await b.sync(); await a.sync(); await b.sync();
  assert.equal(ids(a.ST.medidas), 'm2'); assert.equal(ids(b.ST.medidas), 'm2');
});
test('sin cambios no se envía nada', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'b'}, {id: 'a'}]}), b = await dispositivo(g, {medidas: [{id: 'c'}]});
  await a.sync(); await b.sync(); await a.sync(); await b.sync();
  g.peticiones = [];
  await a.sync(); await b.sync();
  assert.deepEqual(g.peticiones, Array(2).fill('GET /repos/ana/entreno-datos/contents/datos'));
});
test('si los dos escriben a la vez, se vuelve a fusionar y no se pierde nada', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'm0'}]}), b = await dispositivo(g);
  await a.sync(); await b.sync();
  await a.poner('medidas', [...a.ST.medidas, {id: 'ma'}]); await b.poner('medidas', [...b.ST.medidas, {id: 'mb'}]);
  await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync();
  assert.equal(ids(a.ST.medidas), 'm0,ma,mb'); assert.equal(ids(b.ST.medidas), 'm0,ma,mb');
});
test('si GitHub devuelve un momento la versión anterior, no se borra lo recién apuntado', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'm1'}]});
  await a.sync();
  const viejo = g.archivos.get('datos/medidas.json');
  await a.poner('medidas', [{id: 'm1'}, {id: 'm2'}]); await a.sync();
  g.archivos.set('datos/medidas.json', viejo); await a.sync();
  assert.equal(ids(a.ST.medidas), 'm1,m2');
});
test('una pestaña con datos viejos en memoria no borra lo que guardó otra pestaña', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'm1'}]});
  await a.sync();
  await a.DB.set('medidas', [{id: 'm1'}, {id: 'm2'}]);  // otra pestaña: disco sí, memoria no
  await a.sync();
  assert.equal(ids(a.ST.medidas), 'm1,m2'); assert.equal(ids(g.leer('medidas')), 'm1,m2');
});
test('sin conexión falla sin perder datos y después se sube', async () => {
  const g = githubFalso(), a = await dispositivo(g);
  await a.sync(); g.caido = true;
  await a.poner('medidas', [{id: 'm1'}]);
  await assert.rejects(a.sync(), /Sin conexión/);
  g.caido = false; await a.sync();
  assert.equal(ids(g.leer('medidas')), 'm1');
});
test('fotos: se suben una vez, se bajan al verlas, se sustituyen y se borran', async () => {
  const g = githubFalso(), a = await dispositivo(g), b = await dispositivo(g);
  await a.DB.set('foto:c1', FOTO('uno')); await a.poner('comidas', [{id: 'c1', foto: true, foto_en: '1'}]);
  await a.sync(); await b.sync();
  assert.equal(await b.nube.foto('c1'), FOTO('uno'));
  await b.DB.set('foto:c1', FOTO('dos')); await b.poner('comidas', [{id: 'c1', foto: true, foto_en: '2'}]);
  await b.sync(); await a.sync();
  assert.ok(!a.disco.has('foto:c1'), 'la foto antigua se descarta');
  assert.equal(await a.nube.foto('c1'), FOTO('dos'));
  g.peticiones = []; await a.sync(); assert.ok(!g.peticiones.some((p) => p.startsWith('PUT')));
  await a.DB.del('foto:c1'); await a.poner('comidas', []);
  await a.sync(); await b.sync();
  assert.ok(!g.archivos.has('fotos/c1.jpg') && !b.disco.has('foto:c1') && !b.ST.comidas.length);
});
test('no se suben ni el token, ni los entrenos del reloj, ni el sueño', async () => {
  const g = githubFalso({token: 'secreto123'}), a = await dispositivo(g, {acts: [{id: 'i1', api: true}, {id: 's1'}], salud: [{dia: '2027-01-01'}], ajustes: {sync: 1}}, false);
  await a.nube.conectar('ana/entreno-datos', 'secreto123'); await a.sync();
  assert.equal(ids(g.leer('acts')), 's1'); assert.equal(ids(a.ST.acts), 'i1,s1');
  assert.ok(!g.archivos.has('datos/salud.json') && !g.archivos.has('datos/ajustes.json'));
  assert.ok(![...g.archivos.values()].some((x) => Buffer.from(x.content, 'base64').includes('secreto123')));
});
test('conexión: rechaza repos públicos, token malo y permisos de solo lectura; acepta el nombre suelto o el enlace', async () => {
  const g = githubFalso(), a = await dispositivo(g, {}, false);
  await assert.rejects(a.nube.conectar('entreno-datos', 'otro'), /no acepta el token/);
  await assert.rejects(a.nube.conectar('ana/otro', 'tok'), /No encuentro/);
  for (const r of ['entreno-datos', 'https://github.com/ana/entreno-datos.git', ' ana/entreno-datos/ ']) { await a.nube.conectar(r, 'tok'); assert.equal(a.nube.repo, 'ana/entreno-datos'); }
  g.soloLectura = true; await assert.rejects(a.sync(), /Read and write/);
  g.privado = false; await assert.rejects(a.nube.conectar('entreno-datos', 'tok'), /público/);
});
test('desconectar a mitad de un envío espera: vaciar este dispositivo no vacía los demás', async () => {
  const g = githubFalso(), a = await dispositivo(g, {medidas: [{id: 'm1'}]});
  await a.sync();
  await a.poner('medidas', [{id: 'm1'}, {id: 'm2'}]);
  const envio = a.sync().catch(() => {});
  await a.nube.desconectar(); await a.poner('medidas', []); await envio; await a.sync();
  assert.ok(ids(g.leer('medidas')).startsWith('m1'));
  assert.ok(![...a.disco.keys()].some((k) => k.startsWith('nube')));
});
