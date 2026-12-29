/* Fuentes de datos: qué manda en cada dato, duplicados entre plataformas y lectura conjunta de entreno y recuperación.
   Se guardan todas las versiones de cada entreno; la vista única se calcula aquí, así que nunca se pierde nada. */
(() => {
  const {deporte, iso, parse, addDays} = window.AN;
  const MAX_DESFASE_S = 600;
  const DIAS_BASE = 28, MIN_BASE = 7;
  const SUENO_MIN = 420;  // 7 h, el mínimo recomendado en adultos
  const SUENO_IDEAL = 480;

  // ------------------------------------------------------------ duplicados
  const parecido = (x, y, tol) => Math.abs(x - y) <= tol * Math.max(x, y);
  const duraciones = (a) => [a.seg_mov, a.seg_total].filter(Boolean);
  function esDuplicada(a, b) {
    if (a.id === b.id) return true;
    if (a.metros > 0 && b.metros > 0 && !parecido(a.metros, b.metros, 0.15)) return false;
    const da = duraciones(a), db = duraciones(b);
    if (!da.some((x) => db.some((y) => parecido(x, y, 0.35)))) return false;
    // el desfase se limita a media sesión para no unir dos entrenos cortos seguidos
    if (Math.abs(new Date(a.fecha) - new Date(b.fecha)) / 1000 < Math.min(MAX_DESFASE_S, Math.min(...da, ...db) / 2)) return true;
    // la hora de los entrenos a mano no es fiable: basta el día y el deporte
    return (a.origen === 'manual' || b.origen === 'manual') && a.fecha.slice(0, 10) === b.fecha.slice(0, 10) && deporte(a) === deporte(b);
  }

  const PRIORIDAD = {strava: 0, suunto: 2, intervals: 2, archivo: 3, manual: 4};
  const prioridad = (a) => PRIORIDAD[a.origen] + (a.origen === 'strava' && !a.fc ? 1 : 0);
  const RELLENO = ['fc', 'fc_max', 'esfuerzo', 'rpe', 'metros', 'desnivel', 'calorias', 'potencia', 'cadencia', 'ruta', 'competicion', 'zonas_seg', 'zonas_ppm', 'id_api'];
  const unir = (base, otra) => ({...base,
    ...Object.fromEntries(RELLENO.filter((k) => !base[k] && otra[k]).map((k) => [k, otra[k]])),
    descripcion: [...new Set([base.descripcion, otra.descripcion])].filter(Boolean).join('\n\n') || null,
    fuentes: [...base.fuentes, otra.origen]});

  // Un entreno registrado en varias plataformas cuenta una sola vez: manda Strava y las demás solo rellenan huecos.
  function unificar(acts) {
    const dias = new Map();
    acts.slice().sort((a, b) => prioridad(a) - prioridad(b)).forEach((a) => {
      const dia = a.fecha.slice(0, 10), lista = dias.get(dia) || [];
      // dos entrenos a mano nunca son el mismo
      const i = lista.findIndex((b) => esDuplicada(b, a) && !(a.origen === 'manual' && b.fuentes.includes('manual')));
      dias.set(dia, i < 0 ? [...lista, {...a, ...(a.api && {id_api: a.id}), fuentes: [a.origen]}] : lista.map((b, k) => (k === i ? unir(b, a.api ? {...a, id_api: a.id} : a) : b)));
    });
    return [...dias.values()].flat();
  }

  // ------------------------------------------------------------ intervals.icu
  const CAMPOS_ENTRENO = ['id', 'start_date_local', 'type', 'name', 'description', 'source', 'moving_time', 'elapsed_time', 'distance', 'average_heartrate', 'max_heartrate',
    'total_elevation_gain', 'icu_average_watts', 'average_cadence', 'calories', 'race', 'icu_rpe',
    'icu_hr_zones', 'icu_hr_zone_times', 'strength'].join();
  // De los entrenos que vienen de Strava, intervals.icu solo devuelve un hueco sin datos: se descartan.
  // series de fuerza (Hevy conectado a intervals.icu) como el texto que ya entiende AN.seriesHevy
  const textoSeries = (f) => ((f && f.exercises) || []).filter((e) => (e.sets || []).length)
    .map((e) => [e.name || 'Ejercicio', ...e.sets.map((s, i) => `Serie ${i + 1}: ${s.kg || 0} kg x ${s.reps || 1}`)].join('\n')).join('\n\n');
  function entrenosDeIntervals(lista) {
    return lista.filter((a) => a.source !== 'STRAVA' && a.type && a.start_date_local && (a.moving_time || a.elapsed_time)).map((a) => ({
      id: String(a.id), api: true, origen: a.source === 'SUUNTO' ? 'suunto' : 'intervals', fecha: a.start_date_local.slice(0, 19), nombre: a.name || '', tipo: a.type,
      descripcion: [a.description, !window.AN.seriesHevy(a.description).length && textoSeries(a.strength)].filter(Boolean).join('\n\n') || null, seg_total: a.elapsed_time || a.moving_time, seg_mov: a.moving_time || a.elapsed_time, metros: a.distance || 0,
      fc: a.average_heartrate || null, fc_max: a.max_heartrate || null, esfuerzo: null, rpe: a.icu_rpe || null, desnivel: a.total_elevation_gain || 0,
      potencia: a.icu_average_watts || null, cadencia: a.average_cadence || null, calorias: a.calories || null, competicion: !!a.race,
      zonas_ppm: a.icu_hr_zones || null, zonas_seg: a.icu_hr_zone_times || null}));
  }
  // La lista completa es la verdad: lo que llegó por aquí y ya no está, se borró allí. El export y lo añadido a mano se conserva.
  function aplicarApi(actuales, lista) {
    const rutas = new Map(actuales.filter((a) => a.ruta !== undefined).map((a) => [a.id, a.ruta]));
    return lista.map((a) => (rutas.has(a.id) ? {...a, ruta: rutas.get(a.id)} : a)).concat(actuales.filter((a) => !a.api));
  }
  function saludDeIntervals(dias) {
    return dias.flatMap((d) => [['sueno_min', d.sleepSecs / 60], ['sueno_puntos', d.sleepScore], ['hrv_ms', d.hrv], ['fc_reposo', d.tempRestingHR ? null : d.restingHR], ['pasos', d.steps],
      ['vo2max', d.vo2max], ['spo2', d.spO2], ['respiracion', d.respiration], ['fc_dormido', d.avgSleepingHR], ['peso_kg', d.tempWeight ? null : d.weight], ['grasa_pct', d.bodyFat]]
      .filter(([, v]) => v > 0).map(([metrica, valor]) => ({dia: d.id, metrica, valor, fuente: 'intervals.icu'}))).sort((a, b) => (a.dia < b.dia ? -1 : 1));
  }
  // recorrido [lat, lon] reducido a lo que se aprecia en pantalla; null = sin recorrido
  const PUNTOS_RUTA = 200;
  function resumirRuta(latlngs, max = PUNTOS_RUTA) {
    const p = (latlngs || []).filter((q) => q && q[0] != null && q[1] != null);
    if (p.length < 2) return null;
    const paso = Math.max(1, (p.length - 1) / (max - 1));
    return Array.from({length: Math.min(p.length, max)}, (_, i) => p[Math.round(i * paso)]);
  }

  // ------------------------------------------------------------ fisiología: filas {dia, metrica, valor, fuente}
  const media = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  function metrica(salud, nombre, hoy) {
    const filas = salud.filter((f) => f.metrica === nombre && f.dia <= iso(hoy)).sort((a, b) => (a.dia < b.dia ? 1 : -1));
    const ultimo = filas[0];
    if (!ultimo || ultimo.dia < iso(addDays(hoy, -1))) return null;  // solo cuenta lo de hoy o ayer
    const previos = filas.slice(1).filter((f) => f.dia >= iso(addDays(parse(ultimo.dia), -DIAS_BASE))).map((f) => f.valor);
    return {...ultimo, base: previos.length >= MIN_BASE ? media(previos) : null};
  }
  function fcReposo(salud, hoy) {
    const v = salud.filter((f) => f.metrica === 'fc_reposo' && f.dia > iso(addDays(hoy, -DIAS_BASE)) && f.dia <= iso(hoy)).map((f) => f.valor);
    return v.length ? Math.round(media(v)) : null;
  }

  // Lectura conjunta: cuenta señales de alerta comparando con tu propia media. Orientativa, no es un dato médico.
  function lectura(estado, salud, hoy) {
    const m = Object.fromEntries(['sueno_min', 'sueno_puntos', 'hrv_ms', 'fc_reposo', 'pasos'].map((k) => [k, metrica(salud, k, hoy)]));
    if (!m.sueno_min && !m.hrv_ms && !m.fc_reposo) return {m, avisos: [], texto: null, nivel: 'muted', puntos: null};
    const avisos = [
      m.sueno_min && m.sueno_min.valor < SUENO_MIN && 'has dormido menos de 7 h',
      m.hrv_ms && m.hrv_ms.base && m.hrv_ms.valor < m.hrv_ms.base * 0.85 && 'tu HRV está por debajo de tu media',
      m.fc_reposo && m.fc_reposo.base && m.fc_reposo.valor > m.fc_reposo.base + 5 && 'tu pulso en reposo está más alto de lo normal',
      estado && estado.frescura < -30 && 'llevas mucha carga acumulada',
    ].filter(Boolean);
    const [texto, nivel] = !avisos.length ? ['Listo para entrenar', 'ok'] : avisos.length === 1 ? ['Entrena con cabeza', 'warn'] : ['Prioriza recuperar', 'bad'];
    // Preparación 0–100: 75 es tu día normal. Media ponderada de lo que haya; los avisos ponen techo para que número y texto no se contradigan.
    const tope = (v) => Math.max(0, Math.min(100, v));
    const partes = [
      m.sueno_min && [tope(m.sueno_min.valor / SUENO_IDEAL * 100), 0.3],
      m.hrv_ms && m.hrv_ms.base && [tope(75 + (m.hrv_ms.valor / m.hrv_ms.base - 1) * 120), 0.3],
      m.fc_reposo && m.fc_reposo.base && [tope(75 - (m.fc_reposo.valor - m.fc_reposo.base) * 5), 0.2],
      estado && [tope(75 + estado.frescura * 1.5), 0.2],
    ].filter(Boolean);
    const peso = partes.reduce((s, [, p]) => s + p, 0);
    const puntos = peso ? Math.round(Math.min([100, 79, 59][Math.min(2, avisos.length)], partes.reduce((s, [v, p]) => s + v * p, 0) / peso)) : null;
    return {m, avisos, texto, nivel, puntos};
  }

  // del detalle de un entreno, solo lo que se enseña; lo que no venga queda fuera
  const EXTRA = {temp: 'average_temp', temp_aire: 'average_weather_temp', sensacion: 'average_feels_like', lluvia: 'max_rain', alt_min: 'min_altitude', alt_max: 'max_altitude', baja: 'total_elevation_loss', gap: 'gap',
    vel_max: 'max_speed', zancada: 'average_stride', contacto: 'average_stance_time', oscilacion: 'average_vertical_oscillation', hidratos: 'carbs_used', reloj: 'device_name'};
  const extrasDeIntervals = (a) => Object.fromEntries([...Object.entries(EXTRA).map(([k, campo]) => [k, a[campo]]), ['hrr', a.icu_hrr && a.icu_hrr.hrr]].filter(([, v]) => v != null && v !== ''));

  window.FUENTES = {extrasDeIntervals, CAMPOS_ENTRENO, esDuplicada, unificar, entrenosDeIntervals, aplicarApi, saludDeIntervals, resumirRuta, metrica, fcReposo, lectura};
})();
