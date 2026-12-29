/* Paneles del rediseño: anillo, barras, recorrido, calendario y semanas hasta la carrera. Solo dibujan lo que reciben. */
(() => {
  const {iso, parse, addDays, lunes, MES, ETIQUETA, fechaTxt} = window.AN;
  const {nf} = window.CH;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const nodo = (t, at) => { const n = document.createElementNS(NS, t); Object.entries(at).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  const horas = (min) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
  const corta = (s) => fechaTxt(parse(s)).replace(/ \d{4}$/, '');

  function anillo(box, v, nivel) {
    const r = 52, c = 2 * Math.PI * r;
    const s = nodo('svg', {viewBox: '0 0 120 120', role: 'img', 'aria-label': `Preparación ${v} de 100`});
    s.append(nodo('circle', {cx: 60, cy: 60, r, class: 'pista'}), nodo('circle', {cx: 60, cy: 60, r, class: `arco is-${nivel}`, 'stroke-dasharray': `${c * v / 100} ${c}`, transform: 'rotate(-90 60 60)'}));
    const t = el('div', 'anillo-txt'); t.append(el('b', null, String(v)), el('span', null, 'de 100'));
    box.replaceChildren(s, t);
  }

  // filas: [{v, txt, nombre}]; al pasar o tocar una barra se lee su valor debajo. La última es la actual.
  function barras(box, filas, unidad = '') {
    const max = Math.max(1, ...filas.map((f) => f.v || 0));
    const g = el('div', 'barras'), pie = el('p', 'tnote barras-pie');
    const leer = (f) => { pie.textContent = f.v == null ? `${f.nombre}: sin datos` : `${f.nombre}: ${f.txt || `${nf(f.v)}${unidad}`}`; };
    filas.forEach((f, i) => {
      const b = el('button', i === filas.length - 1 ? 'on' : ''); b.type = 'button';
      b.setAttribute('aria-label', f.v == null ? `${f.nombre}: sin datos` : `${f.nombre}: ${f.txt || nf(f.v) + unidad}`);
      const r = el('i'); r.style.height = `${Math.max(f.v ? 4 : 1, (f.v || 0) / max * 100)}%`; b.append(r);
      b.addEventListener('pointerenter', () => leer(f)); b.addEventListener('focus', () => leer(f)); b.addEventListener('click', () => leer(f));
      g.append(b);
    });
    if (filas.length) leer(filas[filas.length - 1]);
    box.replaceChildren(g, pie);
  }

  // recorrido GPS a escala, sin mapa de fondo: así la ubicación no se envía a ningún servidor de mapas
  function ruta(p, W = 48, H = 48, grande = false) {
    const m = grande ? 16 : 2, k = Math.cos(p[0][0] * Math.PI / 180), xs = p.map((q) => q[1] * k), ys = p.map((q) => -q[0]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0;
    const e = Math.min((W - 2 * m) / (dx || 1e-9), (H - 2 * m) / (dy || 1e-9));
    const X = (x) => ((W - dx * e) / 2 + (x - x0) * e).toFixed(1), Y = (y) => ((H - dy * e) / 2 + (y - y0) * e).toFixed(1);
    const s = nodo('svg', {viewBox: `0 0 ${W} ${H}`, class: grande ? 'ruta-grande' : 'ruta', role: 'img', 'aria-label': 'Recorrido GPS'});
    s.append(nodo('polyline', {points: xs.map((x, i) => `${X(x)},${Y(ys[i])}`).join(' ')}));
    if (grande) [[0, 'inicio'], [p.length - 1, 'fin']].forEach(([i, cls]) => s.append(nodo('circle', {cx: X(xs[i]), cy: Y(ys[i]), r: 5, class: cls})));
    return s;
  }

  // ------------------------------------------------------------ calendario del mes
  function planDe(planes, completo, dia) {
    const s = iso(lunes(parse(dia)));
    const plan = planes[s] || (completo ? completo.semanas.find((x) => x.semana === s) : null);
    return plan ? plan.sesiones.filter((x) => x.dia === dia) : [];
  }
  // hecho y planificado de un día; lo planificado desaparece si ya se hizo algo de ese deporte
  function dia(acts, planes, completo, d) {
    const hechas = acts.filter((a) => iso(a.d) === d);
    return {hechas, plan: planDe(planes, completo, d).filter((s) => !hechas.some((a) => a.sport === s.sport || s.sport === 'other'))};
  }
  let desfase = 0, elegido = null;
  function calendario(box, datos) {
    const {acts, planes, completo, hoy} = datos;
    const ini = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + desfase, 1)), fin = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, 0));
    const hoyIso = iso(hoy), repintar = () => calendario(box, datos);
    const delMes = acts.filter((a) => a.d >= ini && a.d <= fin);
    const cab = el('div', 'card-head'), nav = el('div', 'cal-nav');
    const mover = (n, txt, nombre) => { const b = el('button', 'icon-btn', txt); b.type = 'button'; b.setAttribute('aria-label', nombre); b.onclick = () => { desfase += n; elegido = null; repintar(); }; return b; };
    nav.append(mover(-1, '‹', 'Mes anterior'), mover(1, '›', 'Mes siguiente'));
    cab.append(el('h2', null, `${MES[ini.getUTCMonth()]} ${ini.getUTCFullYear()}`), nav);
    const g = el('div', 'cal');
    ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((x) => g.append(el('span', 'cal-dow', x)));
    for (let i = 0; i < (ini.getUTCDay() + 6) % 7; i++) g.append(el('span'));
    for (let d = ini; d <= fin; d = addDays(d, 1)) {
      const k = iso(d), {hechas, plan} = dia(acts, planes, completo, k);
      const b = el('button', `cal-dia${k === hoyIso ? ' hoy' : ''}${k === elegido ? ' sel' : ''}`); b.type = 'button';
      b.setAttribute('aria-label', `${corta(k)}: ${hechas.length} hechos, ${plan.length} planificados`);
      b.append(el('span', 'cal-n', d.getUTCDate()));
      hechas.slice(0, 2).forEach((a) => b.append(el('span', `pill b-${a.sport}`, a.nombre || ETIQUETA[a.sport])));
      plan.slice(0, 2).forEach((s) => b.append(el('span', `pill plan b-${s.sport}${k < hoyIso ? ' no' : ''}`, s.titulo)));
      const min = hechas.reduce((t, a) => t + a.min, 0);
      if (min) b.append(el('span', 'cal-min', `${nf(min)} min`));
      b.onclick = () => { elegido = k; repintar(); };
      g.append(b);
    }
    const det = el('p', 'note'); det.setAttribute('aria-live', 'polite');
    if (elegido) {
      const {hechas, plan} = dia(acts, planes, completo, elegido);
      det.textContent = `${corta(elegido)}: ${[...hechas.map((a) => `${a.nombre || ETIQUETA[a.sport]} (${nf(a.min)} min${a.km ? `, ${nf(a.km, 1)} km` : ''})`),
        ...plan.map((s) => `${elegido < hoyIso ? 'sin hacer' : 'previsto'}: ${s.titulo} (${s.min} min)`)].join(' · ') || 'descanso'}.`;
    } else det.textContent = `${delMes.length} entrenos y ${nf(delMes.reduce((t, a) => t + a.min, 0) / 60, 1)} h este mes. Relleno: hecho; contorno: previsto. Toca un día para ver el detalle.`;
    box.replaceChildren(cab, g, det);
  }

  function semanasHasta(box, plan, actual) {
    const max = Math.max(1, ...plan.semanas.map((s) => s.horas));
    box.replaceChildren(...plan.semanas.map((s) => {
      const c = el('div', `sem${s.semana === actual ? ' on' : ''}${s.competicion ? ' meta' : ''}`);
      const h = el('div', 'sem-b'), i = el('i'); i.style.height = `${Math.max(6, s.horas / max * 100)}%`; h.append(i);
      c.append(el('b', null, `S${s.numero}`), el('span', null, corta(s.semana)), h, el('span', null, `${nf(s.horas, 1)} h`), el('span', null, s.competicion ? 'carrera' : s.descarga ? 'descarga' : s.recuperacion ? 'recup.' : ''));
      return c;
    }));
  }

  window.PANEL = {anillo, barras, ruta, calendario, semanasHasta, dia, horas, corta};
})();
