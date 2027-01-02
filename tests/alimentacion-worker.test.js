// Alimentación en el Worker: foto → Gemini → USDA, con las claves solo en el Worker y sin inventar valores.
const test = require('node:test');
const assert = require('node:assert');

const cargar = () => import('../worker/alimentacion.mjs');
const cargarAsistente = () => import('../worker/asistente.mjs');
const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const ORIGEN = 'https://adrianramos13.github.io';
const ENV = {GEMINI_API_KEY: 'clave-gemini', USDA_API_KEY: 'clave-usda', MODELO: 'gemini-x', ESPERA_MS: '50', ORIGENES: ORIGEN};

// respuesta de USDA con la forma real de FoodData Central (solo los campos que se usan)
const usda = (descripcion, kcal, extra = {}) => ({fdcId: 1, description: descripcion, dataType: 'SR Legacy', foodNutrients: [
  {nutrientId: 1008, nutrientName: 'Energy', unitName: 'KCAL', value: kcal},
  {nutrientId: 1003, value: extra.p ?? 2.7}, {nutrientId: 1005, value: extra.c ?? 28.2}, {nutrientId: 1004, value: extra.g ?? 0.3}, {nutrientId: 1079, value: extra.f ?? 0.4},
  {nutrientId: 1062, nutrientName: 'Energy (kJ)', value: 543}]});
const gemini = (alimentos) => new Response(JSON.stringify({choices: [{message: {content: JSON.stringify({alimentos})}}]}), {status: 200});

test('validarFoto: solo acepta imágenes JPEG, PNG o WebP de tamaño razonable', async () => {
  const {validarFoto} = await cargar();
  assert.strictEqual(validarFoto({imagen: FOTO}), null);
  assert.ok(validarFoto({imagen: 'https://ejemplo.com/foto.jpg'}));
  assert.ok(validarFoto({imagen: 'data:text/html;base64,PGgxPg=='}));
  assert.ok(validarFoto({imagen: 'data:image/jpeg;base64,' + 'A'.repeat(400000)}));
});

test('leerAlimentos: acepta JSON con o sin vallas, limpia y limita; rechaza lo que no es JSON', async () => {
  const {leerAlimentos} = await cargar();
  const ok = leerAlimentos('```json\n{"alimentos":[{"nombre":"Arroz","nombre_en":"cooked white rice","gramos":150,"confianza":"alta"}]}\n```');
  assert.deepStrictEqual(ok.map((a) => [a.nombre, a.nombre_en, a.gramos, a.confianza]), [['Arroz', 'cooked white rice', 150, 'alta']]);
  // gramos imposibles o ausentes: 100 g y confianza baja, para que el usuario lo revise
  const dudoso = leerAlimentos('{"alimentos":[{"nombre":"Pan","gramos":-5,"confianza":"muy alta"}]}');
  assert.deepStrictEqual([dudoso[0].gramos, dudoso[0].confianza], [100, 'baja']);
  // ingredientes sin gramos se descartan; sin nombre, el alimento entero se descarta
  const ing = leerAlimentos('{"alimentos":[{"nombre":"Pizza","gramos":300,"ingredientes":[{"nombre":"Mozzarella","gramos":60},{"nombre":"Tomate"}]},{"gramos":10}]}');
  assert.deepStrictEqual(ing.map((a) => a.ingredientes.map((i) => i.nombre)), [['Mozzarella']]);
  assert.strictEqual(leerAlimentos('Hay una pizza en la foto'), null);
  assert.strictEqual(leerAlimentos('{"otra":1}'), null);
  assert.strictEqual(leerAlimentos('{"alimentos":[' + Array.from({length: 30}, () => '{"nombre":"x","gramos":1}').join(',') + ']}').length, 15);
});

