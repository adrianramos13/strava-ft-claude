/* Piezas de pantalla compartidas: anillo, barras, recorrido, indicadores, zonas y calendario. Solo dibujan lo que reciben. */
(() => {
  const {iso, parse, addDays, MES, ETIQUETA, fechaTxt, ritmo} = window.AN;
  const {nf} = window.CH;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const nodo = (t, at) => { const n = document.createElementNS(NS, t); Object.entries(at).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  const horas = (min) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
  const corta = (s) => fechaTxt(parse(s)).replace(/ \d{4}$/, '');

  const signo = (v, d = 0) => { const r = +v.toFixed(d); return (r > 0 ? '+' : r < 0 ? '−' : '') + nf(Math.abs(r), d); };
  const duracion = (min) => (min >= 60 ? horas(min) : `${nf(min)} min`);
  const minSeg = (seg) => { const t = Math.round(seg), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  // ritmo al correr, andar o nadar; velocidad en lo demás
  function velocidad(sport, kmh) {
    if (!kmh) return null;
    if (sport === 'run' || sport === 'walk') return {v: ritmo(60 / kmh), u: '/km', nombre: 'Ritmo'};
    return sport === 'swim' ? {v: ritmo(6 / kmh), u: '/100 m', nombre: 'Ritmo'} : {v: nf(kmh, 1), u: 'km/h', nombre: 'Velocidad'};
  }
  // tarjeta: título, etiqueta opcional y contenido
  function tarjeta(titulo, chip, ...hijos) {
    const c = el('div', 'card'), h = el('div', 'card-head');
    h.append(el('h2', null, titulo)); if (chip) h.append(typeof chip === 'string' ? el('span', 'chip is-muted', chip) : chip);
    c.append(h, ...hijos.filter(Boolean));
    return c;
  }
  const cifra = (v, u) => { const p = el('p', 'cifra', String(v)); if (u) p.append(el('small', null, ` ${u}`)); return p; };
  const como = (...textos) => { const d = el('details', 'how'); d.append(el('summary', null, '¿Cómo se calcula?'), ...textos.map((t) => el('p', null, t))); return d; };
  // datos: [{n: nombre, v: valor, u: unidad, nota, nivel}]; los que no tienen valor no se enseñan
  function kpis(datos) {
    const g = el('dl', 'kpis');
    datos.filter((d) => d && d.v != null && d.v !== '' && d.v !== '—').forEach((d) => {
      const c = el('div', 'kpi'), v = el('dd', d.nivel ? `is-${d.nivel}` : '', String(d.v));
      if (d.u) v.append(el('small', null, ` ${d.u}`));
      c.append(el('dt', null, d.n), v); if (d.nota) c.append(el('dd', 'tnote', d.nota));
      g.append(c);
    });
    return g;
  }
  // tiempo en cada zona de pulso; la intensidad del color sube con la zona
  function zonas(seg, rangos) {
    const total = seg.reduce((s, x) => s + x, 0) || 1, ul = el('ul', 'zonas');
    seg.forEach((x, i) => {
      const li = el('li'), b = el('i'), pct = x / total * 100;
      b.style.width = `${Math.max(pct, 0.5)}%`; b.style.setProperty('--z', `${Math.round(25 + 75 * i / Math.max(1, seg.length - 1))}%`);
      const pista = el('span', 'pista'); pista.append(b);
      li.append(el('b', null, `Z${i + 1}`), el('span', 'tnote', `${rangos[i]} ppm`), pista, el('span', 'num', minSeg(x)), el('span', 'num', `${nf(pct)} %`)); ul.append(li);
    });
    return ul;
  }

  function anillo(box, v, nivel, {de = 'de 100', nombre = 'Preparación', txt = v} = {}) {
    const r = 52, c = 2 * Math.PI * r;
    const s = nodo('svg', {viewBox: '0 0 120 120', role: 'img', 'aria-label': `${nombre}: ${txt} ${de}`});
    s.append(nodo('circle', {cx: 60, cy: 60, r, class: 'pista'}), nodo('circle', {cx: 60, cy: 60, r, class: `arco is-${nivel}`, 'stroke-dasharray': `${c * v / 100} ${c}`, transform: 'rotate(-90 60 60)'}));
    const t = el('div', 'anillo-txt'); t.append(el('b', null, String(txt)), el('span', null, de));
    box.replaceChildren(s, t);
  }

  // filas: [{v, txt, nombre}]; al pasar o tocar una barra se lee su valor debajo. La última es la actual.
  // puntos: para medidas que varían poco (HRV, peso): escala del mínimo al máximo y una línea con la media.
  function barras(box, filas, unidad = '', puntos = false) {
    const v = filas.map((f) => f.v).filter((x) => x != null), max = Math.max(puntos ? -Infinity : 1, ...v), min = Math.min(...v);
    const alto = (x) => (puntos ? (max > min ? 6 + (x - min) / (max - min) * 86 : 50) : Math.max(x ? 4 : 1, (x || 0) / max * 100));
    const g = el('div', `barras${puntos ? ' puntos' : ''}`), pie = el('p', 'tnote barras-pie');
    const leer = (f) => { pie.textContent = f.v == null ? `${f.nombre}: sin datos` : `${f.nombre}: ${f.txt || `${nf(f.v)}${unidad}`}`; };
    filas.forEach((f, i) => {
      const b = el('button', i === filas.length - 1 ? 'on' : ''); b.type = 'button';
      b.setAttribute('aria-label', f.v == null ? `${f.nombre}: sin datos` : `${f.nombre}: ${f.txt || nf(f.v) + unidad}`);
      const r = el('i'); r.style.height = `${alto(f.v)}%`; if (!puntos || f.v != null) b.append(r);
      b.addEventListener('pointerenter', () => leer(f)); b.addEventListener('focus', () => leer(f)); b.addEventListener('click', () => leer(f));
      g.append(b);
    });
    if (puntos && v.length) g.style.setProperty('--media', `${alto(v.reduce((s, x) => s + x, 0) / v.length)}%`);
    if (filas.length) leer(filas[filas.length - 1]);
    box.replaceChildren(g, pie);
  }

  // recorrido GPS a escala, sin mapa de fondo: miniaturas y modo sin conexión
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
  let desfase = 0;
  /** Entrenos hechos (relleno) y retos (contorno con estrella). alElegir(día) al tocar uno. */
  function calendario(box, datos) {
    const {acts, retos, hoy, elegido, alElegir} = datos;
    const ini = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + desfase, 1)), fin = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, 0));
    const hoyIso = iso(hoy), porDia = new Map();
    const delMes = acts.filter((a) => a.d >= ini && a.d <= fin);
    delMes.forEach((a) => porDia.set(iso(a.d), [...(porDia.get(iso(a.d)) || []), a]));
    const cab = el('div', 'card-head'), nav = el('div', 'cal-nav');
    const mover = (n, txt, nombre) => { const b = el('button', 'icon-btn', txt); b.type = 'button'; b.setAttribute('aria-label', nombre); b.onclick = () => { desfase = n ? desfase + n : 0; calendario(box, datos); }; return b; };
    nav.append(mover(-1, '‹', 'Mes anterior'), mover(0, '•', 'Mes actual'), mover(1, '›', 'Mes siguiente'));
    cab.append(el('h2', null, `${MES[ini.getUTCMonth()]} ${ini.getUTCFullYear()}`), nav);
    const g = el('div', 'cal');
    ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((x) => g.append(el('span', 'cal-dow', x)));
    for (let i = 0; i < (ini.getUTCDay() + 6) % 7; i++) g.append(el('span'));
    for (let d = ini; d <= fin; d = addDays(d, 1)) {
      const k = iso(d), hechas = porDia.get(k) || [], pruebas = retos.filter((o) => o.dia === k);
      const b = el('button', `cal-dia${k === hoyIso ? ' hoy' : ''}${k === elegido ? ' sel' : ''}${pruebas.length ? ' reto' : ''}`); b.type = 'button';
      b.setAttribute('aria-label', [corta(k), ...pruebas.map((o) => `reto: ${o.nombre}`), `${hechas.length} entrenos`].join(', '));
      b.append(el('span', 'cal-n', d.getUTCDate()));
      pruebas.forEach((o) => b.append(el('span', 'pill meta', `★ ${o.nombre}`)));
      hechas.slice(0, 2).forEach((a) => b.append(el('span', `pill b-${a.sport}`, a.nombre || ETIQUETA[a.sport])));
      const min = hechas.reduce((t, a) => t + a.min, 0);
      if (min) b.append(el('span', 'cal-min', `${nf(min)} min`));
      b.onclick = () => alElegir(k);
      g.append(b);
    }
    box.replaceChildren(cab, g, el('p', 'note', `${delMes.length} entrenos y ${nf(delMes.reduce((t, a) => t + a.min, 0) / 60, 1)} h este mes. Toca un día para ver qué hiciste o apuntar un reto.`));
  }

  window.PANEL = {el, anillo, barras, ruta, calendario, tarjeta, cifra, como, kpis, zonas, velocidad, signo, duracion, minSeg, horas, corta};
})();
