// Alimentación (cálculos puros): macros por cantidad, objetivos sugeridos, cumplimiento y recomendaciones.
const test = require('node:test');
const assert = require('node:assert');
const cargar = require('./cargar');

const N = cargar().NUTRI;
const RUTA_HOY = '2026-12-31';
const alimento = (nombre, gramos, per100, extra = {}) => ({id: nombre, nombre, gramos, per100, fuente: 'usda', ...extra});
const comida = (dia, alimentos, franja = 'comida') => ({id: `${dia}${franja}`, dia, hora: '14:00', franja, alimentos});
// los arrays del contexto aislado tienen otro Array: se copian a uno de esta prueba para compararlos
const plano = (x) => JSON.parse(JSON.stringify(x));
const cerca = (a, b, margen = 0.05) => Math.abs(a - b) <= margen;
// días: cada resumen con sus objetivos y totales, en orden; el último es hoy
const dia = (fecha, total, obj, comidas = 1) => ({dia: fecha, comidas, total: {kcal: 0, proteina: 0, carbo: 0, grasa: 0, fibra: 0, agua: 0, ...total}, tipo: 'descanso', obj});
const OBJ = {kcal: 2400, proteina: 160, carbo: 250, grasa: 75, fibra: 30, agua: 2500};

test('macros por cantidad: el ejemplo de arroz, pollo y aguacate da 572 kcal y ~61 g de proteína', () => {
  const comidaEjemplo = comida(RUTA_HOY, [
    alimento('Arroz', 150, {kcal: 130, proteina: 2.7, carbo: 28, grasa: 0.3, fibra: 0.4}),
    alimento('Pollo', 180, {kcal: 165, proteina: 31, carbo: 0, grasa: 3.6, fibra: 0}),
    alimento('Aguacate', 50, {kcal: 160, proteina: 2, carbo: 8, grasa: 15, fibra: 6.7})]);
  const t = N.totalesComida(comidaEjemplo);
  assert.ok(cerca(t.kcal, 572, 0.5));
  assert.ok(cerca(t.proteina, 61, 0.5));
  assert.ok(cerca(t.carbo, 46, 0.5));
  assert.ok(cerca(t.grasa, 14.5, 0.5));
  // el arroz solo: 150 g de 130 kcal por 100 g son 195 kcal
  assert.strictEqual(N.totalesComida(comida(RUTA_HOY, [alimento('Arroz', 150, {kcal: 130, proteina: 2.7, carbo: 28, grasa: 0.3, fibra: 0.4})])).kcal, 195);
});

test('un alimento sin valor (per100 nulo) suma cero y no rompe el total; la fibra desconocida cuenta como cero', () => {
  const t = N.totalesComida(comida(RUTA_HOY, [alimento('Sin datos', 200, null, {fuente: 'ia'}), alimento('Pan', 100, {kcal: 250, proteina: 9, carbo: 49, grasa: 3, fibra: null})]));
  assert.deepStrictEqual([t.kcal, t.fibra], [250, 0]);
  assert.ok(Number.isFinite(t.proteina));
});

test('sumar: un día sin comidas da ceros, no NaN ni vacío', () => {
  const vacio = N.resumenDia(RUTA_HOY, [], [], {objetivos: null, forzados: {}}, []);
  assert.deepStrictEqual([vacio.total.kcal, vacio.total.agua, vacio.comidas], [0, 0, 0]);
});

test('franjas por hora local y edad según la fecha de nacimiento', () => {
  assert.strictEqual(N.franjaPara('08:30'), 'desayuno');
  assert.strictEqual(N.franjaPara('11:30'), 'media_manana');
  assert.strictEqual(N.franjaPara('14:00'), 'comida');
  assert.strictEqual(N.franjaPara('18:59'), 'merienda');
  assert.strictEqual(N.franjaPara('21:15'), 'cena');
  assert.strictEqual(N.edadDesde('1990-06-15', RUTA_HOY), 36);
  assert.strictEqual(N.edadDesde('1990-12-31', '2026-12-30'), 35);
  assert.strictEqual(N.edadDesde('', RUTA_HOY), null);
  assert.strictEqual(N.lunesDe('2026-12-31'), '2026-12-28');
  assert.deepStrictEqual(plano(N.rangoDias('2026-01-02', 3)), ['2025-12-31', '2026-01-01', '2026-01-02']);
});

