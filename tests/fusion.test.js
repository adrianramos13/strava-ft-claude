const test = require('node:test');
const assert = require('node:assert');
const F = require('./cargar.js')().FUSION;
const plano = (v) => JSON.parse(JSON.stringify(v));
const ids = (l) => l.map((x) => x.id).join();

test('lo apuntado en dos dispositivos se suma', () => {
  assert.equal(ids(F.fusionar([{id: 'a'}], [{id: 'a'}, {id: 'b'}], [{id: 'a'}, {id: 'c'}])), 'a,b,c');
});
test('lo borrado en cualquiera de los dos no reaparece', () => {
  const base = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
  assert.equal(ids(F.fusionar(base, [{id: 'b'}, {id: 'c'}], [{id: 'a'}, {id: 'b'}])), 'b');
});
test('borrado en uno y editado en el otro: se conserva lo editado', () => {
  const base = [{id: 'a', n: 1}];
  assert.deepEqual(plano(F.fusionar(base, [], [{id: 'a', n: 2}])), [{id: 'a', n: 2}]);
  assert.deepEqual(plano(F.fusionar(base, [{id: 'a', n: 2}], [])), [{id: 'a', n: 2}]);
});
test('mismo registro editado en los dos: se unen los campos y en el mismo campo gana quien sincroniza', () => {
  const r = F.fusionar([{id: 'a', hora: '10', n: 1}], [{id: 'a', hora: '11', n: 2}], [{id: 'a', hora: '10', n: 3, nota: 'x'}]);
  assert.deepEqual(plano(r), [{id: 'a', hora: '11', n: 2, nota: 'x'}]);
});
test('fichas: cada campo por separado, también los anidados y los quitados', () => {
  const r = F.fusionar({peso: 80, f: {lun: 'x', mar: 'y'}}, {peso: 79, f: {lun: 'x', mar: 'y'}}, {peso: 80, altura: 180, f: {lun: 'x', mie: 'z'}});
  assert.deepEqual(plano(r), {peso: 79, altura: 180, f: {lun: 'x', mie: 'z'}});
});
test('primera vez: se suma todo y un dispositivo nuevo no pisa con sus campos vacíos', () => {
  assert.deepEqual(plano(F.fusionar(undefined, {nombre: '', peso: null, altura: 180}, {nombre: 'Ana', peso: 60, altura: null})), {nombre: 'Ana', peso: 60, altura: 180});
  assert.equal(ids(F.fusionar(undefined, [{id: 'b'}], [{id: 'a'}])), 'a,b');
});
test('el orden no cuenta como cambio y los registros sin id no se pierden', () => {
  assert.ok(F.igual(F.extraer('x', [{id: 'b'}, {id: 'a'}]), F.extraer('x', [{id: 'a'}, {id: 'b'}])));
  assert.equal(F.fusionar([], [{t: 'uno'}], [{t: 'dos'}]).length, 2);
});
test('no se comparten los datos del reloj, las cachés ni el estado de cada dispositivo', () => {
  const acts = [{id: 'i1', api: true}, {id: 's1'}];
  assert.equal(ids(F.extraer('acts', acts)), 's1');
  assert.equal(ids(F.aplicar('acts', [{id: 's2'}], acts)), 'i1,s2');
  const n = {objetivos: {kcal: 1}, cache: {arroz: []}};
  assert.deepEqual(plano(F.extraer('nutricion', n)), {objetivos: {kcal: 1}});
  assert.deepEqual(plano(F.aplicar('nutricion', {objetivos: null}, n)), {objetivos: null, cache: {arroz: []}});
  assert.ok(!F.sincronizable('salud') && !F.sincronizable('ajustes'));
  assert.ok(F.sincronizable('una_lista_futura'));
});
