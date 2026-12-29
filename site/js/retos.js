/* Pantalla «Retos»: tus próximas pruebas, cuenta atrás y calendario con lo que ya has hecho. */
(() => {
  const {iso, parse, hoyUTC, fechaTxt, hm, ritmo, riegel, addDays} = window.AN;
  const {nf} = window.CH;
  const {el, tarjeta, kpis, calendario, corta} = window.PANEL;
  const $ = (s) => document.querySelector(s);
  const TIPO = {carrera: 'Carrera', trail: 'Trail / montaña', ocr: 'Obstáculos', hyrox: 'HYROX', triatlon: 'Triatlón', duatlon: 'Duatlón', ciclismo: 'Ciclismo', aguas: 'Aguas abiertas', senderismo: 'Senderismo', otro: 'Otro'};
  const NOTA = {sprint: 'Distancia sprint', olimpico: 'Distancia olímpica', half: 'Medio Ironman (70.3)', ironman: 'Ironman', estandar: 'Distancia estándar'};
  let elegido = null;

  /** Los objetivos con fecha de la versión anterior pasan a ser retos. */
  const desdeObjetivos = (objetivos) => (objetivos || []).filter((o) => o.dia && TIPO[o.tipo])
    .map((o) => ({id: o.id, tipo: o.tipo, nombre: o.objetivo, dia: o.dia, lugar: '', distancia_km: +o.distancia_km || null, desnivel: +o.desnivel || null, meta_min: o.meta_min || null, nota: o.nota || NOTA[o.distancia] || ''}));

  const faltan = (o) => Math.round((parse(o.dia) - hoyUTC()) / 864e5);
  const ordenados = () => window.APP.ST.retos.slice().sort((a, b) => (a.dia < b.dia ? -1 : 1));
  const proximo = () => ordenados().find((o) => faltan(o) >= 0) || null;
  const cuenta = (n) => (n === 0 ? 'Es hoy' : n === 1 ? 'Es mañana' : n < 0 ? 'Ya pasó' : `Faltan ${nf(n)} días`);

  // cómo llegas: lo que harías hoy en esa distancia y tu salida más larga reciente
  function datos(o) {
    const {R} = window.APP, d = o.distancia_km, ref = R && R.ref10, corre = o.tipo === 'carrera' && d;
    const sport = {carrera: 'run', trail: 'run', ocr: 'run', ciclismo: 'bike', aguas: 'swim', senderismo: 'walk'}[o.tipo];
    const largas = sport && R ? R.acts.filter((a) => a.sport === sport && a.km && a.d > addDays(hoyUTC(), -60)).map((a) => a.km) : [], larga = largas.length ? Math.max(...largas) : null, hoyMin = corre && ref ? riegel(ref.min, ref.km, d) : null;
    return kpis([{n: 'Distancia', v: d ? nf(d, d % 1 ? 1 : 0) : null, u: 'km', nota: o.desnivel ? `+${nf(o.desnivel)} m` : ''}, {n: 'Meta', v: o.meta_min ? hm(o.meta_min) : null, nota: corre && o.meta_min ? `${ritmo(o.meta_min / d)}/km` : ''},
      hoyMin && faltan(o) >= 0 && {n: 'Hoy harías', v: hm(hoyMin), nota: `${ritmo(hoyMin / d)}/km, estimado`, nivel: o.meta_min ? (hoyMin <= o.meta_min ? 'ok' : 'warn') : ''},
      larga && d && faltan(o) >= 0 && {n: 'Tu salida más larga', v: nf(larga, 1), u: 'km', nota: `${nf(larga / d * 100)} % de la prueba (60 días)`}]);
  }
  function tarjetaReto(o, principal) {
    const n = faltan(o), c = tarjeta(o.nombre, TIPO[o.tipo] || 'Reto', el('p', 'note', [fechaTxt(parse(o.dia)), o.lugar].filter(Boolean).join(' · ')));
    c.append(el('p', principal ? 'cifra' : 'reto-dias', cuenta(n)), datos(o)); if (o.nota) c.append(el('p', 'note', o.nota));
    const b = el('div', 'row-btns'), ed = el('button', 'btn small', 'Editar'), x = el('button', 'btn small danger', 'Borrar');
    ed.onclick = () => abrirForm(o);
    x.onclick = async () => { const {APP} = window; if (!(await APP.confirmar('Borrar reto', `¿Borrar «${o.nombre}»?`, 'Borrar'))) return; APP.ST.retos = APP.ST.retos.filter((y) => y.id !== o.id); await APP.guardar('retos'); APP.pintar(); };
    b.append(ed, x); c.append(b);
    if (principal) c.classList.add('c-carrera'); if (n < 0) c.classList.add('past');
    return c;
  }

  function pintarDia() {
    const box = $('#retos-dia'), {ST, R} = window.APP; box.hidden = !elegido;
    if (!elegido) return;
    const hechas = R.acts.filter((a) => iso(a.d) === elegido), ul = el('ul', 'list'), mas = el('button', 'btn small primary', 'Añadir reto este día');
    ul.append(...hechas.map(window.VISTAS.actividades.fila)); mas.onclick = () => abrirForm(null, elegido);
    const pruebas = ST.retos.filter((o) => o.dia === elegido).map((o) => o.nombre);
    box.replaceChildren(...tarjeta(fechaTxt(parse(elegido)), null, pruebas.length ? el('p', 'note', `Reto: ${pruebas.join(', ')}.`) : null, hechas.length ? ul : el('p', 'note', elegido <= iso(hoyUTC()) ? 'Sin entrenos este día.' : 'Nada apuntado.'), elegido >= iso(hoyUTC()) ? mas : null).childNodes);
  }
  function pintar() {
    const {ST, R} = window.APP; if (!R) return;
    const todos = ordenados(), futuros = todos.filter((o) => faltan(o) >= 0), pasados = todos.filter((o) => faltan(o) < 0).reverse();
    calendario($('#cal-mes'), {acts: R.acts, retos: ST.retos, hoy: hoyUTC(), elegido, alElegir: (k) => { elegido = elegido === k ? null : k; pintar(); }});
    pintarDia();
    $('#retos-lista').replaceChildren(...(futuros.length ? futuros.map((o, i) => tarjetaReto(o, !i)) : [tarjeta('Sin retos a la vista', null, el('p', 'note', 'Apunta una carrera, una marcha o lo que te apetezca y verás la cuenta atrás y cómo llegas.'))]));
    $('#retos-pasados').hidden = !pasados.length; $('#retos-pasados div').replaceChildren(...pasados.map((o) => tarjetaReto(o)));
  }

  // ------------------------------------------------------------ formulario
  const num = (id) => { const v = parseFloat(String($(id).value).replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : null; };
  function abrirForm(o, dia) {
    const v = (id, x) => { $(id).value = x == null ? '' : x; };
    v('#o-id', o && o.id); v('#o-tipo', o ? o.tipo : 'carrera'); v('#o-nombre', o && o.nombre); v('#o-dia', o ? o.dia : dia); v('#o-lugar', o && o.lugar);
    v('#o-km', o && o.distancia_km && String(o.distancia_km).replace('.', ',')); v('#o-desnivel', o && o.desnivel); v('#o-h', o && o.meta_min ? Math.floor(o.meta_min / 60) : null); v('#o-m', o && o.meta_min ? o.meta_min % 60 : null); v('#o-nota', o && o.nota);
    $('#reto-form-card').hidden = false; $('#reto-form-card').scrollIntoView({behavior: 'smooth', block: 'center'}); $('#o-nombre').focus({preventScroll: true});
  }
  $('#o-tipo').replaceChildren(...Object.entries(TIPO).map(([k, n]) => { const op = el('option', null, n); op.value = k; return op; }));
  $('#reto-nuevo').addEventListener('click', () => abrirForm(null));
  $('#o-cancelar').addEventListener('click', () => { $('#reto-form-card').hidden = true; });
  $('#f-reto').addEventListener('submit', async (e) => {
    e.preventDefault();
    const {APP} = window, min = (+$('#o-h').value || 0) * 60 + (+$('#o-m').value || 0);
    const o = {id: $('#o-id').value || `o${Date.now()}`, tipo: $('#o-tipo').value, nombre: $('#o-nombre').value.trim(), dia: $('#o-dia').value, lugar: $('#o-lugar').value.trim(), distancia_km: num('#o-km'), desnivel: num('#o-desnivel'), meta_min: min || null, nota: $('#o-nota').value.trim()};
    if (!o.nombre || !o.dia) { APP.toast('Pon al menos el nombre y la fecha.'); return; }
    APP.ST.retos = APP.ST.retos.filter((y) => y.id !== o.id).concat(o);
    await APP.guardar('retos'); $('#reto-form-card').hidden = true; APP.pintar(); APP.toast('Reto guardado');
  });

  window.VISTAS = {...window.VISTAS, retos: {pintar, proximo, faltan, cuenta, desdeObjetivos, titular() {
    const o = proximo(), n = window.APP.ST.retos.filter((x) => faltan(x) >= 0).length;
    return o ? [`${o.nombre}.`, `${cuenta(faltan(o))}.`, [corta(o.dia), o.lugar, n > 1 && `${n} retos en el calendario`]] : ['Tus retos.', '¿Cuál es el próximo?', []];
  }}};
})();
