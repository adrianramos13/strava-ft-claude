/* Indicadores del cuerpo y de cada actividad. Son estimaciones propias a partir de pulso, sueño y carga:
   no son los valores de Suunto ni un dato médico. Funciones puras, sin pantalla. */
(() => {
  const {iso, addDays, seriesHevy} = window.AN;
  const {gruposDe} = window.MUSCULOS;
  const HORA = 36e5;
  const FORMA_MIN = 20;           // con muy poca base, dividir por la forma dispararía los resultados
  const HORAS_POR_SESION = 18;    // recuperación de una sesión igual a tu carga diaria habitual
  const MAX_SESION_H = 72, MAX_TOTAL_H = 96;
  const VIDA_MEDIA_H = 36;        // la carga de un músculo baja a la mitad en día y medio
  const LISTO_PCT = 25;           // por debajo, la zona se da por descansada
  const DIAS_PICO = 60;
  const tope = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
  const suma = (v) => v.reduce((s, x) => s + x, 0);
  const media = (v) => (v.length ? suma(v) / v.length : null);
  const nivel = (v, cortes, textos) => { const i = cortes.filter((c) => v >= c).length; return {texto: textos[i], nivel: ['ok', 'ok', 'warn', 'bad'][i]}; };

  // ------------------------------------------------------------ recuperación
  const finDe = (a) => new Date(a.fecha).getTime() + (a.seg_total || a.seg_mov || 0) * 1000;
  const horasSesion = (carga, forma) => tope(HORAS_POR_SESION * carga / Math.max(forma, FORMA_MIN), 2, MAX_SESION_H);
  // Lo que falta de una sesión se suma a la siguiente. Cada aviso de sueño o pulso lo alarga un 15 %.
  function recuperacion(acts, forma, avisos, ahora) {
    const t = ahora.getTime(), rec = acts.filter((a) => finDe(a) <= t && finDe(a) > t - 10 * 24 * HORA);
    if (!acts.length) return null;
    const libre = rec.reduce((l, a) => Math.min(Math.max(l, finDe(a)) + horasSesion(a.carga, forma) * HORA, finDe(a) + MAX_TOTAL_H * HORA), 0);
    const horas = Math.max(0, libre - t) / HORA * (1 + 0.15 * avisos);
    return {horas: Math.round(horas), listo: new Date(t + horas * HORA), ultima: rec.length ? Math.round(horasSesion(rec[rec.length - 1].carga, forma)) : 0};
  }

  // ------------------------------------------------------------ fatiga y carga
  function fatiga(e) {
    if (!e) return null;
    const puntos = Math.round(tope(50 * e.fatiga / Math.max(e.forma, FORMA_MIN)));
    return {puntos, ...nivel(puntos, [40, 62, 75], ['Baja', 'Normal', 'Alta', 'Muy alta'])};
  }
  // carga de 7 días frente a la media semanal de 28, y monotonía de Foster (media diaria ÷ desviación)
  function ritmoCarga(pmc) {
    if (!pmc || pmc.length < 28) return null;
    const c = pmc.slice(-28).map((r) => r.carga), c7 = c.slice(-7), m = media(c7), sd = Math.sqrt(media(c7.map((x) => (x - m) ** 2)));
    const total = suma(c);
    return {semana: Math.round(suma(c7)), ratio: total ? suma(c7) / (total / 4) : null, monotonia: sd ? m / sd : null,
      rampa: pmc[pmc.length - 1].forma - pmc[pmc.length - 8].forma, descansos: c7.filter((x) => !x).length};
  }

  // ------------------------------------------------------------ estrés corporal: 35 es un día normal
  const SUENO_IDEAL = 480;
  function estres(m, e) {
    const partes = [
      m.hrv_ms && m.hrv_ms.base && {nombre: 'HRV', peso: 0.35, v: tope(35 - (m.hrv_ms.valor / m.hrv_ms.base - 1) * 200)},
      m.fc_reposo && m.fc_reposo.base && {nombre: 'Pulso en reposo', peso: 0.25, v: tope(35 + (m.fc_reposo.valor - m.fc_reposo.base) * 6)},
      m.sueno_min && {nombre: 'Falta de sueño', peso: 0.2, v: tope(15 + (SUENO_IDEAL - m.sueno_min.valor) / 3)},
      e && {nombre: 'Entrenamiento', peso: 0.2, v: fatiga(e).puntos * 0.7},
    ].filter(Boolean);
    if (!partes.some((p) => p.nombre === 'HRV' || p.nombre === 'Pulso en reposo')) return null;  // sin señales del cuerpo no hay estrés que medir
    const puntos = Math.round(suma(partes.map((p) => p.v * p.peso)) / suma(partes.map((p) => p.peso)));
    return {puntos, partes: partes.map((p) => ({nombre: p.nombre, puntos: Math.round(p.v)})), ...nivel(puntos, [28, 48, 65], ['Bajo', 'Normal', 'Alto', 'Muy alto'])};
  }

  // ------------------------------------------------------------ carga por zona del cuerpo
  // Reparto aproximado del esfuerzo de cada deporte entre los músculos (cada fila suma 1).
  const TODO = {cuadriceps: 0.22, gluteo: 0.16, femoral: 0.12, gemelo: 0.1, hombro: 0.1, dorsal: 0.1, lumbar: 0.08, abdomen: 0.07, antebrazo: 0.05};
  const REPARTO = {
    run: {gemelo: 0.26, cuadriceps: 0.24, femoral: 0.18, gluteo: 0.18, lumbar: 0.07, abdomen: 0.07},
    bike: {cuadriceps: 0.4, gluteo: 0.26, femoral: 0.12, lumbar: 0.12, gemelo: 0.1},
    swim: {dorsal: 0.3, hombro: 0.26, triceps: 0.14, pecho: 0.12, abdomen: 0.1, gluteo: 0.08},
    walk: {gemelo: 0.32, cuadriceps: 0.24, gluteo: 0.2, femoral: 0.14, lumbar: 0.1},
    strength: {dorsal: 0.14, pecho: 0.13, cuadriceps: 0.13, hombro: 0.12, gluteo: 0.12, femoral: 0.1, biceps: 0.08, triceps: 0.08, abdomen: 0.05, lumbar: 0.05},
    hyrox: TODO, other: TODO,
  };
  const PUNTOS_SERIE = [6, 3];    // músculo principal y secundarios
  const PUNTOS_MIN_FUERZA = 1.2;  // fuerza sin series apuntadas: el pulso se queda corto, cuenta el tiempo
  function cargaMuscular(a) {
    const out = {}, series = a.sport === 'strength' || a.sport === 'hyrox' ? seriesHevy(a.descripcion) : [];
    series.forEach(([ej]) => gruposDe(ej).forEach((k, i) => { out[k] = (out[k] || 0) + PUNTOS_SERIE[Math.min(i, 1)]; }));
    if (Object.keys(out).length) return out;
    const total = a.sport === 'strength' ? a.min * PUNTOS_MIN_FUERZA : a.carga;
    return Object.fromEntries(Object.entries(REPARTO[a.sport]).map(([k, p]) => [k, total * p]));
  }
  /** % de carga de cada zona ahora. 100 % = lo máximo que ha llegado a cargar una zona en los últimos 60 días. */
  function zonasCuerpo(acts, ahora) {
    const t = ahora.getTime();
    let estado = {}, antes = 0, pico = 0;
    const decae = (hasta) => { const f = 0.5 ** ((hasta - antes) / HORA / VIDA_MEDIA_H); estado = Object.fromEntries(Object.entries(estado).map(([k, v]) => [k, v * f])); antes = hasta; };
    acts.filter((a) => finDe(a) <= t && finDe(a) > t - (DIAS_PICO + 14) * 24 * HORA).forEach((a) => {
      decae(Math.max(antes, finDe(a)));
      Object.entries(cargaMuscular(a)).forEach(([k, v]) => { estado[k] = (estado[k] || 0) + v; });
      if (finDe(a) > t - DIAS_PICO * 24 * HORA) pico = Math.max(pico, ...Object.values(estado));
    });
    if (!pico) return [];
    decae(t);
    return Object.entries(estado).map(([zona, v]) => {
      const pct = tope(v / pico * 100);
      return {zona, pct: Math.round(pct), horas: pct > LISTO_PCT ? Math.round(VIDA_MEDIA_H * Math.log2(pct / LISTO_PCT)) : 0};
    }).sort((x, y) => y.pct - x.pct);
  }

  // ------------------------------------------------------------ zonas de pulso
  // límite superior de cada zona: las de intervals.icu si vienen con el entreno; si no, 60/70/80/90/100 % de la máxima
  const limites = (a, fcMax) => (a && a.zonas_ppm && a.zonas_ppm.length ? a.zonas_ppm : fcMax ? [0.6, 0.7, 0.8, 0.9, 1].map((p) => Math.round(fcMax * p)) : null);
  const rangos = (lim) => lim.map((x, i) => (i === 0 ? `hasta ${x}` : i === lim.length - 1 ? `desde ${lim[i - 1] + 1}` : `${lim[i - 1] + 1}–${x}`));
  function zonasPeriodo(acts, hoy, dias) {
    const rec = acts.filter((a) => a.zonas_seg && a.zonas_ppm && a.d > addDays(hoy, -dias));
    if (!rec.length) return null;
    const lim = rec[rec.length - 1].zonas_ppm;
    return {lim, seg: lim.map((_, i) => suma(rec.map((a) => a.zonas_seg[i] || 0))), n: rec.length};
  }

  // ------------------------------------------------------------ serie temporal de un entreno
  // serie: {t:[s], fc, dist (m), alt (m), vel (m/s), cad, lat, lon}; cada lista puede faltar
  const PUNTOS_SERIE_MAX = 1500, PAUSA_S = 30;
  const CANALES = {time: 't', heartrate: 'fc', distance: 'dist', altitude: 'alt', velocity_smooth: 'vel', cadence: 'cad'};
  function leerSerie(streams) {
    const crudo = {};
    (streams || []).forEach((s) => {
      if (CANALES[s.type] && Array.isArray(s.data)) crudo[CANALES[s.type]] = s.data;
      if (s.type === 'latlng' && Array.isArray(s.data) && Array.isArray(s.data2)) { crudo.lat = s.data; crudo.lon = s.data2; }
    });
    if (!crudo.t || crudo.t.length < 2) return null;
    const n = crudo.t.length, paso = Math.max(1, (n - 1) / (PUNTOS_SERIE_MAX - 1));
    const idx = Array.from({length: Math.min(n, PUNTOS_SERIE_MAX)}, (_, i) => Math.round(i * paso));
    return Object.fromEntries(Object.entries(crudo).filter(([, v]) => v.length === n && v.some((x) => x != null)).map(([k, v]) => [k, idx.map((i) => (v[i] == null ? null : v[i]))]));
  }
  // segundos en marcha entre muestras: los saltos largos son pausas
  const pasos = (s) => { const m = s.t.slice(1).map((x, i) => x - s.t[i]), max = Math.max(PAUSA_S, (s.t[s.t.length - 1] - s.t[0]) / s.t.length * 4); return [0, ...m.map((d) => (d > max ? 0 : d))]; };

  function tiempoEnZonas(s, lim) {
    if (!s || !s.fc || !lim) return null;
    const dt = pasos(s), out = lim.map(() => 0);
    s.fc.forEach((v, i) => { if (v) { const z = lim.findIndex((x) => v <= x); out[z < 0 ? lim.length - 1 : z] += dt[i]; } });
    return out;
  }
  const acumulado = (s) => { let t = 0; return pasos(s).map((d) => (t += d)); };
  // instante (en marcha) en que se alcanza cada distancia
  function cuando(s, ac, metros) {
    const i = s.dist.findIndex((d) => d != null && d >= metros);
    if (i < 0) return null;
    if (i === 0) return {i, t: ac[0]};
    const a = s.dist[i - 1] || 0, b = s.dist[i];
    return {i, t: ac[i - 1] + (b > a ? (metros - a) / (b - a) : 0) * (ac[i] - ac[i - 1])};
  }
  /** Parciales cada `km` kilómetros: [{desde, km, seg, fc, sube, baja}]; el último puede ser más corto. */
  function parciales(s, km = 1) {
    if (!s || !s.dist) return [];
    const total = Math.max(...s.dist.filter((d) => d != null)), ac = acumulado(s), out = [];
    for (let m = 0; total - m > km * 100; m += km * 1000) {
      const fin = Math.min(m + km * 1000, total), a = cuando(s, ac, m), b = cuando(s, ac, fin);
      const fc = s.fc ? media(s.fc.slice(a.i, b.i + 1).filter(Boolean)) : null;
      let sube = 0, baja = 0;
      if (s.alt) for (let i = a.i + 1; i <= b.i; i++) { const d = (s.alt[i] || 0) - (s.alt[i - 1] || 0); if (d > 0) sube += d; else baja -= d; }
      out.push({desde: m / 1000, km: (fin - m) / 1000, seg: b.t - a.t, fc, sube: s.alt ? sube : null, baja: s.alt ? baja : null});
    }
    return out;
  }
  /** Tramo más rápido de `km` kilómetros, en segundos. */
  function mejorTramo(s, km) {
    if (!s || !s.dist) return null;
    const ac = acumulado(s), m = km * 1000;
    let mejor = null, j = 0;
    for (let i = 0; i < s.dist.length; i++) {
      while (j < s.dist.length && (s.dist[j] || 0) - (s.dist[i] || 0) < m) j++;
      if (j >= s.dist.length) break;
      const d = s.dist[j] - s.dist[i], t = (ac[j] - ac[i]) * m / d;
      if (t > 0 && (mejor == null || t < mejor)) mejor = t;
    }
    return mejor;
  }
  // deriva cardiaca: cuánto cae la eficiencia (metros por latido) de la primera a la segunda mitad
  const DERIVA_MIN_S = 30 * 60;
  function deriva(s) {
    if (!s || !s.fc || !s.dist) return null;
    const dt = pasos(s), ac = acumulado(s), total = ac[ac.length - 1];
    if (total < DERIVA_MIN_S) return null;
    const efic = (a, b) => { let lat = 0, m = 0; for (let i = 1; i < dt.length; i++) if (ac[i] > a && ac[i] <= b && s.fc[i] && s.dist[i] != null && s.dist[i - 1] != null) { lat += s.fc[i] * dt[i] / 60; m += s.dist[i] - s.dist[i - 1]; } return lat ? m / lat : null; };
    const e1 = efic(0, total / 2), e2 = efic(total / 2, total);
    return e1 && e2 ? (e1 - e2) / e1 * 100 : null;
  }

  // ------------------------------------------------------------ comparación con lo que sueles hacer
  const velocidad = (a) => (a.km && a.min ? a.km / (a.min / 60) : null);
  function comparar(a, acts) {
    const v = velocidad(a), otros = acts.filter((b) => b.id !== a.id && b.sport === a.sport && b.d <= a.d && b.d > addDays(a.d, -180));
    // con distancia, solo se compara con salidas de tamaño parecido
    const iguales = a.km ? otros.filter((b) => b.km > a.km * 0.6 && b.km < a.km * 1.6 && velocidad(b)) : otros;
    if (iguales.length < 3) return null;
    const conFc = iguales.filter((b) => b.fc), efi = (b) => velocidad(b) * 1000 / 60 / b.fc;
    return {n: iguales.length, vel: v ? media(iguales.map(velocidad)) : null, min: media(iguales.map((b) => b.min)), carga: media(iguales.map((b) => b.carga)), fc: media(conFc.map((b) => b.fc)),
      mejorQue: v ? Math.round(iguales.filter((b) => velocidad(b) < v).length / iguales.length * 100) : null,
      eficiencia: v && a.fc && conFc.length ? (efi(a) / media(conFc.map(efi)) - 1) * 100 : null};
  }

  // ------------------------------------------------------------ récords y totales
  function totales(acts) {
    return {n: acts.length, horas: suma(acts.map((a) => a.min)) / 60, km: suma(acts.map((a) => a.km)), desnivel: suma(acts.map((a) => a.desnivel || 0)), calorias: suma(acts.map((a) => a.calorias || 0)),
      dias: new Set(acts.map((a) => iso(a.d))).size};
  }
  // semanas seguidas con al menos un entreno; la actual no rompe la racha si aún está vacía
  function racha(acts, hoy) {
    const {lunes} = window.AN, con = new Set(acts.map((a) => iso(lunes(a.d))));
    let w = lunes(hoy), n = 0;
    if (!con.has(iso(w))) w = addDays(w, -7);
    while (con.has(iso(w))) { n++; w = addDays(w, -7); }
    return n;
  }

  window.KPI = {recuperacion, horasSesion, fatiga, ritmoCarga, estres, cargaMuscular, zonasCuerpo, limites, rangos, zonasPeriodo, leerSerie, tiempoEnZonas, parciales, mejorTramo, deriva, comparar, velocidad, totales, racha, REPARTO};
})();
