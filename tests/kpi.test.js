// Indicadores del cuerpo y análisis de cada actividad.
const test = require('node:test');
const assert = require('node:assert');
const {AN, KPI: K} = require('./cargar')();

const hoy = AN.parse('2026-03-02'), ahora = new Date('2026-03-02T20:00:00');
const dia = (n) => AN.iso(AN.addDays(hoy, n));
const act = (n, sport, min, extra = {}) => ({id: `${sport}${n}`, sport, d: AN.addDays(hoy, n), fecha: `${dia(n)}T08:00:00`, min, km: 0, seg_mov: min * 60, seg_total: min * 60, carga: min, ...extra});
const cerca = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} no está cerca de ${b}`);

test('recuperación: crece con la carga, se acumula, se alarga con avisos y llega a cero', () => {
  const una = K.recuperacion([act(0, 'run', 60, {carga: 100})], 50, 0, ahora);
  assert.strictEqual(una.ultima, 36);
  assert.strictEqual(una.horas, 25);  // acabó a las 9:00 y son las 20:00
  assert.strictEqual(K.recuperacion([act(0, 'run', 60, {carga: 100})], 50, 2, ahora).horas, 33);
  assert.ok(K.recuperacion([act(-1, 'run', 60, {carga: 150}), act(0, 'run', 60, {carga: 100})], 50, 0, ahora).horas > una.horas);
  assert.strictEqual(K.recuperacion([act(-9, 'run', 60, {carga: 100})], 50, 0, ahora).horas, 0);
  assert.strictEqual(K.recuperacion([], 50, 0, ahora), null);
});

test('estrés corporal: normal ronda 35, sube con malas señales y no se inventa sin señales del cuerpo', () => {
  const m = (hrv, fc, sueno) => ({hrv_ms: {valor: hrv, base: 60}, fc_reposo: {valor: fc, base: 50}, sueno_min: {valor: sueno}});
  const normal = K.estres(m(60, 50, 420), {fatiga: 50, forma: 50}), mal = K.estres(m(42, 58, 300), {fatiga: 90, forma: 50});
  cerca(normal.puntos, 35, 2);
  assert.strictEqual(normal.nivel, 'ok');
  assert.ok(mal.puntos > 70 && mal.nivel === 'bad');
  assert.strictEqual(K.estres({sueno_min: {valor: 400}}, {fatiga: 50, forma: 50}), null);
});

test('carga semanal: ratio 1 si entrenas siempre igual', () => {
  const pmc = Array.from({length: 40}, (_, i) => ({carga: i % 7 === 6 ? 0 : 50, forma: 40}));
  const c = K.ritmoCarga(pmc);
  cerca(c.ratio, 1, 0.001);
  assert.strictEqual(c.descansos, 1);
  assert.strictEqual(K.ritmoCarga(pmc.slice(0, 10)), null);
});

test('reparto por músculo: cada deporte suma 1', () => {
  Object.entries(K.REPARTO).forEach(([k, r]) => cerca(Object.values(r).reduce((s, x) => s + x, 0), 1, 1e-9, k));
});

test('zonas del cuerpo: correr carga gemelos, la fuerza cuenta sus series y todo baja con los días', () => {
  assert.strictEqual(K.zonasCuerpo([act(0, 'run', 60)], ahora)[0].zona, 'gemelo');
  const press = K.cargaMuscular(act(0, 'strength', 50, {descripcion: 'Press de banca\nSerie 1: 60 kg x 8\nSerie 2: 60 kg x 8'}));
  assert.strictEqual(press.pecho, 12);
  assert.strictEqual(press.cuadriceps, undefined);
  const [reciente] = K.zonasCuerpo([act(0, 'run', 60)], ahora), [vieja] = K.zonasCuerpo([act(-3, 'run', 60)], ahora);
  assert.ok(reciente.pct > 75 && reciente.horas > 0);
  assert.ok(vieja.pct < 25 && vieja.horas === 0);
});

// 10 km a 5:00/km a 1 muestra por segundo, con una pausa de 10 min en el km 5 y pulso que sube en la segunda mitad
const n = 3001, t = Array.from({length: n}, (_, i) => i + (i > 1500 ? 600 : 0));
const streams = [{type: 'time', data: t}, {type: 'distance', data: t.map((_, i) => i * 10 / 3)}, {type: 'heartrate', data: t.map((_, i) => (i <= 1500 ? 140 : 154))},
  {type: 'altitude', data: t.map((_, i) => 100 + i / 100)}, {type: 'latlng', data: t.map(() => 40), data2: t.map(() => -3)}, {type: 'cadence', data: t.map(() => null)}];

test('serie: reduce muestras, conserva extremos y descarta canales vacíos', () => {
  const s = K.leerSerie(streams);
  assert.strictEqual(s.t.length, 1500);
  assert.strictEqual(s.t[1499], 3600);
  assert.strictEqual(s.lon[0], -3);
  assert.strictEqual(s.cad, undefined);
  assert.strictEqual(K.leerSerie([]), null);
});

test('parciales, mejor tramo, zonas y deriva ignoran las pausas', () => {
  const s = K.leerSerie(streams), p = K.parciales(s);
  assert.strictEqual(p.length, 10);
  p.forEach((x) => cerca(x.seg, 300, 4));
  cerca(p[0].sube, 3, 0.1);
  cerca(K.mejorTramo(s, 5), 1500, 5);
  assert.strictEqual(K.mejorTramo(s, 20), null);
  const z = K.tiempoEnZonas(s, [120, 145, 160, 175, 190]);
  cerca(z[1], 1500, 5); cerca(z[2], 1500, 5);
  cerca(K.deriva(s), 9.1, 0.3);
});

test('comparación: solo con salidas parecidas y con al menos tres', () => {
  const corre = (d, km, min) => act(d, 'run', min, {km, metros: km * 1000, fc: 150});
  const a = corre(0, 10, 50), otras = [corre(-3, 10, 55), corre(-6, 9, 50), corre(-9, 11, 60), corre(-12, 30, 120)];
  const c = K.comparar(a, [...otras, a]);
  assert.strictEqual(c.n, 3);
  assert.strictEqual(c.mejorQue, 100);
  assert.ok(c.eficiencia > 0);
  assert.strictEqual(K.comparar(a, otras.slice(0, 2)), null);
});

test('racha: la semana actual vacía no la rompe', () => {
  assert.strictEqual(K.racha([act(-3, 'run', 30), act(-10, 'run', 30), act(-30, 'run', 30)], hoy), 2);
});