test('sugerir: sin datos del perfil no inventa nada y dice qué falta', () => {
  const r = N.sugerir({sexo: 'h', edad: 30, altura_cm: 180, objetivo: 'mantener'}, [], RUTA_HOY);
  assert.ok(r.error && /peso/.test(r.error));
});

test('sugerir: mantener con descanso sedentario (30 años, 180 cm, 80 kg) sale de Mifflin-St Jeor × 1,2', () => {
  const p = {sexo: 'h', edad: 30, altura_cm: 180, peso_kg: 80, objetivo: 'mantener', nivel: 'sedentario'};
  const r = N.sugerir(p, [], RUTA_HOY);
  // basal 1780 → descanso 2136 → 2140 kcal; proteína 1,6 g/kg; grasa 25 % de las kcal; resto en carbohidratos
  assert.strictEqual(r.objetivos.descanso.kcal, 2140);
  assert.strictEqual(r.objetivos.descanso.proteina, 128);
  assert.strictEqual(r.objetivos.descanso.grasa, 59);
  assert.strictEqual(r.objetivos.descanso.carbo, 274);
  assert.strictEqual(r.objetivos.descanso.agua, 2800);
  assert.strictEqual(r.objetivos.entreno.kcal, r.objetivos.descanso.kcal, 'sin entrenos recientes el día de entreno no suma');
  assert.ok(r.notas.length);
});

test('sugerir: un entreno reciente sube el día de entreno (kcal, carbohidratos y agua) pero no el de descanso', () => {
  const p = {sexo: 'h', edad: 30, altura_cm: 180, peso_kg: 80, objetivo: 'mantener', nivel: 'sedentario'};
  const acts = [{sport: 'run', min: 60, d: new Date('2026-12-28T00:00:00Z')}];
  const r = N.sugerir(p, acts, RUTA_HOY);
  // carrera de una hora a 80 kg con MET 9,8 → 784 kcal por sesión
  assert.ok(cerca(r.sesion, 784, 1));
  assert.ok(r.objetivos.entreno.kcal > r.objetivos.descanso.kcal + 700);
  assert.ok(r.objetivos.entreno.carbo > r.objetivos.descanso.carbo + 140);
  assert.strictEqual(r.objetivos.entreno.agua - r.objetivos.descanso.agua, 500);
  assert.deepStrictEqual(plano(r.notas), []);
});

test('sugerir: perder grasa baja un 20 % las calorías y sube la proteína; ganar masa las sube un 10 %', () => {
  const base = {sexo: 'h', edad: 30, altura_cm: 180, peso_kg: 80, nivel: 'sedentario'};
  const perder = N.sugerir({...base, objetivo: 'perder'}, [], RUTA_HOY).objetivos.descanso;
  const ganar = N.sugerir({...base, objetivo: 'ganar'}, [], RUTA_HOY).objetivos.descanso;
  assert.strictEqual(perder.kcal, 1710);
  assert.strictEqual(perder.proteina, 160);
  assert.strictEqual(ganar.kcal, 2350);
  assert.strictEqual(ganar.proteina, 144);
});

test('nivel automático según las horas de entreno de las últimas semanas', () => {
  assert.strictEqual(N.nivelAuto(1), 'sedentario');
  assert.strictEqual(N.nivelAuto(3), 'ligero');
  assert.strictEqual(N.nivelAuto(5), 'moderado');
  assert.strictEqual(N.nivelAuto(9), 'alto');
});

