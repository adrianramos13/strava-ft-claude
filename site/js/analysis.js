/* Motor de análisis: actividades + perfil -> métricas, objetivos y plan.
   Todo se calcula en el móvil; nada sale del dispositivo. */
(() => {
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  const ETIQUETA = {run: 'Carrera', hyrox: 'HYROX / funcional', strength: 'Fuerza', bike: 'Bici', swim: 'Natación', walk: 'Caminata', other: 'Otros'};
  const ORDEN = Object.keys(ETIQUETA);
  const CARGA_MIN = {run: 1.4, hyrox: 1.3, swim: 1.0, bike: 0.8, strength: 0.5, walk: 0.3, other: 0.5};
  // [nado km, bici km, carrera km, transiciones min, factor velocidad bici, factor carrera tras bici, nombre]
  const TRI = {sprint: [0.75, 20, 5, 4, 1, 1.05, 'Distancia sprint'], olimpico: [1.5, 40, 10, 5, 1, 1.06, 'Distancia olímpica'],
    half: [1.9, 90, 21.0975, 7, 0.93, 1.15, 'Medio Ironman (70.3)'], ironman: [3.8, 180, 42.195, 10, 0.88, 1.3, 'Ironman']};
  // [carrera 1 km, bici km, carrera 2 km, transiciones min, nombre]
  const DUA = {sprint: [5, 20, 2.5, 3, 'Duatlón sprint'], estandar: [10, 40, 5, 4, 'Duatlón estándar']};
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
  const dec = (x, n = 1) => x.toFixed(n).replace('.', ',');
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
  // Lo que la persona hace ahora (últimas semanas) y sus datos físicos: de aquí sale lo personal del plan.
  const SEMANAS_CAPACIDAD = 8;
  // historial mínimo para proponer un plan: sin él no hay plan
  const HISTORIAL_MIN = {actividades: 4, semanasActivas: 2};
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
  // subida máxima del volumen semanal de carrera según nivel (Nielsen 2014, Damsted 2019, Frandsen 2025):
  // principiantes en %, con un mínimo de +3 km porque a poco volumen el % no significa nada; avanzados con tope de +8 km
  const SUBIDA = [0.2, 0.2, 0.15, 0.1, 0.1];
  function subidaMax(prev, nivel) {
    const inc = prev * SUBIDA[nivel];
    return prev + (nivel <= 2 ? Math.max(inc, 3) : Math.min(Math.max(inc, 3), 8));
  }

  // acts ya normalizadas (sport, d, min, km); forma = carga crónica (CTL)
  function capacidad(acts, perfil, hoy, forma = 0) {
    const desde = addDays(hoy, -7 * SEMANAS_CAPACIDAD);
    const rec = acts.filter((a) => a.d >= desde && a.d <= hoy);
    const runs = rec.filter((a) => a.sport === 'run');
    const semanasActivas = new Set(rec.map((a) => iso(lunes(a.d)))).size;
    const total = {};
    rec.forEach((a) => {
      const p = total[a.sport] || {sesiones: 0, min: 0, km: 0, maxMin: 0, maxKm: 0};
      total[a.sport] = {sesiones: p.sesiones + 1, min: p.min + a.min, km: p.km + a.km, maxMin: Math.max(p.maxMin, a.min), maxKm: Math.max(p.maxKm, a.km)};
    });
    const porDeporte = Object.fromEntries(Object.entries(total).map(([k, p]) => [k,
      {sesiones: r1(p.sesiones / SEMANAS_CAPACIDAD), min: Math.round(p.min / SEMANAS_CAPACIDAD), km: r1(p.km / SEMANAS_CAPACIDAD), maxMin: Math.round(p.maxMin), maxKm: r1(p.maxKm)}]));
    const edad = edadDe(perfil.fecha_nacimiento, hoy);
    const altura = +perfil.altura_cm || null;
    const pesos = (perfil.pesos || []).filter((p) => +p.kg).sort((a, b) => (a.dia < b.dia ? -1 : 1));
    const peso = pesos.length ? +pesos[pesos.length - 1].kg : null;
    const sesionesSemana = r1(rec.length / SEMANAS_CAPACIDAD);
    const minSemana = rec.reduce((s, a) => s + a.min, 0) / SEMANAS_CAPACIDAD;
    return {
      suficiente: rec.length >= HISTORIAL_MIN.actividades && semanasActivas >= HISTORIAL_MIN.semanasActivas,
      actividades: rec.length, semanasActivas, sesionesSemana,
      horasSemana: r1(minSemana / 60),
      nivel: nivelDe(sesionesSemana, minSemana, semanasActivas),
      porDeporte, forma,
      // carrera más larga de los últimos 30 días (ninguna sesión debería pasarla en más de un 10 %) y minutos corriendo sin parar
      largo30: r1(Math.max(0, ...runs.filter((a) => a.d > addDays(hoy, -30)).map((a) => a.km))),
      correrSeguido: Math.round(Math.max(0, ...runs.map((a) => a.min))),
      edad, altura_cm: altura, peso_kg: peso,
      imc: altura && peso ? r1(peso / (altura / 100) ** 2) : null,
      fcMaxEstimada: fcMaxTanaka(edad),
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
    if (!acts.length) {
      const objetivos = (perfil.objetivos || []).map((o) => estimarObjetivo(o, {acts: [], hoy, perfil, sesiones: {}, ctl: 0}));
      return {vacio: true, estado: null, objetivos, kmSemana: planKm([], objetivos, hoy), fases: planFases(objetivos, hoy), ritmo10k: null, acts: [], recientes: [],
        capacidad: capacidad([], perfil, hoy)};
    }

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
      dia: iso(a.d), nombre: a.nombre, km: a.km, ritmo_min_km: pace(a), ritmo: ritmo(pace(a)), fc: a.fc,
      m_por_latido: a.fc ? a.metros / a.min / a.fc : null}));
    const mejores = [];
    [['5K', 4.95], ['10K', 9.9], ['Media', 21], ['15K+', 14.9]].forEach(([et, minkm]) => {
      const c = runs.filter((a) => a.km >= minkm);
      if (!c.length || (et === '15K+' && mejores.some((m) => m.distancia === 'Media'))) return;
      const b = c.reduce((x, y) => (pace(y) < pace(x) ? y : x));
      mejores.push({distancia: et, fecha: fechaTxt(b.d), nombre: b.nombre, km: b.km, ritmo: ritmo(pace(b)), fc: b.fc});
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

    // ritmo de referencia (10K equivalente) para zonas y estimaciones
    const refs = acts.filter((a) => a.sport === 'run' && a.km >= 5 && a.d >= addDays(hoy, -90) && a.min / a.km < 7.5);
    const ref10 = refs.length ? refs.reduce((b, a) => (riegel(a.min, a.km, 10) < riegel(b.min, b.km, 10) ? a : b)) : null;
    const ritmo10k = ref10 ? riegel(ref10.min, ref10.km, 10) / 10 : null;

    const objetivos = (perfil.objetivos || []).map((o) => estimarObjetivo(o, {acts, hoy, perfil, sesiones, ctl}));
    const cap = capacidad(acts, perfil, hoy, Math.round(ctl));
    const kmSemana = planKm(acts, objetivos, hoy, cap);
    const fases = planFases(objetivos, hoy);

    const recientes = acts.slice(-20).reverse().map((a) => ({
      id: a.id, fecha: fechaTxt(a.d), dia: iso(a.d), nombre: a.nombre, sport: a.sport, deporte: ETIQUETA[a.sport],
      duracion: a.min >= 60 ? `${Math.floor(a.min / 60)} h ${String(Math.round(a.min % 60)).padStart(2, '0')} min` : `${Math.round(a.min)} min`,
      km: a.km || null, fc: a.fc, carga: Math.round(a.carga), carga_tipo: a.carga_tipo, origen: a.origen, original: a}));

    return {
      meta: {total: acts.length, desde: fechaTxt(acts[0].d), hoy: iso(hoy), fc_max: fcMax,
        cobertura_fc: Math.round(acts.filter((a) => a.carga_tipo !== 'estimada').length / acts.length * 100)},
      estado, pmc, horasSemana, deportes90: resumen(90), deportes7: resumen(7), carreras, mejores, fuerza, recientes,
      objetivos, kmSemana, fases, ritmo10k, acts,
      capacidad: cap,
      largo8: Math.max(0, ...runs.filter((a) => a.d > addDays(hoy, -56)).map((a) => a.km)),
      ejercicios: Object.keys(sesiones).sort(),
      cardioPref: (resumen(90).find((r) => ['run', 'bike', 'swim', 'walk'].includes(r.sport)) || {sport: 'run'}).sport,
    };
  }

  // -------------------------------------------------------------- objetivos
  function refCarrera(acts, hoy, minKm) {
    return acts.filter((a) => a.sport === 'run' && a.km >= minKm && a.d >= addDays(hoy, -90) && a.min / a.km < 7.5);
  }
  function mejorPara(c, dist) { return c.reduce((b, a) => (riegel(a.min, a.km, dist) < riegel(b.min, b.km, dist) ? a : b)); }
  const mmss = (seg) => `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, '0')}`;
  // ritmo mediano de natación (s/100 m) y mejor velocidad en bici en exterior de los últimos 6 meses
  function ritmoNado(acts, hoy) {
    const sw = acts.filter((a) => a.sport === 'swim' && a.km >= 0.4 && a.d >= addDays(hoy, -180)).map((a) => a.seg_mov / a.km / 10).sort((a, b) => a - b);
    return sw.length ? sw[Math.floor(sw.length / 2)] : null;
  }
  function velBici(acts, hoy) {
    const bk = acts.filter((a) => a.sport === 'bike' && a.km >= 15 && a.d >= addDays(hoy, -180) && a.tipo !== 'VirtualRide' && !/clase|ciclo|group cycle|spinning/i.test(a.nombre || '')).map((a) => a.km / (a.seg_mov / 3600));
    return bk.length ? Math.max(...bk) : null;
  }

  function estimar(o0, acts, hoy) {
    const o = {...o0, notas: []};
    o.fecha_txt = o.fecha_txt || fechaTxt(parse(o.dia));
    o.meta = o.meta_min ? hm(o.meta_min) : 'por definir';
    let est = null;
    if (o.tipo === 'carrera') {
      const dist = +o.distancia_km;
      const c = refCarrera(acts, hoy, Math.max(5, Math.round(dist * 0.35)));
      if (c.length) {
        const b = mejorPara(c, dist);
        est = riegel(b.min, b.km, dist);
        Object.assign(o, {ref_km: b.km, ref_tiempo: `${Math.floor(b.seg_mov / 60)}:${String(Math.floor(b.seg_mov % 60)).padStart(2, '0')}`,
          ref_ritmo: ritmo(b.min / b.km), ref_fecha: fechaTxt(b.d)});
        o.base = `Proyección (fórmula de Riegel) desde tus ${dec(b.km)} km del ${fechaTxt(b.d)}.`;
      } else o.base = 'Aún no hay una carrera continua reciente que sirva de referencia.';
      if (o.meta_min) {
        o.ritmo_meta = o.meta_min / dist;
        o.notas.push(`Ritmo objetivo: ${ritmo(o.ritmo_meta)}/km.`);
        if (dist > 10) { const t = o.meta_min * Math.pow(10 / dist, 1.06); o.notas.push(`Equivale a correr un 10K en unos ${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}.`); }
      }
    } else if (o.tipo === 'hyrox') {
      const h = acts.filter((a) => (a.nombre || '').toLowerCase().includes('hyrox') && a.seg_total > 3600);
      if (h.length) { const u = h[h.length - 1]; est = u.seg_total / 60; o.base = `Tu último HYROX completo registrado (${fechaTxt(u.d)}), tiempo total del reloj.`; } else o.base = 'Aún no hay un HYROX completo registrado.';
      const c = refCarrera(acts, hoy, 5);
      if (c.length && o.meta_min) {
        const b = mejorPara(c, 10), p = riegel(b.min, b.km, 10) / 10 + 0.5, correr = p * 8;
        o.notas.push(`Si corres los 8 km a ${ritmo(p)}/km (${Math.round(correr)} min), te quedan ${Math.round(o.meta_min - correr)} min para las 8 estaciones y las transiciones.`);
      }
    } else if (o.tipo === 'triatlon') {
      const [nado, bici, corre, trans, fB, fC, nombre] = TRI[o.distancia || 'olimpico'];
      const p100 = ritmoNado(acts, hoy), kmh = velBici(acts, hoy), c = refCarrera(acts, hoy, 5);
      if (p100 && kmh && c.length) {
        const b = mejorPara(c, corre);
        const tN = p100 * nado * 10 / 60, tB = bici / (kmh * fB) * 60, tC = riegel(b.min, b.km, corre) * fC;
        est = tN + tB + tC + trans;
        o.base = `Suma aproximada: natación a ${mmss(p100)}/100 m, bici a ${dec(kmh * fB)} km/h, ${dec(corre, corre % 1 ? 1 : 0)} km corriendo tras la bici y transiciones.`;
        if (o.meta_min) { const resto = o.meta_min - tN - tC - trans; if (resto > 0) o.notas.push(`Con tu natación (${hm(tN)}) y tu carrera (${hm(tC)}) actuales más ${trans} min de transiciones, necesitas la bici a ${dec(bici / (resto / 60))} km/h de media. Ahora vas a ${dec(kmh)} km/h en exterior.`); }
      } else o.base = 'Faltan datos recientes de natación, bici en exterior o carrera para estimarlo.';
      o.notas.push(`${nombre}: ${String(nado).replace('.', ',')} km nadando, ${bici} km en bici y ${dec(corre, corre % 1 ? 1 : 0)} km corriendo.`);
      if (o.distancia === 'ironman' || o.distancia === 'half') o.notas.push('En larga distancia la clave es la nutrición en carrera: entrena comer y beber en las tiradas largas de bici.');
    } else if (o.tipo === 'duatlon') {
      const [c1, bici, c2, trans, nombre] = DUA[o.distancia || 'sprint'];
      const kmh = velBici(acts, hoy), c = refCarrera(acts, hoy, 5);
      if (kmh && c.length) {
        const b = mejorPara(c, c1);
        const t1 = riegel(b.min, b.km, c1) * 1.02, tB = bici / kmh * 60, t2 = riegel(b.min, b.km, c2) * 1.1;
        est = t1 + tB + t2 + trans;
        o.base = `Suma aproximada: ${c1} km corriendo, ${bici} km de bici a ${dec(kmh)} km/h, ${dec(c2, c2 % 1 ? 1 : 0)} km tras la bici y transiciones.`;
        if (o.meta_min) o.notas.push(`Primer tramo a unos ${ritmo(t1 / c1)}/km sin pasarte: el segundo tramo siempre cuesta más de lo que parece.`);
      } else o.base = 'Faltan datos recientes de carrera o bici en exterior para estimarlo.';
      o.notas.push(`${nombre}: ${c1} km + ${bici} km en bici + ${dec(c2, c2 % 1 ? 1 : 0)} km.`);
    } else if (o.tipo === 'trail' || o.tipo === 'ocr') {
      // distancia equivalente en llano: cada 100 m de desnivel positivo cuentan como 1 km
      const km = +o.distancia_km, dmas = +o.desnivel || 0, equiv = km + dmas / 100;
      const c = refCarrera(acts, hoy, 5);
      if (c.length) {
        const b = mejorPara(c, equiv);
        const terreno = o.tipo === 'ocr' ? 1.2 : 1.08;  // obstáculos o terreno técnico
        est = riegel(b.min, b.km, equiv) * terreno;
        o.base = `Proyección desde tu mejor carrera reciente: ${dec(km)} km con ${dmas} m D+ equivalen a ${dec(equiv)} km en llano${o.tipo === 'ocr' ? ', más el tiempo de los obstáculos' : ', más un margen por terreno'}.`;
      } else o.base = 'Aún no hay una carrera continua reciente que sirva de referencia.';
      if (o.meta_min) o.notas.push(`Ritmo medio necesario: ${ritmo(o.meta_min / km)}/km (en subida irás más lento y en bajada más rápido).`);
      o.notas.push(o.tipo === 'ocr' ? 'Prioriza el agarre (dominadas, farmer walks, colgarte de la barra) y cargar peso corriendo.' : 'Entrena cuestas y bajadas, y alguna tirada larga por montaña con el desnivel de la carrera.');
    } else if (o.tipo === 'ciclismo') {
      const km = +o.distancia_km, dmas = +o.desnivel || 0, kmh = velBici(acts, hoy);
      if (kmh) {
        // en llano a tu velocidad, más el tiempo extra de subir (unos 600 m de desnivel por hora para un cicloturista)
        const extra = dmas / 600 * 60 * 0.6;
        est = km / kmh * 60 + extra;
        o.base = `Estimación: ${dec(km, 0)} km a tu velocidad en exterior (${dec(kmh)} km/h) más el tiempo extra por ${dmas} m de desnivel.`;
      } else o.base = 'Faltan salidas recientes en bici en exterior para estimarlo.';
      if (o.meta_min) o.notas.push(`Velocidad media necesaria: ${dec(km / (o.meta_min / 60))} km/h.`);
      o.notas.push('Practica comer cada 30–45 min y beber en marcha en las salidas largas.');
    } else if (o.tipo === 'aguas') {
      const km = +o.distancia_km, p100 = ritmoNado(acts, hoy);
      if (p100) {
        est = p100 * 1.06 * km * 10 / 60;  // en abierto, sin paredes ni corcheras, se va algo más lento
        o.base = `Desde tu ritmo medio en piscina (${mmss(p100)}/100 m) con un margen por nadar en abierto.`;
      } else o.base = 'Faltan sesiones de natación recientes para estimarlo.';
      if (o.meta_min) o.notas.push(`Ritmo necesario: ${mmss(o.meta_min * 60 / (km * 10))}/100 m.`);
      o.notas.push('Practica orientarte levantando la vista cada 6–8 brazadas y, si puedes, nada alguna vez en abierto antes de la prueba.');
    }
    o.estimacion_min = est;
    o.estimacion = est ? hm(est) : '—';
    if (est && o.meta_min) {
      o.diferencia_min = est - o.meta_min;
      const pct = o.diferencia_min / o.meta_min * 100;
      o.estado = pct <= 2 ? 'en camino' : pct <= 10 ? 'alcanzable' : 'exigente';
    } else { o.diferencia_min = null; o.estado = o.meta_min ? 'sin datos' : 'fija una meta'; }
    return o;
  }

  // ---------------------------------------------- objetivos no competitivos
  const COMPETICION = ['carrera', 'trail', 'ocr', 'hyrox', 'triatlon', 'duatlon', 'ciclismo', 'aguas'];
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const kg = (x) => `${dec(x, 1).replace(',0', '')} kg`;
  // pendiente (unidades por día) de una regresión lineal sobre [{d, v}]
  function tendencia(pts) {
    if (pts.length < 2) return null;
    const xs = pts.map((p) => p.d / DIA), ys = pts.map((p) => p.v);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    return den ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / den : null;
  }
  const semanasHasta = (o, hoy) => (o.dia ? Math.max(0, (parse(o.dia) - hoy) / DIA / 7) : null);
  const estadoPorRitmo = (necesario, real) => {
    if (necesario <= 0) return 'en camino';
    if (real == null) return 'en marcha';
    const r = real / necesario;
    return r >= 0.95 ? 'en camino' : r >= 0.7 ? 'alcanzable' : 'exigente';
  };

  function estimarObjetivo(o0, ctx) {
    const {acts, hoy, perfil, sesiones, ctl} = ctx;
    if (COMPETICION.includes(o0.tipo)) {
      const o = estimar(o0, acts, hoy);
      o.competicion = true;
      const diff = o.diferencia_min == null ? '—' : `${o.diferencia_min > 0 ? '+' : '−'}${dec(Math.abs(o.diferencia_min))} min`;
      o.nums = [['Meta', o.meta], ['Nivel actual', o.estimacion], ['Diferencia', diff]];
      o.progreso = o.estimacion_min && o.meta_min ? clamp01(o.meta_min / o.estimacion_min) : null;
      return o;
    }
    const o = {...o0, notas: [], competicion: false};
    o.fecha_txt = o.dia ? (o.fecha_txt || fechaTxt(parse(o.dia))) : 'Sin fecha límite';
    const sem = semanasHasta(o, hoy);

    if (o.tipo === 'peso') {
      const pesos = (perfil.pesos || []).map((p) => ({d: parse(p.dia), v: +p.kg})).sort((a, b) => a.d - b.d);
      const ini = +o.peso_inicial || (pesos[0] && pesos[0].v);
      const act = pesos.length ? pesos[pesos.length - 1].v : ini;
      const meta = +o.peso_objetivo;
      const falta = act - meta;  // positivo si hay que bajar
      o.nums = [['Meta', kg(meta)], ['Ahora', kg(act)], [falta >= 0 ? 'Te faltan' : 'Te sobran', kg(Math.abs(falta))]];
      o.progreso = ini !== meta ? clamp01((ini - act) / (ini - meta)) : 1;
      const recientes = pesos.filter((p) => p.d >= addDays(hoy, -35));
      const pend = tendencia(recientes);  // kg/día
      const necesario = sem ? Math.abs(falta) / sem : null;  // kg/semana
      const realSem = pend == null ? null : -Math.sign(falta) * pend * 7;  // kg/semana en la buena dirección
      o.estado = Math.abs(falta) < 0.3 ? 'conseguido' : necesario == null ? (realSem > 0 ? 'en camino' : 'en marcha') : estadoPorRitmo(necesario, realSem);
      o.base = pend == null
        ? 'Registra tu peso 1–2 veces por semana (mismo día y hora, en ayunas) para ver tu ritmo.'
        : `Tu tendencia de las últimas semanas: ${pend * 7 <= 0 ? '−' : '+'}${dec(Math.abs(pend * 7), 2)} kg/semana.`;
      if (necesario != null && Math.abs(falta) >= 0.3) {
        o.notas.push(`Necesitas ${dec(necesario, 2)} kg/semana para llegar a tiempo.`);
        if (falta > 0 && necesario > act * 0.01) o.notas.push('Es un ritmo muy agresivo (más del 1 % de tu peso por semana): plantéate alargar la fecha para no perder músculo.');
      }
      if (falta > 0) o.notas.push('El plan prioriza fuerza 2–3 días para conservar músculo y cardio suave que se va alargando.');
      o.foco = falta > 0 ? 'peso' : 'fuerza';
    } else if (o.tipo === 'fuerza') {
      const buscar = (o.ejercicio || '').toLowerCase();
      const nombre = Object.keys(sesiones).find((e) => e.toLowerCase() === buscar) || Object.keys(sesiones).find((e) => e.toLowerCase().includes(buscar));
      const pts = nombre ? Object.entries(sesiones[nombre]).map(([k, v]) => ({d: parse(k), v})).sort((a, b) => a.d - b.d) : [];
      const ult = pts.filter((p) => p.d >= addDays(hoy, -45));
      const act = ult.length ? Math.max(...ult.map((p) => p.v)) : (pts.length ? pts[pts.length - 1].v : null);
      const meta = +o.rm_objetivo;
      o.ejercicio_dato = nombre || o.ejercicio;
      o.rm_actual = act;
      o.nums = [['Meta 1RM', kg(meta)], ['Ahora', act ? kg(act) : '—'], ['Te faltan', act ? kg(Math.max(0, meta - act)) : '—']];
      o.progreso = act ? clamp01(act / meta) : null;
      const pend = tendencia(pts.filter((p) => p.d >= addDays(hoy, -120)));
      const necesario = sem && act ? Math.max(0, meta - act) / sem : null;
      o.estado = act && act >= meta ? 'conseguido' : !act ? 'sin datos' : necesario == null ? 'en marcha' : estadoPorRitmo(necesario, pend == null ? null : pend * 7);
      o.base = !nombre ? `Aún no hay series de «${o.ejercicio}». Llegan desde Hevy (vía Strava) o pegándolas al añadir un entreno de fuerza.`
        : `Mejor serie de los últimos 45 días convertida a 1RM (fórmula de Epley)${pend != null ? `; tendencia ${pend * 30 >= 0 ? '+' : '−'}${dec(Math.abs(pend * 30))} kg/mes` : ''}.`;
      if (necesario != null && act < meta) o.notas.push(`Necesitas ganar unos ${dec(necesario * 4.3)} kg de 1RM al mes.`);
      o.notas.push(`El plan incluye ${o.ejercicio} 2 veces por semana: una pesada (series de 3–5) y otra de volumen (series de 6–8).`);
      o.foco = 'fuerza';
    } else if (o.tipo === 'forma') {
      const objDias = +o.dias_semana || 4;
      const dias = new Set(acts.filter((a) => a.d > addDays(hoy, -28)).map((a) => iso(a.d))).size / 4;
      const fObj = +o.forma_objetivo || null;
      o.nums = [['Días/semana', `${objDias}`], ['Ahora', dec(dias)], fObj ? ['Forma', `${Math.round(ctl)} / ${fObj}`] : ['Forma', `${Math.round(ctl)}`]];
      const pDias = clamp01(dias / objDias), pForma = fObj ? clamp01(ctl / fObj) : null;
      o.progreso = pForma == null ? pDias : (pDias + pForma) / 2;
      o.estado = o.progreso >= 0.95 ? 'en camino' : o.progreso >= 0.7 ? 'alcanzable' : 'exigente';
      o.base = `Media de días con entreno en las últimas 4 semanas: ${dec(dias)} de ${objDias}.${fObj ? ` Forma actual ${Math.round(ctl)}, objetivo ${fObj}.` : ''}`;
      if (fObj && ctl < fObj && sem) o.notas.push(`Para llegar a ${fObj} de forma necesitas subir unos ${dec((fObj - ctl) / sem)} puntos por semana; más de 3–5 por semana es arriesgado.`);
      o.foco = 'forma';
    } else if (o.tipo === 'volumen') {
      const sp = o.deporte || 'run';
      const desde = parse(o.desde || o.creado || iso(addDays(hoy, -1)));
      const hecho = acts.filter((a) => a.sport === sp && a.d >= desde).reduce((s, a) => s + a.km, 0);
      const meta = +o.km_objetivo;
      const ult4 = acts.filter((a) => a.sport === sp && a.d > addDays(hoy, -28)).reduce((s, a) => s + a.km, 0) / 4;
      o.nums = [['Meta', `${dec(meta, 0)} km`], ['Llevas', `${dec(hecho, 0)} km`], ['Te faltan', `${dec(Math.max(0, meta - hecho), 0)} km`]];
      o.progreso = clamp01(hecho / meta);
      const necesario = sem ? Math.max(0, meta - hecho) / sem : null;
      o.km_semana_necesarios = necesario;
      o.estado = hecho >= meta ? 'conseguido' : necesario == null ? 'en marcha' : estadoPorRitmo(necesario, ult4);
      o.base = `Desde el ${fechaTxt(desde)} en ${ETIQUETA[sp].toLowerCase()}. Últimas 4 semanas: ${dec(ult4)} km/semana.`;
      if (necesario != null && hecho < meta) o.notas.push(`Necesitas ${dec(necesario)} km por semana hasta la fecha.`);
      o.foco = sp === 'run' ? 'base' : 'forma';
    } else {
      o.nums = null; o.progreso = null; o.estado = 'en marcha';
      o.base = o.nota || 'Objetivo personal.';
      o.foco = o.enfoque || 'forma';
    }
    return o;
  }

  // km/semana de pico por distancia de la carrera y nivel (0–4). Maratón: Knopp 2024 (92 planes: 59 / 76 / 133 km);
  // el resto, escalado a partir de ahí (consenso, sin fuente directa). Nunca por debajo de lo que la persona ya corre.
  const PICO_KM = [[5, [15, 25, 35, 55, 80]], [10, [20, 30, 45, 65, 95]], [21.1, [25, 40, 55, 80, 110]], [Infinity, [30, 59, 76, 95, 133]]];
  const DESCARGA = 0.7;  // semana de descarga al ~60–75 % del volumen

  // Plan de km de carrera por semana: parte de lo que corres ahora, sube como mucho lo que permite tu nivel,
  // descarga cada 4 semanas (cada 3 si eres principiante o tienes 50 años o más) y afina las 2 últimas.
  function planKm(acts, objetivos, hoy, cap = {nivel: 0, edad: null}) {
    const real = new Map();
    acts.filter((a) => a.sport === 'run').forEach((a) => { const k = iso(lunes(a.d)); real.set(k, (real.get(k) || 0) + a.km); });
    const carrera = objetivos.filter((o) => ['carrera', 'trail', 'ocr'].includes(o.tipo) && parse(o.dia) > hoy).sort((a, b) => (a.dia < b.dia ? -1 : 1));
    const l0 = lunes(hoy);
    const fin = carrera.length ? lunes(parse(carrera[0].dia)) : addDays(l0, 84);
    const dist = carrera.length ? +carrera[0].distancia_km : 10;
    let ult4 = 0; for (let i = 1; i <= 4; i++) ult4 += real.get(iso(addDays(l0, -7 * i))) || 0;
    const inicio = Math.round(ult4 / 4);
    const pico = Math.max(PICO_KM.find(([d]) => dist <= d)[1][cap.nivel], inicio);
    const ciclo = cap.nivel <= 1 || cap.edad >= 50 ? 3 : 4;
    const otros = new Set(objetivos.filter((o) => ['hyrox', 'triatlon', 'duatlon', 'ciclismo', 'aguas'].includes(o.tipo) && parse(o.dia) < fin).map((o) => iso(lunes(parse(o.dia)))));
    const semanasPlan = Math.max(1, Math.round((fin - l0) / DIA / 7));
    const construir = Math.max(1, semanasPlan - 2);
    const out = [];
    let carga = inicio;  // última semana de carga (las descargas no cuentan para la siguiente subida)
    for (let w = addDays(l0, -7 * 25); w <= fin; w = addDays(w, 7)) {
      let p = null, descarga = false;
      if (w >= l0) {
        const k = Math.round((w - l0) / DIA / 7);
        if (k >= construir) p = carga * (k === construir ? 0.75 : 0.5);
        else if (k % ciclo === ciclo - 1) { p = carga * DESCARGA; descarga = true; }
        else { carga = k === 0 ? Math.min(pico, Math.max(inicio, 1)) : Math.min(pico, subidaMax(carga, cap.nivel)); p = carga; }
        if (otros.has(iso(w))) p *= 0.6;
      }
      out.push({semana: iso(w), km_real: w <= hoy ? (real.get(iso(w)) || 0) : null, km_plan: p == null ? null : Math.round(p), descarga});
    }
    return out;
  }

  const TEXTO = {
    base: ['Base aeróbica', 'Rodajes suaves en Z2, una sesión de series cortas y una tirada larga que crece poco a poco. Fuerza dos veces por semana.'],
    carrera: ['Específico: {n}', 'Tempo a ritmo objetivo en bloques cada vez más largos y tirada larga con los últimos km a ritmo. Sube el volumen sin pasar de un 10 % por semana.'],
    hyrox: ['Específico: {n}', 'Carrera "comprometida": 1 km fuerte y una estación justo después (sled, wall balls, lunges). Simulación completa cada 3–4 semanas.'],
    triatlon: ['Específico: {n}', 'Natación 2–3 veces por semana, bici en exterior 2 veces (una larga) y sesiones combinadas de bici y carrera.'],
    trail: ['Específico: {n}', 'Cuestas, tiradas largas por montaña con desnivel, práctica de bajadas y fuerza de pierna y tobillo.'],
    ocr: ['Específico: {n}', 'Carrera con cambios de ritmo, circuitos de fuerza y agarre (dominadas, cargas, colgarse) y cuestas.'],
    duatlon: ['Específico: {n}', 'Series de carrera, bici con cambios de ritmo y combinados carrera + bici + carrera para practicar las transiciones.'],
    ciclismo: ['Específico: {n}', 'Salidas largas en bici que crecen cada semana, trabajo de subida a ritmo constante y una sesión de intervalos.'],
    aguas: ['Específico: {n}', 'Natación 3 veces por semana (técnica, series y nado continuo largo), orientación y algo de fuerza de espalda y core.'],
    afinar: ['Afinar y competir: {n}', 'Baja el volumen un 40 %, mantén algo de intensidad y descansa los 2 días previos.'],
  };
  function planFases(objetivos, hoy) {
    const fases = [];
    let ini = addDays(hoy, (8 - hoy.getUTCDay()) % 7);
    if (ini < hoy) ini = hoy;
    const fut = objetivos.filter((o) => o.competicion && parse(o.dia) > hoy).sort((a, b) => (a.dia < b.dia ? -1 : 1));
    const otros = objetivos.filter((o) => !o.competicion && (!o.dia || parse(o.dia) > hoy) && o.estado !== 'conseguido');
    const FOCO = {
      peso: ['Fuerza y cardio para perder peso', 'Fuerza 2–3 días para conservar músculo, cardio suave en Z2 que vaya alargándose y una sesión corta de intervalos. Camina a diario.'],
      fuerza: ['Bloque de fuerza', 'Fuerza 3 días con progresión de cargas (sube un poco cada semana mientras mantengas la técnica), cardio suave para la recuperación.'],
      forma: ['Ponerte en forma', 'Constancia por encima de todo: cardio suave, fuerza 2 días y una sesión algo más intensa. Sube la carga poco a poco.'],
      base: ['Base aeróbica', TEXTO.base[1]],
    };
    fut.forEach((o, n) => {
      const dia = parse(o.dia);
      const esp = addDays(dia, -7 * (n === 0 ? 10 : 5));
      if (n === 0 && (esp - ini) / DIA >= 21) { fases.push({tipo: 'base', desde: iso(ini), hasta: iso(addDays(esp, -1)), titulo: TEXTO.base[0], texto: TEXTO.base[1]}); ini = esp; }
      const afinar = addDays(dia, -6);
      if ((afinar - ini) / DIA >= 7) fases.push({tipo: o.tipo, objetivo: o.id, desde: iso(ini), hasta: iso(addDays(afinar, -1)), titulo: TEXTO[o.tipo][0].replace('{n}', o.objetivo), texto: TEXTO[o.tipo][1]});
      fases.push({tipo: 'afinar', objetivo: o.id, desde: iso(afinar > ini ? afinar : ini), hasta: iso(dia), titulo: TEXTO.afinar[0].replace('{n}', o.objetivo), texto: TEXTO.afinar[1]});
      ini = addDays(dia, 2);
      // una semana de recuperación si la siguiente prueba está lo bastante lejos
      const sig = fut[n + 1];
      if (sig && (parse(sig.dia) - dia) / DIA >= 28) {
        fases.push({tipo: 'recuperacion', objetivo: o.id, desde: iso(addDays(dia, 1)), hasta: iso(addDays(dia, 7)), titulo: `Recuperar tras ${o.objetivo}`, texto: 'Una semana suave y corta para asimilar la competición antes del siguiente bloque.'});
        ini = addDays(dia, 8);
      }
    });
    if (!fut.length) {
      const p = otros.slice().sort((a, b) => ((a.dia || '9999') < (b.dia || '9999') ? -1 : 1))[0];
      const fin = p && p.dia ? parse(p.dia) : addDays(hoy, 84);
      if (p) { const [t, x] = FOCO[p.foco] || FOCO.forma; fases.push({tipo: p.foco || 'forma', objetivo: p.id, desde: iso(hoy), hasta: iso(fin), titulo: `${t}: ${p.objetivo}`, texto: x}); }
      else fases.push({tipo: 'mantener', desde: iso(hoy), hasta: iso(fin), titulo: 'Mantener lo que haces', texto: 'Sin objetivos a la vista: tus mismos deportes y tu mismo volumen, sin subir la carga. Añade un objetivo en tu perfil si quieres progresar.'});
    }
    // los objetivos no competitivos se trabajan a la vez que las fases
    if (otros.length) fases.forEach((f) => { const p = otros.filter((o) => o.id !== f.objetivo).map((o) => o.objetivo); if (p.length) f.paralelo = `A la vez: ${p.join(', ')}.`; });
    fases.forEach((f) => { const a = parse(f.desde), b = parse(f.hasta); f.cuando = `${a.getUTCDate()} ${MES[a.getUTCMonth()]} – ${b.getUTCDate()} ${MES[b.getUTCMonth()]} ${b.getUTCFullYear()}`; });
    return fases;
  }

  window.AN = {analizar, capacidad, subidaMax, seriesHevy, deporte, ETIQUETA, ORDEN, MES, iso, parse, addDays, lunes, hoyUTC, fechaTxt, hm, ritmo, riegel, DIA, COMPETICION};
})();
