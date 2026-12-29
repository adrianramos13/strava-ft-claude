/* Sincronización con intervals.icu, que recibe del reloj Suunto los entrenos, el sueño y la recuperación.
   La app llama directamente a su API con la clave personal de cada uno, que se guarda solo en este dispositivo. */
(() => {
  const APP = window.APP;
  const API = 'https://intervals.icu/api/v1';
  const CADA_MS = 15 * 60000;   // intervals.icu no avisa a las claves personales: se pregunta al abrir, al volver y cada 15 min
  const REVISION_MS = 60000;
  const DESDE = '2000-01-01';   // historial completo
  const DIAS_SALUD = 400;
  const LOTE_RUTAS = 20;
  const $ = (s) => document.querySelector(s);
  let clave = null, ocupado = false, proximo = 0;

  const est = (fuente) => (APP.ST.ajustes.sync || {})[fuente] || {};
  async function anotar(fuente, datos) {
    APP.ST.ajustes = {...APP.ST.ajustes, sync: {...APP.ST.ajustes.sync, [fuente]: {...est(fuente), ...datos}}};
    await APP.guardar('ajustes');
    pintar();
  }

  class ErrorSync extends Error { constructor(status, message) { super(message); this.status = status; } }
  async function pedir(ruta, k = clave) {
    let r;
    try { r = await fetch(API + ruta, {headers: {Authorization: `Basic ${btoa(`API_KEY:${k}`)}`}}); } catch (e) { throw new ErrorSync(0, 'No hay conexión con intervals.icu.'); }
    if (r.status === 401 || r.status === 403) throw new ErrorSync(r.status, 'intervals.icu no acepta la clave. Créala de nuevo y vuelve a conectar.');
    if (!r.ok) throw new ErrorSync(r.status, r.status === 429 ? 'Demasiadas peticiones a intervals.icu. Se reintentará solo.' : `intervals.icu ha respondido con un error (${r.status}).`);
    return r.json();
  }

  // ------------------------------------------------------------ entrenos
  // Siempre se pide la lista completa: trae el historial, las ediciones y los borrados sin casos especiales.
  async function traerEntrenos(via) {
    const lista = await pedir(`/athlete/0/activities?oldest=${DESDE}&fields=${window.FUENTES.CAMPOS_ENTRENO}`);
    APP.ST.acts = window.FUENTES.aplicarApi(APP.ST.acts, window.FUENTES.entrenosDeIntervals(lista));
    await APP.guardar('acts');
    await anotar('entrenos', {ultima: Date.now(), via, error: null, ocultos: lista.filter((a) => a.source === 'STRAVA' || !a.type).length});
    APP.recalcular();
  }
  // El recorrido se pide aparte, uno por entreno: por lotes y primero los nuevos. Los de 60 puntos son de la primera versión: se renuevan.
  async function traerRutas() {
    const lote = APP.ST.acts.filter((a) => a.api && a.metros > 0 && (a.ruta === undefined || (a.ruta && a.ruta.length === 60))).sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, LOTE_RUTAS);
    if (!lote.length) return;
    try {
      for (const a of lote) {
        let mapa = null;
        try { mapa = await pedir(`/activity/${a.id}/map`); } catch (e) { if (e.status !== 404) throw e; }  // 404: sin recorrido
        const ruta = window.FUENTES.resumirRuta(mapa && mapa.latlngs);
        APP.ST.acts = APP.ST.acts.map((x) => (x.id === a.id ? {...x, ruta} : x));
      }
    } finally { await APP.guardar('acts'); APP.recalcular(); }
  }

  // ------------------------------------------------------------ detalle de un entreno: se pide al abrirlo y se guarda
  const VERSION_DETALLE = 1;
  /** {serie, extra, ruta} o null si no está en intervals.icu. Lanza ErrorSync si no se puede descargar. */
  async function detalle(a) {
    if (!a.id_api) return null;
    const k = `detalle:${a.id_api}`, guardado = await APP.DB.get(k);
    if (guardado && guardado.version === VERSION_DETALLE) return guardado;
    if (!clave) return null;
    const F = window.FUENTES;
    const [datos, series, mapa] = await Promise.all([pedir(`/activity/${a.id_api}`),
      pedir(`/activity/${a.id_api}/streams.json?types=time,heartrate,distance,altitude,velocity_smooth,cadence,latlng`),
      a.km ? pedir(`/activity/${a.id_api}/map`).catch((e) => { if (e.status !== 404) throw e; return null; }) : null]);  // 404: sin recorrido
    const d = {version: VERSION_DETALLE, extra: F.extrasDeIntervals(datos), serie: window.KPI.leerSerie(series), ruta: F.resumirRuta(mapa && mapa.latlngs, 1500)};
    await APP.DB.set(k, d);
    return d;
  }

  // ------------------------------------------------------------ sueño y recuperación
  async function traerSalud(via) {
    const desde = window.AN.iso(window.AN.addDays(window.AN.hoyUTC(), -DIAS_SALUD));
    APP.ST.salud = window.FUENTES.saludDeIntervals(await pedir(`/athlete/0/wellness?oldest=${desde}`));
    await APP.guardar('salud');
    await anotar('salud', {ultima: Date.now(), via, error: null});
    APP.recalcular();
  }

  // ------------------------------------------------------------ ciclo: cada fuente falla o acierta por separado
  async function sincronizar(via) {
    if (!clave || ocupado) return;
    ocupado = true; proximo = Date.now() + CADA_MS; pintar();
    try {
      for (const [fuente, tarea] of [['entrenos', traerEntrenos], ['salud', traerSalud], ['entrenos', traerRutas]]) {
        try { await tarea(via); } catch (e) { await anotar(fuente, {error: e.message}); }
      }
    } finally { ocupado = false; pintar(); }
  }
  const siToca = (via) => { if (!document.hidden && Date.now() > proximo) sincronizar(via); };

  async function desconectar() {
    clave = null;
    await APP.DB.set('clave_intervals', null);
    pintar();
  }

  // ------------------------------------------------------------ tarjeta de conexión
  const cuando = (t) => (t ? new Date(t).toLocaleString('es-ES', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : 'todavía ninguna');
  const dia = (s) => window.AN.fechaTxt(window.AN.parse(s));
  const linea = (e, ultimo) => `Última sincronización: ${cuando(e.ultima)}${e.via ? ` (${e.via})` : ''}. ${ultimo}${e.error ? ` Error: ${e.error}` : ''}`;
  function pintar() {
    const e = est('entrenos'), s = est('salud'), hayError = !!(e.error || s.error);
    const chip = $('#c-chip');
    chip.textContent = !clave ? 'sin conectar' : ocupado ? 'sincronizando' : hayError ? 'con errores' : 'conectado';
    chip.className = `chip is-${!clave ? 'muted' : hayError ? 'bad' : 'ok'}`;
    $('#c-form').hidden = !!clave; $('#c-estado').hidden = !clave;
    $('#c-sync').disabled = ocupado;
    if (!clave) return;
    const api = APP.ST.acts.filter((a) => a.api), ult = api.reduce((m, a) => (!m || a.fecha > m.fecha ? a : m), null);
    $('#c-entrenos').textContent = linea(e, ult ? `${api.length} entrenos; el último, ${ult.nombre || 'sin nombre'} (${dia(ult.fecha)}).` : 'Aún no ha llegado ningún entreno.');
    const filas = APP.ST.salud || [], f = filas[filas.length - 1];
    $('#c-salud').textContent = linea(s, f ? `Último dato: ${dia(f.dia)}.` : 'Aún no ha llegado ningún dato.');
    $('#c-ocultos').hidden = !e.ocultos;
    $('#c-ocultos').textContent = `${e.ocultos} entrenos que intervals.icu recibió de Strava no se pueden leer desde aquí. Si te faltan, sube tu export de Strava más abajo.`;
  }
  $('#c-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const k = $('#c-clave').value.trim();
    if (!/^[\x21-\x7e]+$/.test(k)) { APP.toast('Pega la clave de intervals.icu.'); return; }
    try { await pedir(`/athlete/0/wellness?oldest=${window.AN.iso(window.AN.hoyUTC())}`, k); } catch (e) { APP.toast(e.message); return; }
    clave = k; $('#c-clave').value = '';
    await APP.DB.set('clave_intervals', k);
    APP.toast('Conectado. Importando tu historial…');
    await sincronizar('primera importación');
  });
  $('#c-sync').addEventListener('click', () => sincronizar('manual'));
  $('#c-desconectar').addEventListener('click', async () => {
    if (!(await APP.confirmar('Desconectar', 'Se borra la clave de este dispositivo y deja de sincronizar. Los datos ya importados se conservan.', 'Desconectar'))) return;
    await desconectar(); APP.pintar(); APP.toast('Desconectado');
  });

  window.SYNC = {conectado: () => !!clave, desconectar, detalle};
  (async () => {
    await APP.listo;
    clave = (await APP.DB.get('clave_intervals')) || null;
    pintar(); APP.pintar();
    siToca('al abrir');
    setInterval(() => siToca('periódica'), REVISION_MS);
    document.addEventListener('visibilitychange', () => siToca('al volver'));
  })();
})();
