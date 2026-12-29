// Prioridad de fuentes: un entreno en varias plataformas cuenta una vez, manda Strava y no se pierde nada.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({window: {}});
for (const f of ['analysis.js', 'fuentes.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/js', f), 'utf8'), ctx);
const {FUENTES: F, AN} = ctx.window;
const act = (c) => ({id: 's1', origen: 'strava', tipo: 'Run', fecha: '2026-11-04T20:15:00', nombre: 'Rodaje', seg_mov: 3000, seg_total: 3100, metros: 10000, fc: null, descripcion: null, ...c});
const plano = (x) => JSON.parse(JSON.stringify(x));

test('mismo entreno en Strava y en el reloj: cuenta una vez, manda Strava y el reloj rellena huecos', () => {
  const reloj = act({id: 'f1', origen: 'archivo', tipo: '', sport: 'run', fecha: '2026-11-04T20:15:40', metros: 10100, seg_mov: 3010, fc: 150});
  const u = F.unificar([reloj, act()]);
  assert.strictEqual(u.length, 1);
  assert.strictEqual(u[0].id, 's1');
  assert.strictEqual(u[0].metros, 10000);
  assert.strictEqual(u[0].fc, 150);
  assert.deepStrictEqual(plano(u[0].fuentes), ['strava', 'archivo']);
  const R = AN.analizar(u, {}, AN.parse('2026-11-05'));
  assert.strictEqual(R.deportes90[0].km, 10);
});

test('entrenos distintos del mismo día no se unen', () => {
  assert.strictEqual(F.unificar([act(), act({id: 'f1', origen: 'archivo', sport: 'run', fecha: '2026-11-04T08:00:00'})]).length, 2, 'doble sesión');
  assert.strictEqual(F.unificar([act(), act({id: 's2', metros: 5000})]).length, 2, 'distancia distinta');
  assert.strictEqual(F.unificar([act({seg_mov: 480, seg_total: 480, metros: 0}), act({id: 's2', seg_mov: 500, seg_total: 500, metros: 0, fecha: '2026-11-04T20:23:30'})]).length, 2, 'dos cortos seguidos');
});

test('un entreno a mano se une por día y deporte, y solo a uno', () => {
  const m = (id) => act({id, origen: 'manual', tipo: '', sport: 'run', fecha: '2026-11-04T12:00:00', metros: 0, rpe: 6});
  assert.strictEqual(F.unificar([m('m1'), act()]).length, 1);
  assert.strictEqual(F.unificar([m('m1'), m('m2'), act()]).length, 2);
});

test('fuerza grabada con Hevy y con el reloj, ambas en Strava: una sesión con pulso y series', () => {
  const [u, ...resto] = F.unificar([act({id: 's1', tipo: 'WeightTraining', metros: 0, descripcion: 'Sentadilla\nSerie 1: 80 kg x 5'}),
    act({id: 's2', tipo: 'WeightTraining', metros: 0, fc: 120, fecha: '2026-11-04T20:17:00'})]);
  assert.strictEqual(resto.length, 0);
  assert.strictEqual(u.fc, 120);
  assert.match(u.descripcion, /80 kg x 5/);
});

test('lee los entrenos de intervals.icu y descarta los huecos de Strava', () => {
  const [a, ...resto] = F.entrenosDeIntervals([
    {id: 'i1', start_date_local: '2026-12-01T08:00:00', type: 'Run', name: 'Rodaje', source: 'SUUNTO', moving_time: 3000, elapsed_time: 3100, distance: 10000, average_heartrate: 150, max_heartrate: 175,
      total_elevation_gain: 80, average_cadence: 85, calories: 600},
    {id: '99', start_date_local: '2026-12-02T08:00:00', source: 'STRAVA'}, {id: 'i3'}]);
  assert.strictEqual(resto.length, 0);
  assert.deepStrictEqual([a.id, a.origen, a.api, a.seg_mov, a.metros, a.fc, a.calorias, a.desnivel], ['i1', 'suunto', true, 3000, 10000, 150, 600, 80]);
  assert.strictEqual(AN.deporte(a), 'run');
});

test('el mismo entreno en el export de Strava y en el Suunto cuenta una vez y manda Strava', () => {
  const [u, ...resto] = F.unificar([act({id: 'i1', origen: 'suunto', api: true, fc: 150, calorias: 600, metros: 10050}), act()]);
  assert.strictEqual(resto.length, 0);
  assert.deepStrictEqual([u.id, u.metros, u.fc, u.calorias], ['s1', 10000, 150, 600]);
});

test('sincronizar aplica ediciones y borrados sin perder recorridos, export ni entrenos propios', () => {
  const api = (id, c) => act({id, origen: 'suunto', api: true, ...c});
  const r = F.aplicarApi([api('i1', {ruta: [[1, 2]]}), api('i2'), act({id: 's3'}), act({id: 'm1', origen: 'manual'})], [api('i1', {nombre: 'Nuevo nombre'}), api('i4')]);
  assert.deepStrictEqual(plano(r.map((a) => a.id)), ['i1', 'i4', 's3', 'm1']);
  assert.strictEqual(r[0].nombre, 'Nuevo nombre');
  assert.deepStrictEqual(plano(r[0].ruta), [[1, 2]]);
});

