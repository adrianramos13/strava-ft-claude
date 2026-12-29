/* Pantalla «Cuerpo»: fatiga, estrés, recuperación, zonas cargadas, pulso del último entreno, salud, carga y rendimiento. */
(() => {
  const {iso, addDays, hoyUTC, ETIQUETA, ORDEN, ritmo, riegel, seriesHevy, fechaTxt} = window.AN;
  const {nf} = window.CH;
  const {el, anillo, barras, tarjeta, cifra, como, kpis, zonas, signo, horas, corta} = window.PANEL;
  const K = window.KPI, M = window.MUSCULOS, F = window.FUENTES;
  const $ = (s) => document.querySelector(s);
  const SUENO_IDEAL = 480;
  const enFrase = (n) => (n === 'HRV' ? n : n.toLowerCase());
  let seg = 'hoy';

  // ------------------------------------------------------------ estado de hoy, compartido con Inicio
  function estado() {
    const {ST, R} = window.APP, hoy = hoyUTC(), hay = R && !R.vacio, l = F.lectura(hay ? R.estado : null, ST.salud, hoy);
    return {l, fatiga: hay ? K.fatiga(R.estado) : null, estres: K.estres(l.m, hay ? R.estado : null), carga: hay ? K.ritmoCarga(R.pmc) : null,
      recuperacion: hay ? K.recuperacion(R.acts, R.estado.forma, l.avisos.length, new Date()) : null};
  }
  const cuandoListo = (r) => {
    if (r.horas <= 0) return 'Ya estás recuperado';
    const dias = Math.round((new Date(r.listo).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), h = r.listo.toLocaleTimeString('es-ES', {hour: '2-digit', minute: '2-digit'});
    return `Listo ${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `el ${r.listo.toLocaleDateString('es-ES', {weekday: 'long'})}`} a las ${h}`;
  };
  const nivelRec = (h) => (h <= 12 ? 'ok' : h <= 36 ? 'warn' : 'bad');

  // tarjeta con anillo, frase y barras de 14 días
  function medidor(titulo, m, frase, dias, explicacion, opciones) {
    const caja = el('div', 'anillo'), fila = el('div', 'medidor'), der = el('div');
    anillo(caja, m.puntos, m.nivel, {nombre: titulo, ...opciones});
    der.append(el('b', `is-${m.nivel}`, m.texto), el('p', 'note', frase)); fila.append(caja, der);
    const g = el('div'); if (dias) barras(g, dias);
    return tarjeta(titulo, null, fila, dias && el('span', 'tlabel', 'Últimos 14 días'), dias && g, como(...explicacion));
  }

  function pintarHoy(box) {
    const {ST, R} = window.APP, e = estado(), hay = !R.vacio;
    const dias = Array.from({length: 14}, (_, i) => addDays(hoyUTC(), i - 13)), pmc = new Map(R.pmc.map((r) => [r.dia, r]));
    const out = [];
    if (e.recuperacion) {
      const r = e.recuperacion;
      out.push(medidor('Recuperación', {puntos: Math.min(100, r.horas / 72 * 100), nivel: nivelRec(r.horas), texto: cuandoListo(r)},
        r.horas > 0 ? `Tiempo que falta para otra sesión exigente. Un entreno suave puedes hacerlo antes.${r.ultima ? ` Tu última sesión pedía unas ${r.ultima} h.` : ''}` : 'Puedes afrontar una sesión exigente.', null,
        ['Una sesión igual a tu carga diaria habitual pide 18 h; una el doble de dura, 36 h (máximo 72 h). Lo pendiente de un entreno se suma al siguiente, y cada aviso de sueño, HRV o pulso lo alarga un 15 %.',
          'Es una estimación de la app, no el tiempo de recuperación que marca tu Suunto.'], {txt: r.horas, de: 'horas'}));
    }
    if (e.estres) out.push(medidor('Estrés corporal', e.estres, `Lo que más pesa hoy: ${enFrase(e.estres.partes.slice().sort((a, b) => b.puntos - a.puntos)[0].nombre)}.`,
      dias.map((d) => { const l = F.lectura(null, ST.salud, d), x = K.estres(l.m, pmc.get(iso(d))); return {nombre: corta(iso(d)), v: x && x.puntos}; }),
      [`Combina HRV (35 %), pulso en reposo (25 %), sueño (20 %) y entrenamiento (20 %) comparados con tu media de 28 días. 35 es un día normal. Hoy: ${e.estres.partes.map((p) => `${enFrase(p.nombre)} ${p.puntos}`).join(', ')}.`,
        'Es una estimación propia: intervals.icu no entrega el estrés que mide Suunto.']));
    if (e.fatiga) out.push(medidor('Fatiga', e.fatiga, `Cansancio de los últimos 7 días frente a lo que estás acostumbrado (fatiga ${nf(R.estado.fatiga)}, forma ${nf(R.estado.forma)}).`,
      dias.map((d) => { const x = K.fatiga(pmc.get(iso(d))); return {nombre: corta(iso(d)), v: x && x.puntos}; }),
      ['Compara tu carga de 7 días con la de 6 semanas. 50 es lo que tu cuerpo tolera de forma habitual; más de 62, semana dura; más de 75, demasiado si dura varios días.']));
    if (hay) out.push(tarjetaZonas(R), tarjetaUltimo(R));
    out.push(tarjetaDatos(e, ST));
    box.replaceChildren(...out);
  }

  function tarjetaZonas(R) {
    const z = K.zonasCuerpo(R.acts, new Date());
    if (!z.length) return tarjeta('Zonas del cuerpo más cargadas', null, el('p', 'note', 'Sin entrenos recientes que cargar.'));
    const c = el('div', 'cuerpos'), ul = el('ul', 'mus-carga');
    c.append(...M.dibujar(Object.fromEntries(z.map((x) => [x.zona, x.pct])), 100));
    z.filter((x) => x.pct >= 5).forEach((x) => {
      const li = el('li'), p = el('span', 'pista'), i = el('i'); i.style.width = `${x.pct}%`; p.append(i);
      li.append(el('b', null, M.NOMBRE[x.zona]), p, el('span', 'num', `${x.pct} %`), el('span', 'tnote', x.horas ? `lista en ~${x.horas} h` : 'descansada')); ul.append(li);
    });
    const cargadas = z.filter((x) => x.horas).map((x) => M.NOMBRE[x.zona].toLowerCase());
    const t = tarjeta('Zonas del cuerpo más cargadas', null, el('p', 'note', cargadas.length ? `Dales descanso: ${cargadas.slice(0, 3).join(', ')}.` : 'Ninguna zona está cargada ahora mismo.'), c, ul,
      como('Reparte la carga de cada entreno entre los músculos que usa ese deporte (al correr, sobre todo gemelos y cuádriceps) y la reduce a la mitad cada 36 h. En fuerza cuenta las series si vienen apuntadas; si no, supone un entreno de cuerpo entero.',
        '100 % es lo máximo que has cargado una zona en los últimos 60 días. No mide dolor ni daño muscular: si algo te molesta, haz caso a tu cuerpo.'));
    t.classList.add('c-zonas');
    return t;
  }

  function tarjetaUltimo(R) {
    const a = R.acts.slice().reverse().find((x) => x.fc) || R.acts[R.acts.length - 1];
    const caja = el('div', 'chart'), datos = el('div'), ver = el('button', 'link', 'Ver todo'); ver.dataset.actividad = a.id;
    const t = tarjeta('Pulsaciones del último entreno', ver, el('p', 'note', `${a.nombre || ETIQUETA[a.sport]}, ${corta(iso(a.d))}`), datos, caja);
    t.classList.add('c-pulso');
    window.VISTAS.actividades.pulso(caja, datos, a, R);
    return t;
  }

  const ultimo = (salud, k) => { const v = salud.filter((f) => f.metrica === k); return v.length ? v[v.length - 1] : null; };
  function tarjetaDatos(e, ST) {
    const c = e.carga, desde = iso(addDays(hoyUTC(), -7)), s7 = ST.salud.filter((f) => f.metrica === 'sueno_min' && f.dia > desde);
    const deuda = s7.length ? s7.reduce((t, f) => t + SUENO_IDEAL - f.valor, 0) : null;
    const reciente = (k, n, u, d = 0) => { const f = ultimo(ST.salud, k); return f && {n, v: nf(f.valor, d), u, nota: corta(f.dia)}; };
    const t = tarjeta('Más datos de tu cuerpo', null, kpis([
      c && c.ratio && {n: 'Carga de 7 días frente a lo habitual', v: nf(c.ratio, 2), nota: c.ratio > 1.5 ? 'Subida brusca: afloja' : c.ratio > 1.3 ? 'Algo por encima' : c.ratio < 0.8 ? 'Por debajo de lo habitual' : 'Parecido a lo habitual', nivel: c.ratio > 1.5 ? 'bad' : c.ratio > 1.3 ? 'warn' : 'ok'},
      c && c.monotonia && {n: 'Monotonía', v: nf(c.monotonia, 1), nota: c.monotonia > 2 ? 'Alterna más días suaves y duros' : 'Buena variedad', nivel: c.monotonia > 2 ? 'warn' : 'ok'},
      c && {n: 'Cambio de forma en 7 días', v: signo(c.rampa, 1), nota: c.rampa > 7 ? 'Sube muy rápido' : 'Ritmo asumible', nivel: c.rampa > 7 ? 'warn' : 'ok'},
      c && {n: 'Días de descanso', v: c.descansos, u: 'de 7', nivel: c.descansos ? 'ok' : 'warn', nota: c.descansos ? '' : 'Te vendría bien uno'},
      deuda != null && {n: 'Sueño pendiente (7 noches)', v: deuda > 0 ? horas(deuda) : 'Ninguno', nota: `Frente a 8 h, con ${s7.length} noches`, nivel: deuda > 420 ? 'bad' : deuda > 180 ? 'warn' : 'ok'},
      reciente('vo2max', 'VO₂ máx.', 'ml/kg/min', 1), reciente('fc_dormido', 'Pulso dormido', 'ppm'), reciente('respiracion', 'Respiración', 'rpm', 1), reciente('spo2', 'Oxígeno en sangre', '%'), reciente('peso_kg', 'Peso', 'kg', 1), reciente('grasa_pct', 'Grasa corporal', '%', 1),
    ]));
    t.classList.add('ancha');
    return t;
  }

  // ------------------------------------------------------------ salud: 30 días de cada medida que llegue del reloj
  // las que se acumulan van en barras desde cero; las que varían poco, en puntos con su propia escala
  const EN_BARRAS = ['sueno_min', 'sueno_puntos', 'pasos'];
  const MEDIDAS = [['sueno_min', 'Sueño', horas, ''], ['sueno_puntos', 'Calidad del sueño', nf, '/100'], ['hrv_ms', 'HRV', nf, 'ms'], ['fc_reposo', 'Pulso en reposo', nf, 'ppm'], ['pasos', 'Pasos', nf, 'al día'], ['fc_dormido', 'Pulso dormido', nf, 'ppm'],
    ['vo2max', 'VO₂ máx.', (v) => nf(v, 1), ''], ['respiracion', 'Respiración', (v) => nf(v, 1), 'rpm'], ['spo2', 'Oxígeno en sangre', nf, '%'], ['peso_kg', 'Peso', (v) => nf(v, 1), 'kg']];
  function pintarSalud(box) {
    const {ST} = window.APP, dias = Array.from({length: 30}, (_, i) => iso(addDays(hoyUTC(), i - 29)));
    const out = MEDIDAS.map(([k, nombre, fmt, u]) => {
      const m = new Map(ST.salud.filter((f) => f.metrica === k).map((f) => [f.dia, f.valor])), v = dias.map((d) => m.get(d)).filter(Boolean);
      if (!v.length) return null;
      const med = (x) => x.reduce((s, y) => s + y, 0) / x.length, g = el('div'), v7 = dias.slice(-7).map((d) => m.get(d)).filter(Boolean);
      barras(g, dias.map((d) => ({nombre: corta(d), v: m.get(d) ?? null, txt: m.has(d) ? `${fmt(m.get(d))} ${u}`.trim() : null})), '', !EN_BARRAS.includes(k));
      return tarjeta(nombre, '30 días', cifra(fmt(med(v)), `${u} de media`.trim()), g, el('p', 'note', `${v7.length ? `Últimos 7 días: ${fmt(med(v7))}. ` : ''}Mínimo ${fmt(Math.min(...v))}, máximo ${fmt(Math.max(...v))}.${EN_BARRAS.includes(k) ? '' : ' La línea es tu media.'}`));
    }).filter(Boolean);
    box.replaceChildren(...(out.length ? out : [tarjeta('Sin datos de salud', null, el('p', 'note', 'Conecta tu reloj en Perfil para ver sueño, HRV y pulso en reposo.'))]));
  }

  // ------------------------------------------------------------ carga
  const ESCALA = ['Poca base', 'Recreativo', 'Entrenado', 'Avanzado', 'Élite'];
  function pintarCarga(box) {
    const {R} = window.APP, e = R.estado, z = K.zonasPeriodo(R.acts, hoyUTC(), 28);
    const g1 = el('div', 'chart h-pmc'), g2 = el('div', 'chart h-wk'), ley = el('ul', 'legend'), nivelForma = ESCALA[Math.min(4, Math.max(0, Math.floor(e.forma / 20)))];
    ORDEN.forEach((k, i) => { const li = el('li'); li.append(el('i', `sw${i}`), ETIQUETA[k]); ley.append(li); });
    const resumen = tarjeta('Tu carga', null, kpis([
      {n: 'Forma', v: nf(e.forma), nota: `${nivelForma}. Media de 6 semanas`}, {n: 'Fatiga', v: nf(e.fatiga), nota: 'Media de 7 días'},
      {n: 'Frescura', v: signo(e.frescura), nota: `Estás ${e.estado}`, nivel: e.nivel}, {n: 'Carga de 28 días', v: nf(e.carga4), nota: e.cambio_pct == null ? '' : `${signo(e.cambio_pct)} % frente a los 28 anteriores`}]),
    como('Cada entreno suma puntos según su duración y tu pulso. Forma es la media de 42 días, fatiga la de 7, y frescura es forma menos fatiga. Más de +5: fresco, ideal para competir. Entre −10 y +5: equilibrado. Entre −30 y −10: cargando. Menos de −30 varios días: riesgo de sobrecarga.'));
    const tabla = el('table', 'table'), tb = el('tbody'), th = el('tr');
    ['Deporte', 'Sesiones', 'Horas', 'Km'].forEach((x, i) => th.append(el('th', i ? 'num' : '', x)));
    R.deportes90.forEach((r) => { const tr = el('tr'); [r.deporte, nf(r.sesiones), nf(r.horas, 1), nf(r.km, 1)].forEach((v, i) => tr.append(el('td', i ? 'num' : '', v))); tb.append(tr); });
    const cab = el('thead'); cab.append(th); tabla.append(cab, tb);
    let zonasCard = null;
    if (z) {
      const total = z.seg.reduce((s, x) => s + x, 0) || 1, fcMax = R.meta.fc_max || z.lim[z.lim.length - 1];
      const suave = z.seg.reduce((s, x, i) => s + (z.lim[i] <= fcMax * 0.83 ? x : 0), 0) / total * 100;
      zonasCard = tarjeta('Zonas de pulso', '28 días', zonas(z.seg, K.rangos(z.lim)), el('p', 'note', `${nf(suave)} % del tiempo a pulso suave (menos de ${nf(fcMax * 0.83)} ppm), con ${z.n} entrenos. En resistencia suele recomendarse alrededor del 80 %.`));
    }
    box.replaceChildren(resumen, tarjeta('Forma, fatiga y frescura', '12 meses', g1), tarjeta('Horas por semana', null, ley, g2), ...(zonasCard ? [zonasCard] : []), tarjeta('Últimos 90 días', null, tabla));
    window.CH.pmc(g1, R); window.CH.semanas(g2, R);
  }

  // ------------------------------------------------------------ rendimiento
  function pintarRendimiento(box) {
    const {R} = window.APP, g1 = el('div', 'chart h-sc'), g2 = el('div', 'chart h-sc'), g3 = el('div', 'mult'), out = [];
    if (R.ref10) {
      const f = (d) => window.PANEL.minSeg(riegel(R.ref10.min, R.ref10.km, d) * 60);
      out.push(tarjeta('Lo que podrías correr hoy', 'estimado', kpis([['5 km', 5], ['10 km', 10], ['Media maratón', 21.0975], ['Maratón', 42.195]].map(([n, d]) => ({n, v: f(d), nota: `${ritmo(riegel(R.ref10.min, R.ref10.km, d) / d)}/km`}))),
        el('p', 'note', `A partir de tus ${nf(R.ref10.km, 1)} km del ${fechaTxt(R.ref10.d)} (fórmula de Riegel). Da por hecho que has entrenado la distancia: con poco volumen, la media y la maratón salen optimistas.`)));
    }
    out.push(tarjeta('Ritmo por salida', null, el('p', 'note', 'Cada punto es una carrera (tamaño = km). Arriba es más rápido; la línea es la tendencia.'), g1), tarjeta('Eficiencia aeróbica', null, el('p', 'note', 'Metros por latido: si sube, corres más rápido con el mismo pulso.'), g2));
    const series = R.acts.filter((a) => a.sport === 'strength' && a.d > addDays(hoyUTC(), -28)).flatMap((a) => seriesHevy(a.descripcion)), r = M.repartir(series);
    if (r.total) {
      const c = el('div', 'cuerpos'), ul = el('ul', 'mus-lista'); c.append(...M.dibujar(r.porGrupo));
      Object.entries(r.porGrupo).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => { const li = el('li'); li.append(el('span', null, M.NOMBRE[k]), el('b', null, nf(n))); ul.append(li); });
      out.push(tarjeta('Series de fuerza por músculo', '28 días', cifra(nf(r.total), 'series'), c, ul, r.sinGrupo.length ? el('p', 'note', `No reconozco: ${r.sinGrupo.join(', ')}.`) : null));
    }
    if (R.fuerza.length) out.push(tarjeta('1RM estimado', '6 meses', el('p', 'note', 'Mejor serie de cada sesión, con la fórmula de Epley.'), g3));
    box.replaceChildren(...out);
    window.CH.scatter(g1, R, 'ritmo_min_km', true, (v) => ritmo(v)); window.CH.scatter(g2, R, 'm_por_latido', false, (v) => nf(v, 2)); window.CH.fuerza(g3, R);
  }

  function titular() {
    const {R} = window.APP, e = estado();
    if (seg === 'salud') return ['Tu salud.', 'Últimos 30 días.', []];
    if (!R || R.vacio) return ['Tu cuerpo.', 'Aún sin entrenos.', []];
    if (seg === 'carga') return [`Forma ${nf(R.estado.forma)}.`, `Estás ${R.estado.estado}.`, [`Fatiga ${nf(R.estado.fatiga)}`, `Frescura ${signo(R.estado.frescura)}`]];
    if (seg === 'rendimiento') return ['Tu rendimiento.', 'Carrera y fuerza.', []];
    return [`${cuandoListo(e.recuperacion)}.`, `Fatiga ${e.fatiga.texto.toLowerCase()}.`, [e.estres && `Estrés corporal ${e.estres.puntos}`, e.l.puntos != null && `Preparación ${e.l.puntos}`, e.recuperacion.horas > 0 && `Recuperación ${e.recuperacion.horas} h`]];
  }
  const PINTAR = {hoy: pintarHoy, salud: pintarSalud, carga: pintarCarga, rendimiento: pintarRendimiento};
  function pintar() {
    const {R} = window.APP, box = $('#cuerpo');
    if (!R) return;
    if (R.vacio && seg !== 'salud') { box.replaceChildren(tarjeta('Aún sin entrenos', null, el('p', 'note', 'Conecta tu reloj en Perfil y aquí verás tu fatiga, tu recuperación y tus zonas más cargadas.'))); return; }
    PINTAR[seg](box);
  }
  const abrir = (id) => { seg = Object.keys(PINTAR).includes(id) ? id : 'hoy'; };

  window.VISTAS = {...window.VISTAS, cuerpo: {titular, pintar, abrir, estado, cuandoListo, nivelRec}};
})();
