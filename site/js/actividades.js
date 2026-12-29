/* Pantallas «Actividades» (lista con filtros) y «Actividad» (todo lo que se sabe de un entreno). */
(() => {
  const {iso, ETIQUETA, ORDEN, MES, seriesHevy, ritmo} = window.AN;
  const {nf} = window.CH;
  const {el, tarjeta, como, kpis, zonas, velocidad, signo, duracion, minSeg, ruta, corta} = window.PANEL;
  const K = window.KPI, M = window.MUSCULOS;
  const $ = (s) => document.querySelector(s);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const FUENTE = {strava: 'Strava', suunto: 'Suunto', intervals: 'intervals.icu', archivo: 'archivo', manual: 'a mano'};
  const POR_PAGINA = 40;
  let filtro = '', visibles = POR_PAGINA, abierta = null;

  const nombre = (a) => a.nombre || ETIQUETA[a.sport];
  const cadencia = (a, c = a.cadencia) => (!c ? null : a.sport === 'run' ? {v: nf(c < 120 ? c * 2 : c), u: 'pasos/min'} : {v: nf(c), u: 'rpm'});  // al correr, algunas fuentes cuentan una sola pierna

  // ------------------------------------------------------------ lista
  function fila(a) {
    const li = el('li'), b = el('button', 'act'); b.type = 'button'; b.dataset.actividad = a.id;
    const c = el('span', 'act-body'), t = el('span', 'act-top'), v = velocidad(a.sport, K.velocidad(a)), lugar = window.MAPA.conocido(a);
    t.append(el('b', null, nombre(a)), el('span', 'act-carga', a.km ? `${nf(a.km, 1)} km` : duracion(a.min)));
    c.append(t, el('span', 'act-meta', [corta(iso(a.d)), a.km && duracion(a.min), v && `${v.v} ${v.u}`.replace(' /', '/'), a.fc && `${nf(a.fc)} ppm`, a.km && a.desnivel >= 1 && `+${nf(a.desnivel)} m`, lugar && lugar.split(',')[0]].filter(Boolean).join(' · ')));
    b.append(el('span', `dot sp-${a.sport}`), c); if (a.ruta) b.append(ruta(a.ruta));
    li.append(b);
    return li;
  }
  function pintarLista() {
    const {R} = window.APP, box = $('#actividades');
    if (!R) return;
    const hay = ORDEN.filter((k) => R.acts.some((a) => a.sport === k)), lista = R.acts.filter((a) => !filtro || a.sport === filtro).reverse();
    const chips = el('div', 'seg');
    ['', ...hay].forEach((k) => { const b = el('button', k === filtro ? 'on' : '', k ? ETIQUETA[k] : 'Todas'); b.type = 'button'; b.setAttribute('aria-pressed', k === filtro); b.onclick = () => { filtro = k; visibles = POR_PAGINA; window.APP.pintar(); }; chips.append(b); });
    const grupos = new Map();
    lista.slice(0, visibles).forEach((a) => { const k = iso(a.d).slice(0, 7); grupos.set(k, [...(grupos.get(k) || []), a]); });
    const tarjetas = [...grupos].map(([k, v]) => {
      const mes = lista.filter((a) => iso(a.d).startsWith(k)), t = K.totales(mes), ul = el('ul', 'list'); ul.append(...v.map(fila));
      return tarjeta(`${MES[+k.slice(5) - 1]} ${k.slice(0, 4)}`, [`${t.n} entrenos`, `${nf(t.horas, 1)} h`, t.km && `${nf(t.km)} km`].filter(Boolean).join(' · '), ul);
    });
    const mas = el('button', 'btn', `Ver más (${lista.length - visibles})`); mas.onclick = () => { visibles += POR_PAGINA; pintarLista(); };
    box.replaceChildren(...(hay.length > 1 ? [chips] : []), ...(tarjetas.length ? tarjetas : [tarjeta('Aún sin actividades', null, el('p', 'note', 'Conecta tu reloj en Perfil y llegarán solas.'))]), ...(lista.length > visibles ? [mas] : []));
  }

  // ------------------------------------------------------------ gráfica de pulso, ritmo y altitud
  const suavizar = (v, n) => v.map((_, i) => { const w = v.slice(Math.max(0, i - n), i + n + 1).filter((x) => x != null); return w.length ? w.reduce((s, x) => s + x, 0) / w.length : null; });
  function paneles(a, s, lim) {
    const andando = a.sport === 'run' || a.sport === 'walk', out = [];
    if (s.fc) out.push({nombre: 'Pulso (ppm)', v: s.fc.map((x) => x || null), color: css('--musculo'), fmt: (x) => nf(x), bandas: lim});
    if (s.vel && a.sport !== 'swim' && a.km) {
      const v = suavizar(s.vel, 6).map((x) => (x > 0.6 ? (andando ? 60 / (x * 3.6) : x * 3.6) : null));
      if (v.some((x) => x != null)) out.push({nombre: andando ? 'Ritmo (min/km)' : 'Velocidad (km/h)', v, color: css('--s0'), fmt: andando ? ritmo : (x) => nf(x), invertido: andando});
    }
    if (s.alt) out.push({nombre: 'Altitud (m)', v: s.alt, color: css('--s2'), fmt: (x) => nf(x), relleno: true});
    return out;
  }
  const porQueNo = (a) => (!a.id_api ? 'Este entreno no está en intervals.icu: solo tengo sus datos generales.' : !window.SYNC.conectado() ? 'Conecta tu reloj en Perfil para descargar las pulsaciones.' : 'Este entreno no trae pulsaciones grabadas.');

  // resumen para la pantalla «Cuerpo»; el pulso llega después y solo se pinta si la caja sigue en pantalla
  async function pulso(caja, datos, a, R) {
    caja.replaceChildren(el('p', 'note', 'Cargando pulsaciones…'));
    let d = null, error = null;
    try { d = await window.SYNC.detalle(a); } catch (e) { error = e.message; }
    if (!caja.isConnected) return;
    const s = d && d.serie, lim = K.limites(a, R.meta.fc_max);
    datos.append(kpis([{n: 'Media', v: a.fc && nf(a.fc), u: 'ppm'}, {n: 'Máxima', v: a.fc_max && nf(a.fc_max), u: 'ppm', nota: a.fc_max && R.meta.fc_max ? `${nf(a.fc_max / R.meta.fc_max * 100)} % de tu máxima` : ''}, {n: 'Duración', v: duracion(a.min)},
      {n: 'Bajada en 1 min', v: d && d.extra.hrr, u: 'ppm', nota: 'Cuanto más baja, mejor recuperas'}]));
    if (!s || !s.fc) { caja.replaceChildren(el('p', 'note', error || porQueNo(a))); return; }
    window.CH.serie(caja, s.t, paneles(a, s, lim).slice(0, 1));
    const seg = K.tiempoEnZonas(s, lim); if (seg) caja.after(zonas(seg, K.rangos(lim)));
  }

  // ------------------------------------------------------------ detalle
  /** Frases sencillas sobre el entreno; solo las que se pueden sostener con sus datos. */
  function lectura(a, {seg, lim, fcMax, der, comp, horas}) {
    const out = [];
    if (seg && fcMax) {
      const total = seg.reduce((s, x) => s + x, 0) || 1, fuerte = seg.reduce((s, x, i) => s + ((i ? lim[i - 1] : 0) >= fcMax * 0.78 ? x : 0), 0) / total;
      out.push(fuerte > 0.4 ? `Sesión dura: el ${nf(fuerte * 100)} % del tiempo a pulso alto.` : fuerte > 0.15 ? `Sesión media: el ${nf(fuerte * 100)} % del tiempo a pulso alto.` : 'Sesión suave: casi todo a pulso cómodo, ideal para sumar base sin cansarte.');
    }
    if (comp && comp.mejorQue != null) out.push(`Fuiste más rápido que en el ${comp.mejorQue} % de tus ${comp.n} salidas parecidas de los 6 meses anteriores.`);
    if (comp && comp.eficiencia != null && Math.abs(comp.eficiencia) >= 2) out.push(comp.eficiencia > 0 ? `Avanzaste un ${nf(comp.eficiencia, 1)} % más por latido de lo habitual: buena señal de forma.` : `Avanzaste un ${nf(-comp.eficiencia, 1)} % menos por latido de lo habitual: puede ser calor, cuestas o cansancio.`);
    if (der != null) out.push(der > 5 ? `Tu pulso se fue desviando un ${nf(der, 1)} % en la segunda mitad: faltó base, agua o fresco para ese ritmo.` : `Pulso estable hasta el final (deriva del ${nf(Math.max(0, der), 1)} %): aguantaste bien el ritmo.`);
    out.push(`Pide unas ${nf(horas)} h antes de otra sesión exigente.`);
    return out;
  }

  function resumen(a, d, R, comp) {
    const x = (d && d.extra) || {}, s = d && d.serie, v = velocidad(a.sport, K.velocidad(a)), g = x.gap && ['run', 'walk'].includes(a.sport) ? velocidad(a.sport, x.gap * 3.6) : null, c = cadencia(a), fcMax = R.meta.fc_max;
    const vm = a.km && x.vel_max ? velocidad(a.sport, x.vel_max * 3.6) : null, tramo = (km) => (['run', 'bike'].includes(a.sport) && a.km >= km * 1.05 ? K.mejorTramo(s, km) : null), der = ['run', 'bike', 'walk'].includes(a.sport) ? K.deriva(s) : null;
    const compara = (y, m, fmt) => (comp && m ? `Sueles: ${fmt(m)}` : '');
    return {der, nodo: kpis([
      {n: 'Distancia', v: a.km ? nf(a.km, 2) : null, u: 'km'}, {n: 'Tiempo en marcha', v: minSeg(a.seg_mov), nota: a.seg_total > a.seg_mov * 1.02 ? `Total con paradas: ${minSeg(a.seg_total)}` : compara(a.min, comp && comp.min, duracion)},
      v && {n: `${v.nombre} medi${v.nombre === 'Ritmo' ? 'o' : 'a'}`, v: v.v, u: v.u, nota: compara(1, comp && comp.vel, (y) => { const z = velocidad(a.sport, y); return `${z.v} ${z.u}`; })},
      g && {n: 'Ritmo ajustado al desnivel', v: g.v, u: g.u, nota: 'Equivalente en llano'},
      {n: 'Pulso medio', v: a.fc ? nf(a.fc) : null, u: 'ppm', nota: a.fc && fcMax ? `${nf(a.fc / fcMax * 100)} % de tu máxima` : ''}, {n: 'Pulso máximo', v: a.fc_max ? nf(a.fc_max) : null, u: 'ppm', nota: a.fc_max && fcMax ? `${nf(a.fc_max / fcMax * 100)} % de tu máxima` : ''},
      {n: 'Carga', v: nf(a.carga), u: 'puntos', nota: compara(1, comp && comp.carga, (y) => nf(y))}, {n: 'Recuperación que pide', v: nf(K.horasSesion(a.carga, R.estado.forma)), u: 'h'},
      {n: 'Calorías', v: a.calorias ? nf(a.calorias) : null, u: 'kcal'}, {n: 'Hidratos gastados', v: x.hidratos ? nf(x.hidratos) : null, u: 'g', nota: 'Estimación de intervals.icu'},
      {n: 'Subida', v: a.km && a.desnivel >= 1 ? nf(a.desnivel) : null, u: 'm', nota: x.baja ? `Bajada: ${nf(x.baja)} m` : ''}, {n: 'Altitud máxima', v: x.alt_max != null ? nf(x.alt_max) : null, u: 'm', nota: x.alt_min != null ? `Mínima: ${nf(x.alt_min)} m` : ''},
      c && {n: 'Cadencia', ...c, nota: a.sport === 'run' ? 'Muchos corredores rondan 165–180' : ''}, {n: 'Zancada', v: x.zancada && a.sport === 'run' ? nf(x.zancada, 2) : null, u: 'm'}, {n: 'Potencia media', v: a.potencia ? nf(a.potencia) : null, u: 'W'},
      vm && {n: v.nombre === 'Ritmo' ? 'Ritmo más rápido' : 'Velocidad máxima', v: vm.v, u: vm.u}, {n: 'Kilómetro más rápido', v: tramo(1) && minSeg(tramo(1))}, {n: '5 km más rápidos', v: tramo(5) && minSeg(tramo(5))}, {n: '10 km más rápidos', v: tramo(10) && minSeg(tramo(10))},
      {n: 'Metros por latido', v: a.km && a.fc ? nf(a.metros / a.min / a.fc, 2) : null, nota: comp && comp.eficiencia != null ? `${signo(comp.eficiencia, 1)} % frente a lo habitual` : ''}, {n: 'Deriva del pulso', v: der == null ? null : nf(der, 1), u: '%', nota: 'Menos de 5 %: buena resistencia', nivel: der > 5 ? 'warn' : 'ok'},
      {n: 'Bajada de pulso en 1 min', v: x.hrr, u: 'ppm', nota: 'Cuanto más baja, mejor'}, {n: 'Contacto con el suelo', v: x.contacto ? nf(x.contacto) : null, u: 'ms'}, {n: 'Oscilación vertical', v: x.oscilacion ? nf(x.oscilacion, 1) : null, u: 'mm'},
      {n: 'Temperatura', v: (x.temp_aire ?? x.temp) != null ? nf(x.temp_aire ?? x.temp) : null, u: '°C', nota: [x.temp_aire == null ? 'Medida por el reloj' : x.sensacion != null && `Sensación: ${nf(x.sensacion)} °C`, x.lluvia > 0 && 'con lluvia'].filter(Boolean).join(', ')}, {n: 'Esfuerzo percibido', v: a.rpe, u: 'de 10'},
    ])};
  }

  function tablaParciales(a, s) {
    const cada = a.sport === 'bike' ? 5 : 1, p = ['run', 'walk', 'bike'].includes(a.sport) ? K.parciales(s, cada) : [];
    if (p.length < 2) return null;
    const vel = (x) => x.km / (x.seg / 3600), max = Math.max(...p.map(vel)), t = el('table', 'table'), h = el('tr'), b = el('tbody'), cab = el('thead');
    const {nombre: titulo, u} = velocidad(a.sport, 10);
    ['Km', `${titulo} (${u})`, '', 'Pulso', 'Desnivel'].forEach((x, i) => h.append(el('th', i > 2 ? 'num' : '', x)));
    p.forEach((x) => {
      const tr = el('tr'), barra = el('td', 'barra'), i = el('i'), v = velocidad(a.sport, vel(x)); i.style.width = `${vel(x) / max * 100}%`; barra.append(i);
      tr.append(el('td', null, nf(x.desde + x.km, x.km < cada ? 1 : 0)), el('td', null, v.v), barra, el('td', 'num', x.fc ? nf(x.fc) : '—'), el('td', 'num', x.sube == null ? '—' : signo(x.sube - x.baja))); b.append(tr);
    });
    cab.append(h); t.append(cab, b);
    const w = el('div', 'tablewrap'); w.append(t);
    const c = tarjeta(`Parciales cada ${cada === 1 ? 'kilómetro' : `${cada} km`}`, null, w); c.classList.add('alta');
    return c;
  }

  function tablaSeries(a) {
    const series = seriesHevy(a.descripcion);
    if (!series.length) return null;
    const por = new Map(); series.forEach(([ej, kg, reps]) => por.set(ej, [...(por.get(ej) || []), [kg, reps]]));
    const ul = el('ul', 'list');
    por.forEach((v, ej) => { const li = el('li', 'serie'); li.append(el('b', null, ej), el('span', 'act-meta', v.map(([kg, r]) => (kg ? `${nf(kg, kg % 1 ? 1 : 0)} kg × ${r}` : `× ${r}`)).join('   '))); ul.append(li); });
    return tarjeta('Series', `${series.length}`, ul, el('p', 'note', `Volumen total: ${nf(series.reduce((t, [, kg, r]) => t + kg * r, 0))} kg.`));
  }

  function tarjetaMusculos(a) {
    const m = K.cargaMuscular(a), max = Math.max(...Object.values(m)), c = el('div', 'cuerpos'); c.append(...M.dibujar(m));
    const orden = Object.entries(m).sort((x, y) => y[1] - x[1]).filter(([, v]) => v > max * 0.3).map(([k]) => M.NOMBRE[k].toLowerCase());
    return tarjeta('Músculos trabajados', null, c, el('p', 'note', `Sobre todo ${orden.slice(0, 4).join(', ')}.${a.sport === 'strength' && !seriesHevy(a.descripcion).length ? ' Sin series apuntadas: es un reparto genérico.' : ''}`));
  }

  function pintarCon(box, a, d, estadoTxt) {
    const {R} = window.APP, s = d && d.serie, lim = K.limites(a, R.meta.fc_max), comp = K.comparar(a, R.acts), seg = K.tiempoEnZonas(s, lim) || a.zonas_seg, r = resumen(a, d, R, comp);
    const mapa = el('div', 'mapa grande'), graf = el('div', 'chart'), frases = el('ul', 'frases'), puntos = (d && d.ruta) || a.ruta;
    lectura(a, {seg, lim, fcMax: R.meta.fc_max, der: r.der, comp, horas: K.horasSesion(a.carga, R.estado.forma)}).forEach((t) => frases.append(el('li', null, t)));
    const cajaMapa = puntos && tarjeta('Recorrido', window.MAPA.conocido(a), mapa), evol = s && paneles(a, s, lim);
    if (cajaMapa) cajaMapa.classList.add('c-mapa');
    const cEvol = tarjeta('Evolución', null, evol && evol.length ? el('p', 'note', `Pasa el dedo por la gráfica para ver cada momento${s.lat ? ' y su punto en el mapa' : ''}.`) : el('p', 'note', estadoTxt || porQueNo(a)), graf); cEvol.classList.add('ancha');
    const cDatos = tarjeta('Todos los datos', null, r.nodo); cDatos.classList.add('ancha');
    const origen = tarjeta('Origen', null, el('p', 'note', [`Datos de ${[...new Set(a.fuentes)].map((f) => FUENTE[f] || f).join(' y ')}`, d && d.extra.reloj && `grabado con ${d.extra.reloj}`].filter(Boolean).join(', ') + '.'),
      como('La carga sale de la duración y el pulso (o del Esfuerzo Relativo de Strava, si vino de allí). La recuperación compara esa carga con la que haces normalmente. Las comparaciones usan tus actividades del mismo deporte y distancia parecida.'));
    if (a.origen === 'manual' || a.origen === 'archivo') {
      const x = el('button', 'btn danger', 'Borrar esta actividad');
      x.onclick = async () => { const {APP} = window; if (!(await APP.confirmar('Borrar actividad', `¿Borrar «${nombre(a)}» del ${corta(iso(a.d))}?`, 'Borrar'))) return; APP.ST.acts = APP.ST.acts.filter((y) => y.id !== a.id); await APP.guardar('acts'); APP.ir('actividades'); APP.recalcular(); APP.toast('Actividad borrada'); };
      origen.append(x);
    }
    const zon = seg && lim && tarjeta('Tiempo en cada zona de pulso', null, zonas(seg, K.rangos(lim)));
    box.replaceChildren(...[cajaMapa, tarjeta('En pocas palabras', null, frases), cDatos, cEvol, zon, tablaParciales(a, s), tablaSeries(a), tarjetaMusculos(a), origen].filter(Boolean));
    const marcar = cajaMapa ? window.MAPA.pintar(mapa, puntos) : () => {};
    if (evol && evol.length) window.CH.serie(graf, s.t, evol, (i) => marcar(i == null || !s.lat ? null : [s.lat[i], s.lon[i]]));
  }

  const buscar = (id) => { const {R} = window.APP; return R && R.acts.find((a) => a.id === id || a.id_api === id); };
  let turno = 0;
  /** Se redibuja solo si cambia la actividad, el tema o el ancho: así una sincronización no mueve el mapa que estás mirando. */
  async function pintarActividad() {
    const box = $('#actividad'), a = buscar(abierta), {R} = window.APP;
    if (!R) return;
    if (!a) { box.dataset.id = ''; box.replaceChildren(tarjeta('Actividad no encontrada', null, el('p', 'note', 'Puede que se haya borrado o que aún no se haya sincronizado.'))); return; }
    const marca = [a.id, document.documentElement.dataset.theme || '', matchMedia('(prefers-color-scheme: dark)').matches, box.clientWidth, window.SYNC && window.SYNC.conectado()].join();
    if (box.dataset.id === marca) return;
    box.dataset.id = marca;
    const mio = ++turno;
    pintarCon(box, a, null, 'Cargando pulsaciones…');
    window.MAPA.lugar(a).then((l) => { if (l && mio === turno && box.isConnected) { const c = box.querySelector('.c-mapa .card-head'); if (c && !c.querySelector('.chip')) c.append(el('span', 'chip is-muted', l)); window.APP.titular(); } });
    let d = null, error = null;
    try { d = await window.SYNC.detalle(a); } catch (e) { error = e.message; }
    if (mio === turno) pintarCon(box, a, d, error || undefined);
  }
  const abrir = (id) => { abierta = id; };

  window.VISTAS = {...window.VISTAS,
    actividades: {pintar: pintarLista, fila, pulso, titular() {
      const {R} = window.APP; if (!R || R.vacio) return ['Tus actividades.', 'Aún ninguna.', []];
      const t = K.totales(R.acts.filter((a) => !filtro || a.sport === filtro));
      return [`${nf(t.n)} ${t.n === 1 ? 'actividad' : 'actividades'}.`, t.km >= 1 ? `${nf(t.km)} km.` : `${nf(t.horas)} horas.`, [`${nf(t.horas)} h`, t.desnivel >= 1 && `${nf(t.desnivel)} m de subida`, 'Toca una para ver el detalle']];
    }},
    actividad: {pintar: pintarActividad, abrir, titular() {
      const a = buscar(abierta); if (!a) return ['Actividad.', '', []];
      return [`${nombre(a)}.`, a.km ? `${nf(a.km, 1)} km en ${duracion(a.min)}.` : `${duracion(a.min)}.`, [a.d.toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}), a.fecha.slice(11, 16), ETIQUETA[a.sport], window.MAPA.conocido(a)]];
    }}};
})();