test('lee sueño y recuperación; ignora vacíos y el pulso estimado', () => {
  const s = plano(F.saludDeIntervals([{id: '2026-12-02', sleepSecs: 27000, sleepScore: 82, hrv: 58.5, restingHR: 48, steps: 0}, {id: '2026-12-01', restingHR: 50, tempRestingHR: true, hrv: null}, {id: '2026-12-01', steps: 9000}]));
  assert.deepStrictEqual(s.map((f) => [f.dia, f.metrica, f.valor]), [['2026-12-01', 'pasos', 9000], ['2026-12-02', 'sueno_min', 450], ['2026-12-02', 'sueno_puntos', 82], ['2026-12-02', 'hrv_ms', 58.5], ['2026-12-02', 'fc_reposo', 48]]);
});

test('las métricas nuevas del reloj se guardan y el peso estimado se ignora', () => {
  const s = plano(F.saludDeIntervals([{id: '2026-12-02', vo2max: 47, spO2: 96, weight: 74.5, bodyFat: 15}, {id: '2026-12-03', weight: 74.5, tempWeight: true}]));
  assert.deepStrictEqual(s.map((f) => [f.metrica, f.valor]), [['vo2max', 47], ['spo2', 96], ['peso_kg', 74.5], ['grasa_pct', 15]]);
});

test('zonas de pulso, series de fuerza e identificador para pedir el detalle', () => {
  const [a] = F.entrenosDeIntervals([{id: 'i7', start_date_local: '2026-12-01T08:00:00', type: 'WeightTraining', source: 'HEVY', moving_time: 3000, icu_hr_zones: [120, 140, 160], icu_hr_zone_times: [60, 600, 30],
    strength: {exercises: [{name: 'Press de banca', sets: [{kg: 60, reps: 8}, {kg: 62.5, reps: 6}]}]}}]);
  assert.deepStrictEqual([plano(a.zonas_ppm), plano(a.zonas_seg)], [[120, 140, 160], [60, 600, 30]]);
  assert.deepStrictEqual(plano(AN.seriesHevy(a.descripcion)).map((s) => s.slice(1)), [[60, 8], [62.5, 6]]);
  const [u] = F.unificar([act({tipo: 'WeightTraining', metros: 0, fecha: '2026-12-01T08:00:20'}), a]);
  assert.deepStrictEqual([u.id, u.id_api, u.zonas_seg.length], ['s1', 'i7', 3]);
});

test('del detalle solo se guarda lo que trae dato', () => {
  assert.deepStrictEqual(plano(F.extrasDeIntervals({average_temp: 0, max_speed: 5.1, gap: null, device_name: '', icu_hrr: {hrr: 32}, otro: 1})), {temp: 0, vel_max: 5.1, hrr: 32});
});

test('resume el recorrido conservando inicio y fin', () => {
  const r = F.resumirRuta([null, ...Array.from({length: 500}, (_, i) => [i, i])]);
  assert.strictEqual(r.length, 200);
  assert.deepStrictEqual(plano([r[0], r[199]]), [[0, 0], [499, 499]]);
  assert.strictEqual(F.resumirRuta(null), null);
});

test('lectura conjunta: compara con la media propia, avisa y no usa datos viejos', () => {
  const hoy = AN.parse('2026-11-30');
  const dia = (n) => AN.iso(AN.addDays(hoy, -n));
  const f = (metrica, n, valor) => ({metrica, dia: dia(n), valor, fuente: 'Suunto'});
  const base = Array.from({length: 10}, (_, i) => [f('hrv_ms', i + 1, 60), f('fc_reposo', i + 1, 50)]).flat();
  assert.strictEqual(F.lectura({frescura: 0}, [...base, f('hrv_ms', 0, 61), f('fc_reposo', 0, 50), f('sueno_min', 0, 480)], hoy).nivel, 'ok');
  assert.strictEqual(F.lectura({frescura: 0}, [...base, f('hrv_ms', 0, 60), f('fc_reposo', 0, 50), f('sueno_min', 0, 360)], hoy).puntos, 75);
  const mal = F.lectura({frescura: -35}, [...base, f('hrv_ms', 0, 40), f('fc_reposo', 0, 58), f('sueno_min', 0, 300)], hoy);
  assert.strictEqual(mal.nivel, 'bad');
  assert.strictEqual(mal.avisos.length, 4);
  assert.ok(mal.puntos <= 59);
  assert.strictEqual(F.lectura(null, [f('sueno_min', 3, 300)], hoy).texto, null);
  assert.strictEqual(F.lectura(null, [f('hrv_ms', 0, 20)], hoy).avisos.length, 0, 'sin media propia no hay aviso');
});