test('día de entreno o de descanso: un entreno ese día cambia el tipo; forzar a mano gana', () => {
  const acts = [{sport: 'bike', min: 90, d: new Date('2026-12-31T00:00:00Z')}];
  assert.strictEqual(N.tipoDia(RUTA_HOY, acts, {}), 'entreno');
  assert.strictEqual(N.tipoDia(RUTA_HOY, acts, {[RUTA_HOY]: 'descanso'}), 'descanso');
  assert.strictEqual(N.tipoDia('2026-12-30', acts, {}), 'descanso');
});

test('objetivos por tipo de día: si no diferencias, los dos son iguales', () => {
  const nutri = {objetivos: {entreno: {...OBJ, carbo: 320}, descanso: OBJ}, forzados: {}};
  assert.strictEqual(N.objetivosDia(nutri, RUTA_HOY, []).carbo, 250);
  assert.strictEqual(N.objetivosDia(nutri, RUTA_HOY, [{sport: 'run', min: 45, d: new Date('2026-12-31T00:00:00Z')}]).carbo, 320);
  assert.strictEqual(N.objetivosDia({objetivos: null, forzados: {}}, RUTA_HOY, []), null);
});

test('cumplimiento: 100 si todo coincide, baja al pasarse y «alcanzado» pide calorías ±10 % y proteína', () => {
  assert.strictEqual(N.puntuar(OBJ, OBJ), 100);
  assert.ok(N.puntuar({...OBJ, kcal: OBJ.kcal * 2}, OBJ) < N.puntuar(OBJ, OBJ));
  assert.strictEqual(N.alcanzado({...OBJ, kcal: 2200}, OBJ), true);
  assert.strictEqual(N.alcanzado({...OBJ, kcal: 3000}, OBJ), false);
  assert.strictEqual(N.alcanzado({...OBJ, proteina: 100}, OBJ), false);
  assert.strictEqual(N.puntuar(OBJ, {kcal: 0, proteina: 0, carbo: 0, grasa: 0, fibra: 0, agua: 0}), null);
  assert.deepStrictEqual(N.pendiente({proteina: 110}, {proteina: 160, kcal: 0}).proteina, 50);
});

test('medias: los días sin comidas no cuentan como cero', () => {
  const r1 = N.resumenDia(RUTA_HOY, [comida(RUTA_HOY, [alimento('Pollo', 200, {kcal: 165, proteina: 31, carbo: 0, grasa: 3.6, fibra: 0})])], [], {objetivos: null, forzados: {}}, []);
  const r2 = N.resumenDia('2026-12-30', [], [], {objetivos: null, forzados: {}}, []);
  const m = N.medias([r1, r2]);
  assert.strictEqual(m.dias, 1);
  assert.strictEqual(m.proteina, 62);
});

test('recomendaciones: poca proteína con cifra exacta; grasa tres días seguidos; fibra baja; mejora de proteína', () => {
  const hoy = dia(RUTA_HOY, {kcal: 1600, proteina: 110, carbo: 200, grasa: 50, fibra: 20}, OBJ);
  const frases = N.recomendaciones([hoy]);
  assert.ok(frases.some((f) => f.includes('Te faltan 50 g para alcanzar tu objetivo (160 g)')));
  const grasa = ['2026-12-29', '2026-12-30', RUTA_HOY].map((f) => dia(f, {kcal: 2400, proteina: 170, carbo: 200, grasa: 90, fibra: 35}, OBJ));
  assert.ok(N.recomendaciones(grasa).some((f) => f.includes('tres días seguidos')));
  const semana = Array.from({length: 7}, (_, i) => dia(N.sumarDias('2026-12-25', i), {kcal: 2000, proteina: 150, carbo: 200, grasa: 60, fibra: 10}, OBJ));
  const antes = Array.from({length: 7}, (_, i) => dia(N.sumarDias('2026-12-18', i), {kcal: 2000, proteina: 120, carbo: 200, grasa: 60, fibra: 25}, OBJ));
  const fr = N.recomendaciones([...antes, ...semana]);
  assert.ok(fr.some((f) => f.includes('fibra está siendo bajo')));
  assert.ok(fr.some((f) => /mejorado un 25 %/.test(f)));
});

