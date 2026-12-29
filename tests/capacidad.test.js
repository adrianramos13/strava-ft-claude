// Capacidad de la persona: historial reciente y datos físicos.
const test = require('node:test');
const assert = require('node:assert');
const {AN} = require('./cargar')();

const hoy = AN.parse('2026-03-02');
const dia = (n) => AN.iso(AN.addDays(hoy, n));
const run = (n, km, min) => ({fecha: dia(n), tipo: 'Run', nombre: 'Rodaje', seg_mov: min * 60, metros: km * 1000});

// 8 semanas: 3 carreras (8 + 7,5 + 15 km) y 1 de fuerza por semana
function historial8() {
  const acts = [];
  for (let w = 8; w >= 1; w--) {
    const l = -7 * w;
    acts.push(run(l + 1, 8, 45), run(l + 3, 7.5, 40), run(l + 6, 15, 90));
    acts.push({fecha: dia(l + 4), tipo: 'WeightTraining', nombre: 'Fuerza', seg_mov: 3300, metros: 0});
  }
  return acts;
}
const analizar = (acts, perfil = {}) => AN.analizar(acts, perfil, hoy);

test('historial de 8 semanas: sesiones, horas y nivel', () => {
  const c = analizar(historial8()).capacidad;
  assert.deepStrictEqual([c.sesionesSemana, c.horasSemana, c.nivel], [4, 3.8, 2]);
  assert.strictEqual(analizar([]).capacidad.nivel, 0);
});

test('edad, IMC y FC máxima estimada (Tanaka) desde el perfil', () => {
  const perfil = {fecha_nacimiento: '1966-03-03', altura_cm: 175, peso_kg: 98};
  const c = analizar(historial8(), perfil).capacidad;
  assert.strictEqual(c.edad, 59);  // cumple 60 mañana
  assert.strictEqual(c.peso_kg, 98);
  assert.strictEqual(c.imc, 32);
  assert.strictEqual(c.fcMaxEstimada, Math.round(208 - 0.7 * 59));
});

test('sin datos físicos: edad, IMC y FC estimada quedan en null', () => {
  const c = analizar(historial8()).capacidad;
  assert.deepStrictEqual([c.edad, c.imc, c.fcMaxEstimada], [null, null, null]);
});

test('la FC máxima estimada por edad se usa si no hay otra (ni perfil ni actividades)', () => {
  const conPulso = historial8().map((a) => ({...a, fc: 150}));
  assert.strictEqual(analizar(conPulso).meta.fc_max, null);
  assert.strictEqual(analizar(conPulso, {fecha_nacimiento: '1986-01-01'}).meta.fc_max, Math.round(208 - 0.7 * 40));
  assert.strictEqual(analizar(conPulso, {fecha_nacimiento: '1986-01-01', fc_max: 195}).meta.fc_max, 195);
});
