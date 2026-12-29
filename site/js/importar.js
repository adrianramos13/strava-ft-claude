/* Lectura de datos en el móvil: export de Strava (zip, activities.csv o JSON de la API). */
(() => {
  const MESES = {ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, oct: 10, nov: 11, dic: 12, dec: 12};
  const TIPO = {
    'Carrera': 'Run', 'Run': 'Run', 'Carrera por montaña': 'TrailRun', 'Trail Run': 'TrailRun', 'Carrera virtual': 'VirtualRun', 'Virtual Run': 'VirtualRun',
    'Bicicleta': 'Ride', 'Ride': 'Ride', 'Bicicleta virtual': 'VirtualRide', 'Virtual Ride': 'VirtualRide', 'Bicicleta de montaña': 'MountainBikeRide', 'Mountain Bike Ride': 'MountainBikeRide', 'Gravel Ride': 'GravelRide', 'Bicicleta de gravel': 'GravelRide', 'E-Bike Ride': 'EBikeRide',
    'Natación': 'Swim', 'Swim': 'Swim', 'Entrenamiento con pesas': 'WeightTraining', 'Weight Training': 'WeightTraining',
    'Crossfit': 'Crossfit', 'Entrenamiento': 'Workout', 'Workout': 'Workout', 'HIIT': 'HighIntensityIntervalTraining', 'Entrenamiento de intervalos de alta intensidad': 'HighIntensityIntervalTraining',
    'Caminata': 'Walk', 'Walk': 'Walk', 'Senderismo': 'Hike', 'Hike': 'Hike',
  };

  // CSV con comillas y saltos de línea dentro de campos
  function csv(texto) {
    const filas = []; let fila = [], campo = '', q = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (q) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c;
      } else if (c === '"') q = true;
      else if (c === ',') { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; fila.push(campo); filas.push(fila); fila = []; campo = ''; }
      else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }

  // "4 nov 2026, 20:15:14" o "Nov 4, 2026, 8:15:14 PM"
  function fechaExport(s) {
    const m = String(s).match(/(\d{1,2})\s+([A-Za-zé.]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)?/i)
      || String(s).match(/([A-Za-z.]+)\s+(\d{1,2}),\s+(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)?/i);
    if (!m) return null;
    let [, a, b, y, h, mi, se, ap] = m;
    const [dia, mes] = /^\d/.test(a) ? [a, b] : [b, a];
    let hh = +h; if (ap) { if (/pm/i.test(ap) && hh < 12) hh += 12; if (/am/i.test(ap) && hh === 12) hh = 0; }
    const mm = MESES[mes.toLowerCase().replace('.', '').slice(0, 3)];
    if (!mm) return null;
    // el export de Strava da la hora en UTC: se pasa a la hora local del móvil
    const utc = new Date(Date.UTC(+y, mm - 1, +dia, hh, +mi, +se));
    return new Date(utc.getTime() - utc.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  }
  const num = (x) => { if (x == null || x === '') return null; const v = parseFloat(String(x).replace(',', '.')); return Number.isFinite(v) ? v : null; };

  function actividadesDesdeCsv(texto) {
    const filas = csv(texto.replace(/^﻿/, ''));
    const out = [];
    filas.slice(1).forEach((r) => {
      if (r.length < 40 || !r[0]) return;
      const fecha = fechaExport(r[1]);
      if (!fecha) return;
      out.push({
        id: 's' + r[0], origen: 'strava', fecha, nombre: r[2], tipo: TIPO[r[3]] || r[3], descripcion: r[4] || null,
        seg_total: num(r[15]) || num(r[5]) || 0, seg_mov: num(r[16]) || num(r[15]) || num(r[5]) || 0, metros: num(r[17]) || 0,
        fc_max: num(r[30]), fc: num(r[31]), esfuerzo: num(r[37]), desnivel: num(r[20]) || 0,
      });
    });
    return out;
  }

  // JSON de la API de Strava: una lista (/athlete/activities), {activities: [...]} o una sola actividad (/activities/{id})
  function actividadesDesdeJson(texto) {
    let d;
    try { d = JSON.parse(texto.replace(/^﻿/, '')); } catch (e) { throw new Error('El archivo no es un JSON válido.'); }
    if (d && Array.isArray(d.sets) && d.start_time) return [actividadDesdeHevy(d)];
    const lista = Array.isArray(d) ? d : (d && Array.isArray(d.activities) ? d.activities : (d && d.id != null ? [d] : []));
    return lista.filter((a) => a && a.id != null && (a.start_date_local || a.start_date) && a.moving_time != null).map((a) => ({
      // start_date_local ya es la hora local (Strava le pone una Z engañosa); start_date sí es UTC
      id: 's' + a.id, origen: 'strava',
      fecha: a.start_date_local ? String(a.start_date_local).slice(0, 19)
        : new Date(new Date(a.start_date).getTime() - new Date(a.start_date).getTimezoneOffset() * 60000).toISOString().slice(0, 19),
      nombre: a.name || '', tipo: TIPO[a.sport_type || a.type] || a.sport_type || a.type, descripcion: a.description || null,
      seg_total: num(a.elapsed_time) || num(a.moving_time) || 0, seg_mov: num(a.moving_time) || 0, metros: num(a.distance) || 0,
      fc_max: num(a.max_heartrate), fc: num(a.average_heartrate), esfuerzo: num(a.suffer_score), desnivel: num(a.total_elevation_gain) || 0,
    }));
  }

  // Entreno de fuerza exportado por Hevy (start_time, utc_offset, elapsed_time, sets[]): las series van como texto
  // "Ejercicio" + líneas "Serie 1: 60 kg x 8" para que AN.seriesHevy las lea igual que las que llegan en la descripción de Strava.
  function actividadDesdeHevy(d) {
    const ini = new Date(d.start_time);
    if (isNaN(ini)) throw new Error('El JSON de Hevy no tiene una fecha válida.');
    const bloques = [];
    d.sets.filter((s) => s && s.exercise_type).forEach((s) => {
      const nombre = String(s.exercise_type).toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
      let b = bloques[bloques.length - 1];
      if (!b || b.nombre !== nombre) bloques.push(b = {nombre, series: []});
      b.series.push(`Serie ${b.series.length + 1}: ${num(s.weight) || 0} kg x ${num(s.repetitions) || 0}`);
    });
    const seg = num(d.elapsed_time) || num(d.active_time) || 0;
    return {
      id: 'h' + ini.getTime(), origen: 'archivo', sport: 'strength', tipo: 'WeightTraining',
      fecha: new Date(ini.getTime() + (num(d.utc_offset) || 0) * 1000).toISOString().slice(0, 19),
      nombre: 'Fuerza', descripcion: bloques.map((b) => [b.nombre, ...b.series].join('\n')).join('\n\n') || null,
      seg_total: seg, seg_mov: num(d.active_time) || seg, metros: 0, fc_max: null, fc: null, esfuerzo: null, rpe: null, desnivel: 0,
    };
  }

  async function leerStrava(file) {
    let texto, perfil = null;
    if (/\.json$/i.test(file.name) || file.type.includes('json')) {
      const acts = actividadesDesdeJson(await file.text());
      if (!acts.length) throw new Error('No he encontrado actividades de Strava en el JSON.');
      return {acts, perfil};
    }
    if (/\.zip$/i.test(file.name) || file.type.includes('zip')) {
      const zip = await JSZip.loadAsync(file);
      const entrada = Object.values(zip.files).find((f) => /(^|\/)activities\.csv$/i.test(f.name));
      if (!entrada) throw new Error('El zip no contiene activities.csv. ¿Es el export completo de Strava?');
      texto = await entrada.async('string');
      const prof = Object.values(zip.files).find((f) => /(^|\/)profile\.csv$/i.test(f.name));
      if (prof) { const p = csv(await prof.async('string')); if (p[1]) perfil = {nombre: (p[1][2] || '').trim()}; }
    } else texto = await file.text();
    const acts = actividadesDesdeCsv(texto);
    if (!acts.length) throw new Error('No he encontrado actividades en el archivo.');
    return {acts, perfil};
  }

  window.IMP = {leerStrava, actividadesDesdeCsv, actividadesDesdeJson, actividadDesdeHevy, csv, fechaExport};
})();
