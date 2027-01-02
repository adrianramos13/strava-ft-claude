// Alimentación: Gemini (nivel gratuito) identifica los alimentos de una foto y estima los gramos; la base de datos
// USDA FoodData Central (tablas oficiales, por 100 g) da los valores nutricionales. Las claves son secretos del Worker.
// Una foto = una llamada a Gemini. Cada alimento se busca una sola vez en USDA y la app guarda lo ya buscado.
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const USDA = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const MODELO_POR_DEFECTO = 'gemini-3.8-flash';
const ESPERA_MS = 40000;       // por modelo; Cloudflare corta a los 100 s
const ESPERA_USDA_MS = 8000;
const REINTENTAR = new Set([404, 429, 500, 503, 504]);
const TIPOS_USDA = ['Foundation', 'SR Legacy'];  // alimentos genéricos y tablas oficiales, no productos de marca
const NUTRIENTES = {1008: 'kcal', 1003: 'proteina', 1005: 'carbo', 1004: 'grasa', 1079: 'fibra'};
const MAX_IMAGEN = 350000;     // caracteres de la foto en base64 (una foto de 800 px ocupa unos 150 000)
const MAX_ALIMENTOS = 15, MAX_INGREDIENTES = 8, MAX_GRAMOS = 2000, MAX_CANDIDATOS = 5;

export const PROMPT = `Eres el analizador de comidas de la app Entreno. Te envío una foto de una comida real.
Identifica cada alimento o plato visible y estima en gramos la porción que se ve.
Si un plato es compuesto y distingues sus ingredientes principales, enuméralos en "ingredientes" con sus gramos; si no, omite ese campo.
Para cada alimento o ingrediente da "nombre" en español y "nombre_en": un nombre genérico en inglés, como lo nombraría una tabla de composición de alimentos del USDA (por ejemplo "cooked white rice", "chicken breast, roasted", "avocado, raw"). Sin marcas.
"confianza" es "alta", "media" o "baja" según lo seguro que estés de la identificación y de los gramos.
No inventes alimentos que no se vean. Si no hay comida, devuelve una lista vacía.
Responde solo con JSON, sin texto alrededor, con esta forma:
{"alimentos":[{"nombre":"","nombre_en":"","gramos":0,"confianza":"media","ingredientes":[{"nombre":"","nombre_en":"","gramos":0}]}]}`;

const error = (status, message) => ({status, json: {error: {message}}});
const texto = (x, max = 80) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const gramos = (x) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_GRAMOS) : null; };
const redondear = (n) => Math.round(n * 10) / 10;

export function validarFoto(body) {
  if (typeof body.imagen !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(body.imagen)) return 'La foto no es una imagen válida.';
  if (body.imagen.length > MAX_IMAGEN) return 'La foto es demasiado grande. Hazla más pequeña.';
  return null;
}

// texto de Gemini → alimentos limpios; null si no es el JSON esperado
export function leerAlimentos(contenido) {
  let json;
  try { json = JSON.parse(String(contenido).replace(/^\s*```(?:json)?|```\s*$/g, '')); } catch (e) { return null; }
  if (!json || !Array.isArray(json.alimentos)) return null;
  return json.alimentos.slice(0, MAX_ALIMENTOS).map(limpiarAlimento).filter(Boolean);
}

function limpiarAlimento(a) {
  const nombre = texto(a && a.nombre);
  if (!nombre) return null;
  const ingredientes = Array.isArray(a.ingredientes) ? a.ingredientes.slice(0, MAX_INGREDIENTES)
    .map((i) => ({nombre: texto(i && i.nombre), nombre_en: texto(i && i.nombre_en) || texto(i && i.nombre), gramos: gramos(i && i.gramos)}))
    .filter((i) => i.nombre && i.gramos) : [];
  const confianza = ['alta', 'media', 'baja'].includes(a.confianza) ? a.confianza : 'baja';
  return {nombre, nombre_en: texto(a.nombre_en) || nombre, gramos: gramos(a.gramos) || 100, confianza: gramos(a.gramos) ? confianza : 'baja', ingredientes};
}

// respuesta de USDA → candidatos con valores por 100 g; sin energía no sirven
export function candidatosUSDA(json) {
  return ((json && json.foods) || []).map((f) => {
    const por = {};
    for (const n of f.foodNutrients || []) { const k = NUTRIENTES[n.nutrientId]; if (k && Number.isFinite(n.value)) por[k] = redondear(n.value); }
    if (por.kcal == null) return null;
    return {descripcion: f.description, fdcId: f.fdcId, tipo: f.dataType, per100: {kcal: por.kcal, proteina: por.proteina ?? null, carbo: por.carbo ?? null, grasa: por.grasa ?? null, fibra: por.fibra ?? null}};
  }).filter(Boolean).slice(0, MAX_CANDIDATOS);
}

