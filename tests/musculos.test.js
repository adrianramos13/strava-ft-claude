// Reparto de series por músculo: nombres reales de Hevy en inglés y en español.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({window: {}});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/js/musculos.js'), 'utf8'), ctx);
const {MUSCULOS: M} = ctx.window;

test('reconoce el músculo principal', () => {
  Object.entries({'Overhead dumbbell press': 'hombro', 'Lateral raise generic': 'hombro', 'Standing ez bar biceps curl': 'biceps', 'Sentadilla (Barra)': 'cuadriceps', 'Peso muerto rumano': 'femoral',
    'Press de banca (Barra)': 'pecho', 'Prensa de piernas': 'cuadriceps', 'Remo con barra': 'dorsal', 'Jalón al pecho': 'dorsal', 'Curl femoral tumbado': 'femoral', 'Extensión de tríceps': 'triceps',
    'Elevación de talones': 'gemelo', 'Elevación de piernas colgado': 'abdomen', 'Hip Thrust': 'gluteo', 'Narrow grip bench press': 'pecho', 'Press militar': 'hombro'})
    .forEach(([ej, g]) => assert.strictEqual(M.gruposDe(ej)[0], g, ej));
});

test('cuenta series y avisa de lo que no reconoce', () => {
  const r = M.repartir([['Sentadilla', 80, 5], ['Sentadilla', 80, 5], ['Cosa rara', 10, 5]]);
  assert.strictEqual(r.total, 3);
  assert.strictEqual(r.porGrupo.cuadriceps, 2);
  assert.strictEqual(JSON.stringify(r.sinGrupo), '["Cosa rara"]');
});