test('candidatosUSDA: valores por 100 g desde los nutrientes oficiales; sin energía no hay candidato', async () => {
  const {candidatosUSDA} = await cargar();
  const [c] = candidatosUSDA({foods: [usda('Rice, white, cooked', 130, {p: 2.7, c: 28.2, g: 0.3, f: 0.4}), {fdcId: 2, description: 'Sin energía', foodNutrients: [{nutrientId: 1003, value: 1}]}]});
  assert.deepStrictEqual(c.per100, {kcal: 130, proteina: 2.7, carbo: 28.2, grasa: 0.3, fibra: 0.4});
  assert.strictEqual(c.descripcion, 'Rice, white, cooked');
  assert.strictEqual(candidatosUSDA({}).length, 0);
  // un nutriente que falta queda como «sin dato», no como cero
  const [sinFibra] = candidatosUSDA({foods: [{description: 'x', foodNutrients: [{nutrientId: 1008, value: 50}]}]});
  assert.strictEqual(sinFibra.per100.fibra, null);
});

test('analizarFoto: manda la foto a Gemini con la clave del Worker y busca cada alimento o ingrediente en USDA', async () => {
  const {analizarFoto} = await cargar();
  const llamadas = [];
  const f = async (url, init) => {
    llamadas.push({url, init});
    if (url.includes('generativelanguage')) return gemini([
      {nombre: 'Arroz', nombre_en: 'cooked white rice', gramos: 150, confianza: 'alta'},
      {nombre: 'Ensalada', nombre_en: 'mixed salad', gramos: 120, confianza: 'media', ingredientes: [{nombre: 'Tomate', nombre_en: 'tomato, raw', gramos: 60}]}]);
    if (url.includes('api.nal.usda.gov')) return new Response(JSON.stringify({foods: [usda(decodeURIComponent(url.split('query=')[1].split('&')[0]), 130)]}), {status: 200});
    throw new Error('url inesperada ' + url);
  };
  const r = await analizarFoto({imagen: FOTO}, ENV, f);
  assert.strictEqual(r.status, 200);
  const gem = llamadas.find((c) => c.url.includes('generativelanguage'));
  assert.strictEqual(gem.init.headers.Authorization, 'Bearer clave-gemini');
  const cuerpo = JSON.parse(gem.init.body);
  assert.strictEqual(cuerpo.model, 'gemini-x');
  assert.strictEqual(cuerpo.messages[1].content[1].image_url.url, FOTO);
  assert.deepStrictEqual(cuerpo.response_format, {type: 'json_object'});
  // solo se busca la hoja: el arroz directamente y el tomate dentro de la ensalada (la ensalada no se busca)
  const busquedas = llamadas.filter((c) => c.url.includes('usda')).map((c) => decodeURIComponent(c.url.split('query=')[1].split('&')[0]));
  assert.deepStrictEqual(busquedas.sort(), ['cooked white rice', 'tomato, raw']);
  assert.ok(llamadas.filter((c) => c.url.includes('usda')).every((c) => c.url.includes('api_key=clave-usda')));
  const json = r.json;
  assert.strictEqual(json.alimentos[0].candidatos[0].per100.kcal, 130);
  assert.strictEqual(json.alimentos[1].candidatos.length, 0);
  assert.strictEqual(json.alimentos[1].ingredientes[0].candidatos[0].per100.kcal, 130);
});

test('si USDA no responde, la foto se analiza igual y ese alimento queda sin datos para revisar a mano', async () => {
  const {analizarFoto} = await cargar();
  const f = async (url) => (url.includes('usda') ? new Response('{}', {status: 503}) : gemini([{nombre: 'Huevo', nombre_en: 'egg, boiled', gramos: 50}]));
  const r = await analizarFoto({imagen: FOTO}, ENV, f);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json.alimentos[0].candidatos, []);
  assert.match(r.json.aviso, /revísalos a mano/);
});