test('recomendaciones: sin comidas hoy lo dice; sin nada que corregir no inventa avisos', () => {
  assert.deepStrictEqual(plano(N.recomendaciones([dia(RUTA_HOY, {}, OBJ, 0)])), ['Hoy aún no has apuntado comidas.']);
  const ok = dia(RUTA_HOY, {kcal: 2400, proteina: 165, carbo: 250, grasa: 75, fibra: 31}, OBJ);
  assert.deepStrictEqual(plano(N.recomendaciones([ok])), []);
});

test('sugerirComida: con lo que ya comes, propone alimentos ricos en proteína si faltan 15 g o más', () => {
  const historial = [alimento('Pollo', 100, {kcal: 165, proteina: 31, carbo: 0, grasa: 3.6, fibra: 0}), alimento('Arroz', 100, {kcal: 130, proteina: 2.7, carbo: 28, grasa: 0.3, fibra: 0.4}),
    alimento('Dulce', 100, {kcal: 450, proteina: 4, carbo: 60, grasa: 22, fibra: 1})];
  const r = N.sugerirComida({proteina: 40, carbo: 100, grasa: 20}, historial);
  assert.strictEqual(r.macro, 'proteina');
  assert.strictEqual(r.alimentos[0].nombre, 'Pollo');
  assert.strictEqual(N.sugerirComida({proteina: 5, carbo: 0, grasa: 0}, historial), null);
  assert.strictEqual(N.sugerirComida({proteina: 40, carbo: 0, grasa: 0}, []), null);
});

test('desdeAnalisis: los ingredientes entran como alimentos del mismo grupo; con datos de USDA se marcan como base de datos', () => {
  const mejor = {descripcion: 'Cheese, mozzarella', fdcId: 1, per100: {kcal: 280, proteina: 28, carbo: 3, grasa: 17, fibra: 0}};
  const items = N.desdeAnalisis([
    {nombre: 'Pizza', gramos: 300, confianza: 'media', ingredientes: [{nombre: 'Mozzarella', gramos: 60, candidatos: [mejor]}, {nombre: 'Masa', gramos: 150, candidatos: []}]},
    {nombre: 'Naranja', nombre_en: 'orange, raw', gramos: 130, confianza: 'alta', ingredientes: [], candidatos: []}]);
  assert.deepStrictEqual(plano(items.map((i) => [i.nombre, i.grupo, i.fuente])), [['Mozzarella', 'Pizza', 'usda'], ['Masa', 'Pizza', 'ia'], ['Naranja', null, 'ia']]);
  assert.strictEqual(items[0].per100.kcal, 280);
  assert.strictEqual(items[1].per100, null, 'sin datos: no se inventan valores');
  assert.strictEqual(items[0].ref.fdcId, 1);
});

test('validarComida: pide alimentos, nombres y gramos', () => {
  assert.match(N.validarComida({alimentos: []}), /al menos un alimento/);
  assert.match(N.validarComida({alimentos: [N.nuevoAlimento({nombre: ' ', gramos: 10})]}), /nombre/);
  assert.match(N.validarComida({alimentos: [N.nuevoAlimento({nombre: 'Pan', gramos: 0})]}), /gramos de Pan/);
  assert.strictEqual(N.validarComida({alimentos: [N.nuevoAlimento({nombre: 'Pan', gramos: 60})]}), null);
});

test('historial de alimentos: un alimento por nombre, con el último valor conocido', () => {
  const c = [comida(RUTA_HOY, [alimento('Pan', 50, {kcal: 200, proteina: 1, carbo: 1, grasa: 1, fibra: 1}), alimento('pan', 50, {kcal: 260, proteina: 8, carbo: 50, grasa: 3, fibra: 3})])];
  const h = N.historialAlimentos(c);
  assert.strictEqual(h.length, 1);
  assert.strictEqual(h[0].per100.kcal, 260);
});