export async function buscarUSDA(consulta, clave, f = fetch) {
  const url = `${USDA}?api_key=${encodeURIComponent(clave)}&query=${encodeURIComponent(consulta)}&pageSize=10&dataType=${encodeURIComponent(TIPOS_USDA.join(','))}`;
  const r = await f(url, {signal: AbortSignal.timeout(ESPERA_USDA_MS)});
  if (!r.ok) throw new Error(`USDA ${r.status}`);
  return candidatosUSDA(await r.json());
}

async function llamarGemini(env, cuerpo, f = fetch) {
  const modelos = String(env.MODELO || MODELO_POR_DEFECTO).split(',').map((s) => s.trim()).filter(Boolean);
  const espera = Number(env.ESPERA_MS) || ESPERA_MS;
  let r = null;
  for (const modelo of modelos) {
    try {
      r = await f(GEMINI, {method: 'POST', body: JSON.stringify({...cuerpo, model: modelo}), signal: AbortSignal.timeout(espera),
        headers: {'content-type': 'application/json', Authorization: `Bearer ${env.GEMINI_API_KEY}`}});
    } catch (e) { r = null; continue; }
    if (!REINTENTAR.has(r.status)) break;
  }
  return r;
}

// hojas: lo que se busca en USDA (los ingredientes si los hay; si no, el alimento)
const consultasDe = (alimentos) => [...new Set(alimentos.flatMap((a) => (a.ingredientes.length ? a.ingredientes : [a])).map((x) => x.nombre_en))];

export async function analizarFoto(body, env, f = fetch) {
  const r = await llamarGemini(env, {
    messages: [{role: 'system', content: PROMPT}, {role: 'user', content: [{type: 'text', text: 'Identifica los alimentos de esta comida.'}, {type: 'image_url', image_url: {url: body.imagen}}]}],
    response_format: {type: 'json_object'}, temperature: 0.2, max_tokens: 1500}, f);
  if (!r || REINTENTAR.has(r.status)) return error(503, 'La IA no responde ahora mismo. Prueba en un momento o registra la comida a mano.');
  if (!r.ok) return error(502, 'La IA no ha podido analizar la foto. Prueba de nuevo o registra la comida a mano.');
  const data = await r.json().catch(() => null);
  const alimentos = leerAlimentos(data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
  if (!alimentos) return error(502, 'No he podido leer la respuesta de la IA. Prueba de nuevo o registra la comida a mano.');
  const clave = env.USDA_API_KEY || 'DEMO_KEY';
  const consultas = consultasDe(alimentos);
  const resultados = await Promise.all(consultas.map((q) => buscarUSDA(q, clave, f).then((c) => ({c, ok: true}), () => ({c: [], ok: false}))));
  const porConsulta = new Map(consultas.map((q, i) => [q, resultados[i].c]));
  const fallidas = resultados.filter((r) => !r.ok).length;
  const con = (x) => ({...x, candidatos: porConsulta.get(x.nombre_en) || []});
  const aviso = fallidas ? 'Algunos alimentos no tienen datos en la base de datos: revísalos a mano.' : null;
  return {status: 200, json: {alimentos: alimentos.map((a) => ({...con(a), ingredientes: a.ingredientes.map(con)})), aviso}};
}

export async function buscarAlimento(body, env, f = fetch) {
  const consulta = texto(body.consulta);
  if (consulta.length < 2) return error(400, 'Escribe el nombre del alimento.');
  try {
    return {status: 200, json: {candidatos: await buscarUSDA(consulta, env.USDA_API_KEY || 'DEMO_KEY', f)}};
  } catch (e) {
    // USDA responde 429 cuando se agota la clave: se explica qué hacer en lugar de un fallo genérico
    if (/429/.test(e.message)) return error(429, 'La base de datos de alimentos ha llegado a su límite de consultas. Pon tu clave gratuita de USDA en el Worker (USDA_API_KEY) o prueba en una hora.');
    return error(502, 'La base de datos de alimentos no responde ahora. Prueba más tarde o escribe los valores a mano.');
  }
}

// punto de entrada desde asistente.mjs: el cuerpo ya viene con origen y límites comprobados
export function atender(body, env, f = fetch) {
  if (body.tipo === 'buscar') return buscarAlimento(body, env, f);
  const fallo = validarFoto(body);
  return fallo ? error(400, fallo) : analizarFoto(body, env, f);
}
