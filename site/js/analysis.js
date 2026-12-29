/* Motor de análisis: actividades + perfil -> métricas.
   Todo se calcula en el móvil; nada sale del dispositivo. */
(() => {
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  const ETIQUETA = {run: 'Carrera', hyrox: 'HYROX / funcional', strength: 'Fuerza', bike: 'Bici', swim: 'Natación', walk: 'Caminata', other: 'Otros'};
  const ORDEN = Object.keys(ETIQUETA);
  const CARGA_MIN = {run: 1.4, hyrox: 1.3, swim: 1.0, bike: 0.8, strength: 0.5, walk: 0.3, other: 0.5};
  const DIA = 864e5;

  // ---------------------------------------------------------------- fechas
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
  const addDays = (d, n) => new Date(d.getTime() + n * DIA);
  const lunes = (d) => addDays(d, -((d.getUTCDay() + 6) % 7));
  const hoyUTC = () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); };
  const fechaTxt = (d) => `${d.getUTCDate()} ${MES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const hm = (mins) => { if (mins == null) return null; const t = Math.round(mins); const h = Math.floor(t / 60), m = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}` : `${m} min`; };
  const ritmo = (p) => { if (!p) return ''; let m = Math.floor(p), s = Math.round((p - m) * 60); if (s === 60) { m += 1; s = 0; } return `${m}:${String(s).padStart(2, '0')}`; };
  const riegel = (t, d1, d2) => t * Math.pow(d2 / d1, 1.06);

  // --------------------------------------------------------------- deporte
  function deporte(a) {
    if (a.sport) return a.sport;
    const n = (a.nombre || '').toLowerCase(), t = a.tipo || '';
    if (n.includes('hyrox')) return 'hyrox';
    if (['Run', 'TrailRun', 'VirtualRun'].includes(t)) return 'run';
    if (['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'Velomobile'].includes(t)) return 'bike';
    if (t === 'Swim') return 'swim';
    if (t === 'WeightTraining') return 'strength';
    if (['Crossfit', 'HighIntensityIntervalTraining'].includes(t)) return 'hyrox';
    if (t === 'Workout') return (n.includes('ride') || n.includes('bici') || n.includes('ciclo')) ? 'bike' : 'hyrox';
    if (['Walk', 'Hike'].includes(t)) return 'walk';
    return 'other';
  }

  function carga(a, fcMax, fcRep) {
    if (a.esfuerzo) return [a.esfuerzo, 'strava'];
    const mins = a.seg_mov / 60;
    if (a.fc && fcMax && a.fc > fcRep) {
      const hrr = Math.min(1, (a.fc - fcRep) / (fcMax - fcRep));
      return [mins * hrr * 0.64 * Math.exp(1.92 * hrr), 'pulso'];
    }
    // sRPE (minutos x esfuerzo percibido) llevado a la escala del Esfuerzo Relativo; la fuerza carga menos el sistema cardiovascular
    if (a.rpe) return [mins * a.rpe * ({strength: 0.1, walk: 0.12, other: 0.18}[a.sport] || 0.28), 'sensaciones'];
    return [mins * CARGA_MIN[a.sport], 'estimada'];
  }

  // -------------------------------------------------- series de Hevy en texto
  const SERIE = /Serie\s*\d+\s*:\s*([\d.,]+)\s*kg\s*x\s*(\d+)|Set\s*\d+\s*:\s*([\d.,]+)\s*kg\s*x\s*(\d+)/i;
  function seriesHevy(texto) {
    const out = [];
    String(texto || '').split(/\n\s*\n/).forEach((bloque) => {
      const lineas = bloque.trim().split('\n').map((l) => l.trim()).filter(Boolean);
      if (lineas.length < 2 || !SERIE.test(lineas[1])) return;
      lineas.slice(1).forEach((l) => {
        const m = l.match(SERIE);
        if (m) out.push([lineas[0], parseFloat((m[1] || m[3]).replace(',', '.')), parseInt(m[2] || m[4], 10)]);
      });
    });
    return out;
  }

  // ------------------------------------------------------------- capacidad
  // Lo que la persona hace ahora (últimas semanas) y sus datos físicos.
  const SEMANAS_CAPACIDAD = 8;
  const r1 = (x) => Math.round(x * 10) / 10;

  function edadDe(fechaNac, hoy) {
    if (!fechaNac) return null;
    const n = parse(fechaNac);
    const cumplido = hoy.getUTCMonth() > n.getUTCMonth() || (hoy.getUTCMonth() === n.getUTCMonth() && hoy.getUTCDate() >= n.getUTCDate());
    return hoy.getUTCFullYear() - n.getUTCFullYear() - (cumplido ? 0 : 1);
  }
  // FC máxima estimada por edad (Tanaka et al. 2001); solo si no hay una medida
  const fcMaxTanaka = (edad) => (edad ? Math.round(208 - 0.7 * edad) : null);

  // Nivel 0–4 por sesiones/semana: <1 casi nada, <3 principiante, <5 intermedio (McKay 2022: ~3/semana = entrenado),
  // <6 avanzado, ≥6 muy entrenado. Menos de 45 min/semana es nivel 0. Baja uno si más del 25 % de las semanas no hubo actividad.
  const UMBRAL_NIVEL = [1, 3, 5, 6];
  const MIN_SEMANA_NIVEL1 = 45;
  function nivelDe(sesSemana, minSemana, semanasActivas) {
    const n = minSemana < MIN_SEMANA_NIVEL1 ? 0 : UMBRAL_NIVEL.filter((u) => sesSemana >= u).length;
    return semanasActivas < SEMANAS_CAPACIDAD * 0.75 ? Math.max(0, n - 1) : n;
  }
  // acts ya normalizadas (sport, d, min, km)
  function capacidad(acts, perfil, hoy) {
    const rec = acts.filter((a) => a.d >= addDays(hoy, -7 * SEMANAS_CAPACIDAD) && a.d <= hoy);
    const sesionesSemana = r1(rec.length / SEMANAS_CAPACIDAD), minSemana = rec.reduce((s, a) => s + a.min, 0) / SEMANAS_CAPACIDAD;
    const edad = edadDe(perfil.fecha_nacimiento, hoy), altura = +perfil.altura_cm || null, peso = +perfil.peso_kg || null;
    return {
      sesionesSemana, horasSemana: r1(minSemana / 60),
      nivel: nivelDe(sesionesSemana, minSemana, new Set(rec.map((a) => iso(lunes(a.d)))).size),
      edad, altura_cm: altura, peso_kg: peso, imc: altura && peso ? r1(peso / (altura / 100) ** 2) : null, fcMaxEstimada: fcMaxTanaka(edad),
    };
  }

  // -------------------------------------------------------------- análisis
  function analizar(actividades, perfil, hoy = hoyUTC()) {
    const acts = actividades.map((a) => {
      const o = {...a};
      o.sport = deporte(o);
      o.d = parse(o.fecha);
      o.min = (o.seg_mov || 0) / 60;
      o.km = (o.metros || 0) / 1000;
      return o;
    }).filter((a) => a.d <= hoy).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
    if (!acts.length) return {vacio: true, estado: null, pmc: [], kmSemana: [], acts: [], ref10: null, meta: {fc_max: +perfil.fc_max || fcMaxTanaka(edadDe(perfil.fecha_nacimiento, hoy))}, capacidad: capacidad([], perfil, hoy)};

    const maxs = acts.map((a) => a.fc_max).filter(Boolean).sort((a, b) => a - b);
    const fcMax = +perfil.fc_max || (maxs.length ? maxs[Math.floor(maxs.length * 0.98)] : null) || fcMaxTanaka(edadDe(perfil.fecha_nacimiento, hoy));
    const fcRep = +perfil.fc_reposo || 60;
    acts.forEach((a) => { [a.carga, a.carga_tipo] = carga(a, fcMax, fcRep); });

    // forma (42 d), fatiga (7 d), frescura
    const diaria = new Map();
    acts.forEach((a) => { const k = iso(a.d); diaria.set(k, (diaria.get(k) || 0) + a.carga); });
    let ctl = 0, atl = 0;
    const pmc = [];
    for (let d = acts[0].d; d <= hoy; d = addDays(d, 1)) {
      const l = diaria.get(iso(d)) || 0;
      ctl += (l - ctl) / 42; atl += (l - atl) / 7;
      if (d > addDays(hoy, -365)) pmc.push({dia: iso(d), carga: l, forma: ctl, fatiga: atl, frescura: ctl - atl});
    }

    const sem0 = lunes(hoy);
    const semanas = Array.from({length: 26}, (_, i) => addDays(sem0, -7 * (25 - i)));
    const horas = new Map(semanas.map((w) => [iso(w), Object.fromEntries(ORDEN.map((k) => [k, 0]))]));
    acts.forEach((a) => { const h = horas.get(iso(lunes(a.d))); if (h) h[a.sport] += a.min / 60; });
    const horasSemana = semanas.map((w) => ({semana: iso(w), ...horas.get(iso(w))}));

    const km = new Map();
    acts.filter((a) => a.sport === 'run').forEach((a) => { const k = iso(lunes(a.d)); km.set(k, (km.get(k) || 0) + a.km); });
    const kmSemana = semanas.map((w) => ({semana: iso(w), km: km.get(iso(w)) || 0}));

    const sum = (lo, hi) => acts.filter((a) => a.d > lo && a.d <= hi).reduce((s, a) => s + a.carga, 0);
    const c28 = sum(addDays(hoy, -28), hoy), c28p = sum(addDays(hoy, -56), addDays(hoy, -28));
    const fres = Math.round(ctl - atl);
    const estado = {
      forma: Math.round(ctl), fatiga: Math.round(atl), frescura: fres, carga4: Math.round(c28), carga4_prev: Math.round(c28p),
      cambio_pct: c28p ? Math.round((c28 - c28p) / c28p * 100) : null,
      estado: fres > 5 ? 'fresco' : fres >= -10 ? 'equilibrado' : fres >= -30 ? 'cargando' : 'en sobrecarga',
      nivel: fres >= -10 ? 'ok' : fres >= -30 ? 'warn' : 'bad',
    };

    const resumen = (dias) => {
      const by = {};
      acts.filter((a) => a.d > addDays(hoy, -dias)).forEach((a) => { const b = by[a.sport] || (by[a.sport] = [0, 0, 0]); b[0]++; b[1] += a.min / 60; b[2] += a.km; });
      return Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).map(([k, v]) => ({deporte: ETIQUETA[k], sport: k, sesiones: v[0], horas: v[1], km: v[2]}));
    };

    // carrera
    const pace = (a) => (a.km ? a.min / a.km : null);
    const runs = acts.filter((a) => a.sport === 'run' && a.km >= 2 && a.seg_mov);
    const carreras = runs.filter((a) => a.d > addDays(hoy, -365)).map((a) => ({
      id: a.id, dia: iso(a.d), nombre: a.nombre, km: a.km, ritmo_min_km: pace(a), ritmo: ritmo(pace(a)), fc: a.fc,
      m_por_latido: a.fc ? a.metros / a.min / a.fc : null}));
    const mejores = [];
    [['5K', 4.95], ['10K', 9.9], ['Media', 21], ['15K+', 14.9]].forEach(([et, minkm]) => {
      const c = runs.filter((a) => a.km >= minkm);
      if (!c.length || (et === '15K+' && mejores.some((m) => m.distancia === 'Media'))) return;
      const b = c.reduce((x, y) => (pace(y) < pace(x) ? y : x));
      mejores.push({id: b.id, distancia: et, fecha: fechaTxt(b.d), nombre: b.nombre, km: b.km, ritmo: ritmo(pace(b)), fc: b.fc});
    });

    // fuerza
    const sesiones = {};
    acts.filter((a) => a.sport === 'strength' && a.descripcion).forEach((a) => {
      seriesHevy(a.descripcion).forEach(([ej, kg, reps]) => {
        if (kg > 0 && reps >= 1 && reps <= 15) {
          const e1 = kg * (1 + reps / 30), k = iso(a.d);
          const s = sesiones[ej] || (sesiones[ej] = {});
          s[k] = Math.max(s[k] || 0, e1);
        }
      });
    });
    const lo180 = iso(addDays(hoy, -180));
    const top = Object.entries(sesiones).map(([ej, v]) => [ej, Object.keys(v).filter((k) => k >= lo180).length])
      .filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([ej]) => ej);
    const fuerza = top.flatMap((ej) => Object.entries(sesiones[ej]).filter(([k]) => k >= lo180).sort().map(([k, v]) => ({ejercicio: ej, dia: k, rm: v})));

    // mejor carrera reciente (equivalente a 10K): de ella salen los tiempos estimados
    const refs = acts.filter((a) => a.sport === 'run' && a.km >= 5 && a.d >= addDays(hoy, -90) && a.min / a.km < 7.5);
    const ref10 = refs.length ? refs.reduce((b, a) => (riegel(a.min, a.km, 10) < riegel(b.min, b.km, 10) ? a : b)) : null;
    return {
      meta: {total: acts.length, desde: fechaTxt(acts[0].d), hoy: iso(hoy), fc_max: fcMax,
        cobertura_fc: Math.round(acts.filter((a) => a.carga_tipo !== 'estimada').length / acts.length * 100)},
      estado, pmc, horasSemana, deportes90: resumen(90), carreras, mejores, fuerza, kmSemana, acts, ref10,
      capacidad: capacidad(acts, perfil, hoy),
    };
  }

  window.AN = {analizar, capacidad, seriesHevy, deporte, ETIQUETA, ORDEN, MES, iso, parse, addDays, lunes, hoyUTC, fechaTxt, hm, ritmo, riegel, DIA};
})();