test('sin fallos de USDA no hay aviso; con cuota agotada, buscar explica qué hacer', async () => {
  const {analizarFoto, buscarAlimento} = await cargar();
  const todoBien = await analizarFoto({imagen: FOTO}, ENV, async (url) => (url.includes('usda') ? new Response(JSON.stringify({foods: [usda('Huevo', 143)]}), {status: 200}) : gemini([{nombre: 'Huevo', nombre_en: 'egg', gramos: 50}])));
  assert.strictEqual(todoBien.json.aviso, null);
  const cuota = await buscarAlimento({consulta: 'huevo'}, {USDA_API_KEY: ''}, async () => new Response('{}', {status: 429}));
  assert.strictEqual(cuota.status, 429);
  assert.match(cuota.json.error.message, /USDA_API_KEY/);
});

test('analizarFoto: si Gemini no responde o devuelve algo ilegible, avisa y no inventa alimentos', async () => {
  const {analizarFoto} = await cargar();
  const saturado = await analizarFoto({imagen: FOTO}, ENV, async () => new Response('{}', {status: 503}));
  assert.strictEqual(saturado.status, 503);
  const basura = await analizarFoto({imagen: FOTO}, ENV, async () => new Response('{"choices":[{"message":{"content":"una pizza"}}]}', {status: 200}));
  assert.strictEqual(basura.status, 502);
  const caido = await analizarFoto({imagen: FOTO}, ENV, async () => { throw new Error('red'); });
  assert.strictEqual(caido.status, 503);
});

test('buscarAlimento: devuelve candidatos o un error claro; exige al menos dos letras', async () => {
  const {buscarAlimento} = await cargar();
  const f = async () => new Response(JSON.stringify({foods: [usda('Avocado, raw', 160)]}), {status: 200});
  const r = await buscarAlimento({consulta: 'aguacate'}, ENV, f);
  assert.strictEqual(r.json.candidatos[0].descripcion, 'Avocado, raw');
  assert.strictEqual((await buscarAlimento({consulta: 'a'}, ENV, f)).status, 400);
  const caida = await buscarAlimento({consulta: 'aguacate'}, ENV, async () => new Response('', {status: 500}));
  assert.strictEqual(caida.status, 502);
});

test('el Worker enruta analizar y buscar sin pasar por el asistente, y sigue rechazando otros usos', async (t) => {
  const worker = (await cargarAsistente()).default;
  const llamadas = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    llamadas.push(url);
    if (url.includes('usda')) return new Response(JSON.stringify({foods: [usda('Lentils, cooked', 116)]}), {status: 200});
    return new Response(JSON.stringify({choices: [{message: {content: '{"alimentos":[]}'}}]}), {status: 200});
  });
  const pedir = (body, origen = ORIGEN) => new Request('https://x.workers.dev/', {method: 'POST', headers: {Origin: origen, 'content-type': 'application/json'}, body: JSON.stringify(body)});
  const buscar = await worker.fetch(pedir({tipo: 'buscar', consulta: 'lentejas'}), ENV);
  assert.strictEqual(buscar.status, 200);
  assert.strictEqual(buscar.headers.get('Access-Control-Allow-Origin'), ORIGEN);
  assert.strictEqual((await buscar.json()).candidatos[0].per100.kcal, 116);
  const analizar = await worker.fetch(pedir({tipo: 'analizar', imagen: FOTO}), ENV);
  assert.strictEqual(analizar.status, 200);
  assert.deepStrictEqual(await analizar.json(), {alimentos: [], aviso: null});
  // otro origen: nada de Gemini ni de USDA
  const ajeno = await worker.fetch(pedir({tipo: 'buscar', consulta: 'lentejas'}, 'https://otra-web.example'), ENV);
  assert.strictEqual(ajeno.status, 403);
  assert.ok(llamadas.every((u) => u.includes('usda') || u.includes('generativelanguage')));
  // una búsqueda en USDA (buscar) y una llamada a Gemini (analizar, sin alimentos que buscar después)
  assert.strictEqual(llamadas.length, 2);
  // el asistente sigue sin aceptar peticiones genéricas
  const generico = await worker.fetch(pedir({messages: [{role: 'user', content: 'hola'}]}), ENV);
  assert.strictEqual(generico.status, 400);
});
