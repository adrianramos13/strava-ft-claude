/* Pantalla «Alimentación»: hoy, historial, estadísticas y objetivos. Los cálculos están en nutricion.js; la foto y la base
   de datos van por tu puente (Worker). Nada se guarda sin que lo revises: la IA propone, tú confirmas. */
(() => {
  const N = window.NUTRI;
  const {el, anillo, barras, kpis, tarjeta, corta} = window.PANEL;
  const {nf} = window.CH;
  const {iso, hoyUTC, fechaTxt} = window.AN;
  const $ = (s) => document.querySelector(s);
  const APP = () => window.APP;
  const ST = () => APP().ST;
  const SECCIONES = [['hoy', 'Hoy'], ['historial', 'Historial'], ['estadisticas', 'Estadísticas'], ['objetivos', 'Objetivos']];
  const CAMPOS = [['kcal', 'Calorías (kcal)'], ['proteina', 'Proteínas (g)'], ['carbo', 'Carbohidratos (g)'], ['grasa', 'Grasas (g)'], ['fibra', 'Fibra (g)'], ['agua', 'Agua (ml)']];
  const ORIGEN = {usda: 'Base de datos (USDA)', ia: 'Estimado por IA, sin datos', manual: 'Manual'};
  const TAMANO_FOTO = 800, CALIDAD_FOTO = 0.75, CACHE_MAX = 300, ESPERA_ANALISIS_MS = 90000, ESPERA_BUSQUEDA_MS = 20000;
  const DIAS_HISTORIAL = 14, DIAS_MES = 30;

  // estado de la pantalla (no se guarda): sección, día elegido, comida en edición y búsquedas abiertas
  let seccion = 'hoy', dia = null, borrador = null, fotoNueva = null, buscando = null, consulta = '', resultados = null;
  let cargando = false, verDias = DIAS_HISTORIAL, propuesta = null;
  const fotos = new Map();

  // ------------------------------------------------------------ datos y ayudas
  // hijos: elementos o texto; los valores vacíos se omiten
  const con = (tag, cls, ...hijos) => { const n = el(tag, cls); n.append(...hijos.filter((h) => h != null && h !== false)); return n; };
  const cfg = () => ({objetivos: null, diferenciar: false, forzados: {}, cache: {}, puente: '', perfil: {}, ...ST().nutricion});
  const guardarCfg = (cambios) => { ST().nutricion = {...cfg(), ...cambios}; return APP().guardar('nutricion'); };
  const hoy = () => iso(hoyUTC());
  const diaActual = () => dia || hoy();
  const actividades = () => (APP().R ? APP().R.acts : []);
  const f0 = (n) => nf(Math.round(n || 0));
  const f1 = (n) => nf(n || 0, 1);
  const numero = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
  const horaAhora = (d) => (d === hoy() ? new Date().toTimeString().slice(0, 5) : '14:00');
  const franjaNombre = (id) => (N.FRANJAS.find((f) => f.id === id) || {nombre: id}).nombre;
  const porHora = (a, b) => (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0);
  const etiqueta = (texto, control) => con('label', null, texto, control);
  const fila = (...celdas) => con('tr', null, ...celdas);
  const pesoActual = () => {
    const medido = ST().salud.filter((f) => f.metrica === 'peso_kg').pop();
    return ST().perfil.peso_kg || (medido && medido.valor) || cfg().perfil.peso_kg || null;
  };
  const cambiarBorrador = (cambios) => { borrador = {...borrador, ...cambios}; };
  const cambiarAlimento = (id, cambios) => {
    borrador = {...borrador, alimentos: borrador.alimentos.map((a) => (a.id === id ? {...a, ...cambios} : a))};
    APP().pintar();
  };
  const boton = (texto, onclick, clase = 'btn') => { const b = el('button', clase, texto); b.type = 'button'; b.onclick = onclick; return b; };

  // ------------------------------------------------------------ puente (Worker): la clave nunca llega al navegador
  async function puente(cuerpo, ms) {
    const url = cfg().puente;
    if (!url) throw new Error('Falta la dirección de tu puente: ponla en Objetivos.');
    let r;
    try { r = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(ms)}); }
    catch (e) { throw new Error('No he podido conectar con el puente. Revisa la conexión o la dirección.'); }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((json.error && json.error.message) || `El puente ha respondido ${r.status}.`);
    return json;
  }

  // ------------------------------------------------------------ fotos: aparte del resto, en IndexedDB
  const claveFoto = (id) => `foto:${id}`;
  async function fotoDe(id) {
    // si la comida se apuntó en otro dispositivo, la foto se descarga la primera vez que se ve
    if (!fotos.has(id)) { const f = (await APP().DB.get(claveFoto(id))) || (await window.NUBE.foto(id)); if (f) fotos.set(id, f); }
    return fotos.get(id) || null;
  }
  async function guardarFoto(id, f) { await APP().DB.set(claveFoto(id), f); fotos.set(id, f); }
  async function borrarFoto(id) { await APP().DB.del(claveFoto(id)); fotos.delete(id); }
  // la foto se reduce antes de guardarla y de enviarla: menos datos y menos coste, y el análisis va igual de bien
  function reducirFoto(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, TAMANO_FOTO / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', CALIDAD_FOTO));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No puedo leer esa imagen. Prueba con otra foto.')); };
      img.src = url;
    });
  }
  async function copiaFotos() {
    const out = {};
    for (const c of ST().comidas.filter((x) => x.foto)) out[c.id] = await fotoDe(c.id);
    return out;
  }
  async function restaurarFotos(obj) {
    fotos.clear();
    for (const k of await APP().DB.claves()) if (k.startsWith('foto:')) await APP().DB.del(k);
    for (const [id, f] of Object.entries(obj || {})) if (f) await guardarFoto(id, f);
  }

  // ------------------------------------------------------------ navegación y día
  function seccionesNav() {
    const s = con('div', 'seg ancha');
    s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'Sección de alimentación');
    SECCIONES.forEach(([id, nombre]) => {
      const b = boton(nombre, () => { seccion = id; borrador = null; APP().pintar(); }, seccion === id ? 'on' : '');
      b.setAttribute('aria-pressed', seccion === id);
      s.append(b);
    });
    return s;
  }
  function navDia(d) {
    const cab = con('div', 'row-btns nav-dia', el('b', null, d === hoy() ? `Hoy, ${fechaTxt(N.aDate(d))}` : fechaTxt(N.aDate(d))));
    const mover = (n, txt, nombre) => {
      const b = boton(txt, () => { const nuevo = N.sumarDias(d, n); dia = nuevo >= hoy() ? null : nuevo; APP().pintar(); }, 'icon-btn');
      b.setAttribute('aria-label', nombre);
      return b;
    };
    cab.prepend(mover(-1, '‹', 'Día anterior'));
    if (d < hoy()) cab.append(mover(1, '›', 'Día siguiente'));
    if (d !== hoy()) cab.append(boton('Ir a hoy', () => { dia = null; APP().pintar(); }, 'btn small'));
    return tarjeta('Día', null, cab);
  }
  function tipoDiaCard(d) {
    const c = cfg(), forzado = c.forzados[d] || 'auto', s = con('div', 'seg');
    s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'Tipo de día');
    [['auto', 'Automático'], ['entreno', 'Entreno'], ['descanso', 'Descanso']].forEach(([v, n]) => {
      const b = boton(n, () => { const f = {...c.forzados}; if (v === 'auto') delete f[d]; else f[d] = v; guardarCfg({forzados: f}).then(() => APP().pintar()); }, forzado === v ? 'on' : '');
      b.setAttribute('aria-pressed', forzado === v);
      s.append(b);
    });
    const tipo = N.tipoDia(d, actividades(), c.forzados);
    return tarjeta('Tipo de día', tipo, s, el('p', 'note', forzado === 'auto' ? 'Se detecta solo: es día de entreno si tienes una actividad registrada ese día.' : 'Lo has elegido tú para este día.'));
  }

  // ------------------------------------------------------------ hoy
  function registro(d) {
    const manual = boton('Registrar a mano', () => abrirEditor(null, {dia: d}));
    const fila2 = con('div', 'registro-btns', etiquetaArchivo('Hacer foto', true, d), etiquetaArchivo('Subir foto', false, d), manual);
    return tarjeta('Registrar comida', null, fila2, el('p', 'note', 'La foto se analiza con IA y tú revisas cada alimento antes de guardar.'));
  }
  function etiquetaArchivo(texto, camara, d) {
    const l = el('label', `btn file ${camara ? 'primary' : ''}`, texto), inp = el('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.hidden = true;
    if (camara) inp.setAttribute('capture', 'environment');
    inp.onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await fotoElegida(f, d); };
    l.append(inp);
    return l;
  }
  async function fotoElegida(file, d) {
    APP().toast('Preparando la foto…');
    try { abrirEditor(null, {dia: d, foto: await reducirFoto(file)}); } catch (e) { APP().toast(e.message); }
  }
  function progreso(r) {
    const o = r.obj, t = r.total, sobra = t.kcal > o.kcal * 1.1, pendientes = N.pendiente(t, o);
    const anilloBox = el('div', 'anillo'), restos = el('ul', 'prep-datos');
    anillo(anilloBox, Math.min(100, Math.round(t.kcal / o.kcal * 100)), sobra ? 'warn' : 'ok', {de: `de ${f0(o.kcal)} kcal`, nombre: 'Calorías', txt: f0(t.kcal)});
    restos.append(...CAMPOS.map(([m, n]) => filaMeta(m, n, t, o, pendientes)));
    const chip = r.comidas ? (sobra ? 'Por encima' : 'Por ahora') : 'Sin comidas';
    const caja = tarjeta('Calorías', chip, con('div', 'prep', anilloBox, restos));
    caja.classList.add('c-prep');
    return caja;
  }
  function filaMeta(m, nombre, t, o, pendientes) {
    const resto = pendientes[m];
    const txt = resto == null ? 'sin objetivo' : resto > 0 ? `faltan ${f0(resto)} ${N.UNIDAD[m]}` : `+${f0(-resto)} ${N.UNIDAD[m]} de más`;
    const valor = `${f0(t[m])} / ${f0(o[m])} ${N.UNIDAD[m]}`;
    return con('li', null, con('span', null, el('b', null, nombre), el('small', null, txt)), el('span', 'num', valor));
  }
  function barraMeta(m, nombre, t, o) {
    const pct = o[m] > 0 ? Math.min(100, t[m] / o[m] * 100) : 0, nivel = t[m] > o[m] * 1.1 ? 'warn' : pct >= 90 ? 'ok' : '';
    const relleno = el('i', nivel); relleno.style.width = `${pct}%`;
    const barra = con('div', 'meta-barra', relleno);
    return con('div', 'meta-fila', con('div', null, el('b', null, nombre), el('span', 'num', `${f0(t[m])} / ${f0(o[m])} ${N.UNIDAD[m]}`)), barra);
  }
  function progresoMacros(t, o) {
    const macros = [['proteina', 'Proteínas'], ['carbo', 'Carbohidratos'], ['grasa', 'Grasas'], ['fibra', 'Fibra']].filter(([m]) => o[m] > 0);
    return tarjeta('Macros', null, ...macros.map(([m, n]) => barraMeta(m, n, t, o)));
  }
  function aguaCard(d, o, t) {
    const sumar = async (ml) => { ST().agua = [...ST().agua, {id: N.uid(), dia: d, hora: horaAhora(d), ml}]; await APP().guardar('agua'); APP().pintar(); };
    const quitar = async () => {
      const del = ST().agua.filter((a) => a.dia === d).sort(porHora);
      if (!del.length) return APP().toast('No hay agua apuntada este día.');
      const ultimo = del[del.length - 1];
      ST().agua = ST().agua.filter((a) => a.id !== ultimo.id); await APP().guardar('agua'); APP().pintar();
    };
    return tarjeta('Agua', `${f0(t.agua)} / ${f0(o.agua)} ml`, con('div', 'row-btns', boton('+250 ml', () => sumar(250), 'btn small'), boton('+500 ml', () => sumar(500), 'btn small'), boton('Quitar el último', quitar, 'btn small')));
  }
  function sinObjetivos() {
    return tarjeta('Empieza por tus objetivos', null, el('p', 'note', 'Pon tus calorías y macros, o pide una propuesta con tu edad, altura, peso y entrenos. Así sabrás cuánto te falta cada día.'),
      boton('Configurar objetivos', () => { seccion = 'objetivos'; APP().pintar(); }, 'btn primary'));
  }
  function recomendacionesCard(d) {
    const c = cfg(), dias = N.rangoDias(d, 14).map((x) => N.resumenDia(x, ST().comidas, ST().agua, c, actividades()));
    const lista = con('ul', 'frases', ...N.recomendaciones(dias).map((f) => el('li', null, f)));
    return tarjeta('Recomendaciones', 'según tus datos', lista, el('p', 'note', 'Se calculan con tus registros de los últimos 14 días, sin llamadas a la IA.'));
  }
  function comerAhora(r) {
    if (!r.obj) return null;
    const falta = N.pendiente(r.total, r.obj), sug = N.sugerirComida(falta, N.historialAlimentos(ST().comidas));
    if (!sug) return null;
    const lista = con('ul', 'frases', el('li', null, `Te faltan ${f0(sug.faltan)} g de ${sug.macro === 'proteina' ? 'proteína' : 'carbohidratos'}. Lo que ya comes y encaja mejor:`),
      ...sug.alimentos.map((a) => el('li', null, `${a.nombre} (${f1(a.valor)} g por 100 g)`)));
    return tarjeta('Qué comer ahora', null, lista, el('p', 'note', 'Sale de tus propios alimentos y de sus valores en la base de datos. No es un plan.'));
  }
  function comidasDelDia(d) {
    const cs = ST().comidas.filter((c) => c.dia === d).sort(porHora);
    if (!cs.length) return tarjeta('Comidas de este día', null, el('p', 'note', 'Nada apuntado todavía.'));
    return tarjeta('Comidas de este día', `${cs.length}`, ...cs.map((c) => filaComida(c, false)));
  }
  function pintarHoy() {
    const d = diaActual(), r = N.resumenDia(d, ST().comidas, ST().agua, cfg(), actividades());
    const bloques = [navDia(d), tipoDiaCard(d), registro(d)];
    if (r.obj) bloques.push(progreso(r), progresoMacros(r.total, r.obj), aguaCard(d, r.obj, r.total));
    else bloques.push(sinObjetivos());
    bloques.push(recomendacionesCard(d), comerAhora(r), comidasDelDia(d));
    return bloques.filter(Boolean);
  }

  // ------------------------------------------------------------ comidas guardadas (hoy e historial)
  function filaComida(c, detalle) {
    const t = N.totalesComida(c), cab = con('div', 'comida-cab');
    if (c.foto) {
      const m = el('img', 'miniatura'); m.alt = 'Foto de la comida';
      fotoDe(c.id).then((f) => { if (f) m.src = f; else m.remove(); });
      cab.append(m);
    }
    cab.append(con('div', 'comida-txt', el('b', null, `${c.hora} · ${franjaNombre(c.franja)}`), el('small', null, c.alimentos.map((a) => a.nombre).join(', ') || 'Sin alimentos')), el('span', 'num', `${f0(t.kcal)} kcal`));
    return con('div', 'comida', cab, detalle ? desgloseComida(c) : null,
      con('div', 'row-btns', boton('Editar', () => abrirEditor(c), 'btn small'), boton('Eliminar', () => eliminarComida(c), 'btn small danger')));
  }
  function desgloseComida(c) {
    return con('ul', 'list', ...c.alimentos.map((a) => {
      const x = N.aporte(a);
      return con('li', 'record', el('span', null, `${a.nombre}${a.grupo ? ` (de ${a.grupo})` : ''}`),
        el('span', 'num', `${a.gramos} g · ${f0(x.kcal)} kcal · P ${f1(x.proteina)} · C ${f1(x.carbo)} · G ${f1(x.grasa)}`));
    }));
  }
  async function eliminarComida(c) {
    if (!(await APP().confirmar('Eliminar comida', `¿Eliminar esta comida${c.foto ? ' y su foto' : ''}?`, 'Eliminar'))) return;
    ST().comidas = ST().comidas.filter((x) => x.id !== c.id);
    if (c.foto) await borrarFoto(c.id);
    if (borrador && borrador.id === c.id) borrador = null;
    await APP().guardar('comidas');
    APP().toast('Comida eliminada'); APP().pintar();
  }

  // ------------------------------------------------------------ historial
  function diaHistorial(d) {
    const cs = ST().comidas.filter((c) => c.dia === d), t = N.sumar(cs.map(N.totalesComida));
    const caja = tarjeta(fechaTxt(N.aDate(d)), `${f0(t.kcal)} kcal`);
    N.FRANJAS.forEach((f) => {
      const de = cs.filter((c) => c.franja === f.id).sort(porHora);
      if (de.length) caja.append(el('p', 'tlabel', f.nombre), ...de.map((c) => filaComida(c, true)));
    });
    caja.append(el('p', 'note', `Total: ${f0(t.kcal)} kcal · P ${f1(t.proteina)} g · C ${f1(t.carbo)} g · G ${f1(t.grasa)} g · F ${f1(t.fibra)} g`));
    return caja;
  }
  function pintarHistorial() {
    const dias = [...new Set(ST().comidas.map((c) => c.dia))].sort().reverse();
    const fecha = el('input'); fecha.type = 'date'; fecha.max = hoy(); fecha.setAttribute('aria-label', 'Ver un día concreto');
    fecha.onchange = () => { if (fecha.value) { dia = fecha.value >= hoy() ? null : fecha.value; seccion = 'hoy'; APP().pintar(); } };
    const intro = tarjeta('Historial', null, el('p', 'note', 'Tus comidas por días y franjas. Puedes corregir cualquiera o eliminarla.'), etiqueta('Ver un día concreto', fecha));
    if (!dias.length) return [intro, tarjeta('Sin comidas', null, el('p', 'note', 'Aún no has registrado ninguna comida.'))];
    const bloques = dias.slice(0, verDias).map(diaHistorial);
    if (dias.length > verDias) bloques.push(boton('Ver días anteriores', () => { verDias += DIAS_HISTORIAL; APP().pintar(); }));
    return [intro, ...bloques];
  }

  // ------------------------------------------------------------ estadísticas
  function graficaDias(resumenes) {
    const caja = con('div', 'chart');
    barras(caja, resumenes.map((r) => ({nombre: corta(r.dia), v: r.comidas ? r.total.kcal : null, txt: r.comidas ? `${f0(r.total.kcal)} kcal` : 'sin registrar'})));
    return caja;
  }
  function tablaEnvuelta(cabecera, filas) {
    const tabla = con('table', 'table', con('thead', null, fila(...cabecera.map((h) => el('th', null, h)))), con('tbody', null, ...filas));
    return con('div', 'tablewrap', tabla);
  }
  function tablaDias(resumenes) {
    const celda = (texto, i) => el(i ? 'td' : 'th', i ? 'num' : null, texto);
    const filas = resumenes.map((r) => {
      const v = r.comidas ? r.total : null;
      return fila(...[corta(r.dia), v ? f0(v.kcal) : '—', v ? f0(v.proteina) : '—', v ? f0(v.carbo) : '—', v ? f0(v.grasa) : '—', v ? f0(v.fibra) : '—', r.puntuacion == null ? '—' : `${r.puntuacion} %`].map(celda));
    });
    return tablaEnvuelta(['Día', 'kcal', 'P g', 'C g', 'G g', 'F g', 'Cumpl.'], filas);
  }
  function resumenesDe(dias) {
    const c = cfg(), acts = actividades();
    return dias.map((d) => N.resumenDia(d, ST().comidas, ST().agua, c, acts));
  }
  function medidasCard(titulo, nota, m, extra) {
    if (!m) return tarjeta(titulo, null, el('p', 'note', 'Sin días registrados en este periodo.'));
    const datos = [['kcal', 'Calorías', f0, 'kcal'], ['proteina', 'Proteínas', f1, 'g'], ['carbo', 'Carbohidratos', f1, 'g'], ['grasa', 'Grasas', f1, 'g'], ['fibra', 'Fibra', f1, 'g'], ['agua', 'Agua', f0, 'ml']];
    return tarjeta(titulo, `${m.dias} días con registro`, kpis(datos.map(([k, n, f, u]) => ({n, v: f(m[k]), u: `${u} / día`}))), ...extra, el('p', 'note', nota));
  }
  function semanaCard(hoyD) {
    const lunes = N.lunesDe(hoyD), dias = Array.from({length: 7}, (_, i) => N.sumarDias(lunes, i)), rs = resumenesDe(dias);
    const con1 = rs.filter((r) => r.comidas), alcanzados = con1.filter((r) => r.alcanzado).length;
    const mejor = rs.filter((r) => r.puntuacion != null).sort((a, b) => b.puntuacion - a.puntuacion)[0];
    const resumen = el('p', 'note', `Objetivo alcanzado en ${alcanzados} de ${con1.length} días registrados${mejor ? ` · mejor día: ${corta(mejor.dia)} (${mejor.puntuacion} %)` : ''}.`);
    return medidasCard('Esta semana', 'Medias solo de los días con comidas apuntadas. «Alcanzado» = calorías entre el 90 y el 110 % y al menos el 95 % de la proteína.', N.medias(rs), [resumen, graficaDias(rs), tablaDias(rs)]);
  }
  function mesCard(hoyD) {
    const rs = resumenesDe(N.rangoDias(hoyD, DIAS_MES)), con1 = rs.filter((r) => r.comidas);
    const consistencia = Math.round(con1.length / DIAS_MES * 100), alcanzados = con1.filter((r) => r.alcanzado).length;
    const resumen = el('p', 'note', `Consistencia: ${consistencia} % (${con1.length} de ${DIAS_MES} días). Objetivo alcanzado en ${alcanzados}.`);
    return medidasCard('Último mes', 'Los últimos 30 días, sin contar los que no registraste.', N.medias(rs), [resumen, graficaDias(rs)]);
  }
  function comparativaSemanas(hoyD) {
    const filas = [0, 1, 2, 3, 4].map((i) => {
      const lunes = N.sumarDias(N.lunesDe(hoyD), -7 * i), m = N.medias(resumenesDe(Array.from({length: 7}, (_, k) => N.sumarDias(lunes, k))));
      const celdas = [`Semana del ${corta(lunes)}`, m ? m.dias : '—', m ? f0(m.kcal) : '—', m ? f0(m.proteina) : '—', m ? f0(m.carbo) : '—', m ? f0(m.grasa) : '—'];
      return fila(...celdas.map((x, k) => el(k ? 'td' : 'th', k ? 'num' : null, String(x))));
    });
    return tarjeta('Comparación entre semanas', null, tablaEnvuelta(['Semana', 'Días', 'kcal/día', 'P g/día', 'C g/día', 'G g/día'], filas));
  }
  function pintarEstadisticas() {
    const h = hoy();
    return [semanaCard(h), mesCard(h), comparativaSemanas(h), recomendacionesCard(h)];
  }

  // ------------------------------------------------------------ objetivos
  function campoObjetivo(grupo, m, valor) {
    const inp = el('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.dataset.grupo = grupo; inp.dataset.m = m; inp.value = valor == null ? '' : String(valor);
    return etiqueta(CAMPOS.find(([k]) => k === m)[1], inp);
  }
  function formObjetivos() {
    const c = cfg(), o = c.objetivos || {entreno: {}, descanso: {}};
    const bloque = (nombre, grupo, valores) => con('div', 'stack', el('p', 'tlabel', nombre), con('div', 'row2 campos', ...CAMPOS.map(([m]) => campoObjetivo(grupo, m, valores[m]))));
    const bEntreno = bloque('Día de entreno', 'entreno', o.entreno), bDescanso = bloque('Día de descanso', 'descanso', o.descanso);
    bDescanso.hidden = !c.diferenciar;
    const check = el('input'); check.type = 'checkbox'; check.checked = c.diferenciar;
    check.onchange = () => { bDescanso.hidden = !check.checked; };
    const guardar = el('button', 'btn primary', 'Guardar objetivos'); guardar.type = 'submit';
    const form = con('form', 'form', con('label', 'check', check, ' Diferenciar día de entreno y de descanso'), bEntreno, bDescanso,
      el('p', 'note', 'Puedes cambiarlos cuando quieras. Sin objetivos no se puede calcular lo que te falta.'), guardar);
    form.onsubmit = (e) => { e.preventDefault(); guardarObjetivosForm(form, check.checked); };
    return tarjeta('Mis objetivos diarios', c.objetivos ? 'configurados' : 'sin configurar', form);
  }
  const leerObjetivos = (form, grupo) => Object.fromEntries(CAMPOS.map(([m]) => [m, numero(form.querySelector(`[data-grupo="${grupo}"][data-m="${m}"]`).value)]));
  async function guardarObjetivosForm(form, diferenciar) {
    const entreno = leerObjetivos(form, 'entreno'), descanso = diferenciar ? leerObjetivos(form, 'descanso') : entreno;
    if (!(entreno.kcal > 0)) return APP().toast('Pon tus calorías objetivo (mayor que cero).');
    const malos = CAMPOS.filter(([m]) => entreno[m] == null || descanso[m] == null).map(([, n]) => n);
    if (malos.length) return APP().toast(`Revisa: ${malos.join(', ')}. Solo números positivos.`);
    await guardarCfg({objetivos: {entreno, descanso}, diferenciar});
    APP().toast('Objetivos guardados'); APP().pintar();
  }
  function opciones(sel, lista, valor) {
    lista.forEach(([v, n]) => { const op = el('option', null, n); op.value = v; sel.append(op); });
    sel.value = valor;
    return sel;
  }
  function sugerenciaCard() {
    const c = cfg(), p = ST().perfil, edad = N.edadDesde(p.fecha_nacimiento, hoy());
    const sexo = opciones(el('select'), [['', 'Elige'], ['h', 'Hombre'], ['m', 'Mujer'], ['o', 'Otro o prefiero no decir']], c.perfil.sexo || '');
    const altura = el('input'), peso = el('input');
    altura.type = 'text'; altura.inputMode = 'numeric'; altura.value = p.altura_cm || c.perfil.altura_cm || '';
    peso.type = 'text'; peso.inputMode = 'decimal'; peso.value = pesoActual() ? String(pesoActual()).replace('.', ',') : (c.perfil.peso_kg || '');
    const nivel = opciones(el('select'), [['auto', 'Automático, según mis entrenos'], ['sedentario', 'Sedentario'], ['ligero', 'Ligero'], ['moderado', 'Moderado'], ['alto', 'Alto']], c.perfil.nivel || 'auto');
    const objetivo = opciones(el('select'), [['perder', 'Perder grasa'], ['mantener', 'Mantener el peso'], ['ganar', 'Ganar masa muscular']], c.perfil.objetivo || 'mantener');
    const calcular = el('button', 'btn primary', 'Calcular propuesta'); calcular.type = 'submit';
    const form = con('form', 'form',
      el('p', 'note', edad != null ? `Edad: ${edad} años (de tu fecha de nacimiento en Perfil).` : 'Pon tu fecha de nacimiento en Perfil para calcular la edad.'),
      etiqueta('Sexo', sexo), etiqueta('Altura (cm)', altura), etiqueta('Peso (kg)', peso), etiqueta('Nivel de actividad', nivel), etiqueta('Objetivo', objetivo), calcular);
    form.onsubmit = (e) => { e.preventDefault(); calcularPropuesta({sexo: sexo.value, altura: altura.value, peso: peso.value, nivel: nivel.value, objetivo: objetivo.value}, edad); };
    return tarjeta('Proponer objetivos', null, el('p', 'note', 'Calcula tu gasto basal (Mifflin-St Jeor), lo multiplica por tu actividad diaria y suma la energía de tus entrenos recientes. Es orientativo, no sustituye a un nutricionista.'),
      form, propuesta ? resultadoPropuesta(propuesta) : null);
  }
  async function calcularPropuesta(v, edad) {
    const p = {sexo: v.sexo, edad, altura_cm: numero(v.altura), peso_kg: numero(v.peso), nivel: v.nivel, objetivo: v.objetivo};
    await guardarCfg({perfil: {sexo: v.sexo, altura_cm: p.altura_cm, peso_kg: p.peso_kg, nivel: v.nivel, objetivo: v.objetivo}});
    const r = N.sugerir(p, actividades(), hoy());
    propuesta = r.error ? {error: r.error} : r;
    APP().pintar();
  }
  function resultadoPropuesta(r) {
    if (r.error) return el('p', 'callout', r.error);
    const filas = [['kcal', 'Calorías'], ['proteina', 'Proteínas (g)'], ['carbo', 'Carbohidratos (g)'], ['grasa', 'Grasas (g)'], ['fibra', 'Fibra (g)'], ['agua', 'Agua (ml)']]
      .map(([m, n]) => fila(el('th', null, n), el('td', 'num', f0(r.objetivos.entreno[m])), el('td', 'num', f0(r.objetivos.descanso[m]))));
    const info = el('p', 'note', `Nivel de actividad: ${r.nivel} (${f1(r.horas)} h de entreno a la semana en tus últimos 28 días).${r.sesion ? ` Una sesión media te cuesta unas ${f0(r.sesion)} kcal.` : ''}`);
    const usar = boton('Guardar como mis objetivos', () => guardarCfg({objetivos: r.objetivos, diferenciar: true}).then(() => { propuesta = null; APP().toast('Objetivos guardados'); APP().pintar(); }), 'btn primary');
    return con('div', 'stack', tablaEnvuelta(['', 'Entreno', 'Descanso'], filas), info, ...r.notas.map((n) => el('p', 'note', n)), usar);
  }
  function puenteCard() {
    const input = el('input'); input.type = 'url'; input.placeholder = 'https://entreno-asistente.tu-usuario.workers.dev'; input.value = cfg().puente;
    input.setAttribute('aria-label', 'Dirección del puente');
    const probar = boton('Probar conexión', async () => {
      try {
        const r = await puente({tipo: 'buscar', consulta: 'banana'}, ESPERA_BUSQUEDA_MS);
        APP().toast(r.candidatos.length ? 'Conexión correcta: el puente y la base de datos responden.' : 'El puente responde, pero la base de datos no devuelve resultados.');
      } catch (e) { APP().toast(e.message); }
    });
    return tarjeta('Puente de fotos y base de datos', null, el('p', 'note', 'Es la dirección de tu Worker de Cloudflare (la que muestra «wrangler deploy»). No es una clave: las claves están solo en el Worker.'),
      etiqueta('Dirección', input), con('div', 'row-btns', boton('Guardar dirección', () => guardarCfg({puente: input.value.trim()}).then(() => APP().toast('Dirección guardada'))), probar));
  }
  function privacidadCard() {
    return tarjeta('Privacidad', null, el('p', 'note', 'Tus comidas y tus fotos se guardan en este dispositivo y, si conectas «Mis dispositivos», en tu repositorio privado de GitHub. A la IA una foto solo va cuando pulsas «Analizar foto con IA»: pasa por el puente, que la envía a Gemini. El nombre de cada alimento se consulta en USDA FoodData Central para sacar sus valores. Ningún dato personal va a esos servicios.'));
  }
  function pintarObjetivos() {
    return [formObjetivos(), sugerenciaCard(), puenteCard(), privacidadCard()];
  }

  // ------------------------------------------------------------ editor: revisar, corregir y guardar
  function abrirEditor(comida, {dia: d = diaActual(), foto = null} = {}) {
    fotoNueva = foto;
    const h = horaAhora(d);
    borrador = comida ? structuredClone(comida) : {id: N.uid(), dia: d, hora: h, franja: N.franjaPara(h), alimentos: [], foto: !!foto, analizada: false, creado: new Date().toISOString(), editado: null};
    buscando = null; resultados = null; consulta = '';
    APP().pintar();
    window.scrollTo(0, 0);
  }
  function pintarEditor() {
    const b = borrador, nueva = !ST().comidas.some((c) => c.id === b.id);
    const volver = boton('‹ Cancelar', () => { borrador = null; fotoNueva = null; APP().pintar(); }, 'link');
    const añadir = boton('Añadir alimento', () => { const nuevo = N.nuevoAlimento({nombre: '', gramos: 100}); borrador = {...borrador, alimentos: [...borrador.alimentos, nuevo]}; buscando = nuevo.id; consulta = ''; resultados = null; APP().pintar(); });
    const finales = con('div', 'row-btns', boton('Guardar comida', guardarBorrador, 'btn primary'),
      nueva ? null : boton('Eliminar comida', () => eliminarComida(ST().comidas.find((c) => c.id === b.id)), 'btn danger'));
    return [con('div', 'card-head', el('h2', null, nueva ? 'Nueva comida' : 'Editar comida'), volver), fotoCard(), datosComida(), ...alimentosLista(), añadir, totalesCard(), finales].filter(Boolean);
  }
  function fotoCard() {
    if (!borrador.foto) return null;
    const img = el('img', 'foto-comida'); img.alt = 'Foto de la comida';
    if (fotoNueva) img.src = fotoNueva; else fotoDe(borrador.id).then((f) => { if (f) img.src = f; });
    const analizar = boton(cargando ? 'Analizando…' : 'Analizar foto con IA', analizarBorrador, 'btn primary');
    analizar.disabled = cargando;
    const quitar = boton('Quitar foto', () => { fotoNueva = null; cambiarBorrador({foto: false}); APP().pintar(); }, 'btn small danger');
    return tarjeta('Foto', borrador.analizada ? 'analizada' : null, img,
      borrador.analizada ? null : analizar, borrador.analizada ? null : el('p', 'note', 'Tarda unos segundos. Después revisas cada alimento: la IA propone, tú decides.'), quitar);
  }
  async function analizarBorrador() {
    const f = fotoNueva || await fotoDe(borrador.id);
    if (!f) return APP().toast('No encuentro la foto.');
    cargando = true; APP().pintar();
    try {
      const r = await puente({tipo: 'analizar', imagen: f}, ESPERA_ANALISIS_MS);
      const items = N.desdeAnalisis(r.alimentos || []);
      borrador = {...borrador, alimentos: items, analizada: true};
      const msg = items.length ? `He identificado ${items.length} alimentos. Revísalos antes de guardar.` : 'No he visto comida en la foto. Añádela a mano.';
      APP().toast(r.aviso ? `${msg} ${r.aviso}` : msg);
    } catch (e) { APP().toast(e.message); }
    finally { cargando = false; APP().pintar(); }
  }
  function datosComida() {
    const fecha = el('input'), hora = el('input'), franja = el('select');
    fecha.type = 'date'; fecha.max = hoy(); fecha.value = borrador.dia; fecha.setAttribute('aria-label', 'Fecha');
    hora.type = 'time'; hora.value = borrador.hora; hora.setAttribute('aria-label', 'Hora');
    opciones(franja, N.FRANJAS.map((f) => [f.id, f.nombre]), borrador.franja);
    fecha.onchange = () => cambiarBorrador({dia: fecha.value || borrador.dia});
    hora.onchange = () => cambiarBorrador({hora: hora.value || borrador.hora});
    franja.onchange = () => cambiarBorrador({franja: franja.value});
    return con('div', 'card', con('div', 'row2', etiqueta('Fecha', fecha), etiqueta('Hora', hora)), etiqueta('Franja', franja));
  }
  function alimentosLista() {
    if (!borrador.alimentos.length) return [el('p', 'note', 'Aún no hay alimentos. Analiza la foto o añádelos a mano.')];
    return borrador.alimentos.map(filaAlimento);
  }
  function filaAlimento(a) {
    const x = N.aporte(a), nombre = el('input'), gramos = el('input');
    nombre.type = 'text'; nombre.value = a.nombre; nombre.setAttribute('aria-label', 'Nombre del alimento');
    gramos.type = 'text'; gramos.inputMode = 'decimal'; gramos.value = String(a.gramos); gramos.setAttribute('aria-label', 'Gramos');
    nombre.onchange = () => cambiarAlimento(a.id, {nombre: nombre.value.trim()});
    gramos.onchange = () => { const g = numero(gramos.value); if (g) cambiarAlimento(a.id, {gramos: g}); else APP().toast('Los gramos tienen que ser un número mayor que cero.'); };
    const quitar = boton('×', () => { borrador = {...borrador, alimentos: borrador.alimentos.filter((y) => y.id !== a.id)}; APP().pintar(); }, 'icon-btn');
    quitar.setAttribute('aria-label', `Quitar ${a.nombre || 'alimento'}`);
    const datos = el('p', 'tnote', `${f0(x.kcal)} kcal · P ${f1(x.proteina)} g · C ${f1(x.carbo)} g · G ${f1(x.grasa)} g · F ${a.per100 && a.per100.fibra != null ? `${f1(x.fibra)} g` : 'sin dato'}`);
    const origen = el('span', `chip ${a.fuente === 'usda' ? 'is-ok' : 'is-muted'}`, `${ORIGEN[a.fuente] || a.fuente}${a.grupo ? ` · de ${a.grupo}` : ''}${a.confianza ? ` · confianza ${a.confianza}` : ''}`);
    return con('div', 'alimento', con('div', 'alimento-linea', nombre, gramos, quitar), origen, datos,
      a.per100 ? null : el('p', 'callout', 'Sin valores. Busca el alimento en la base de datos o escribe los valores de esta cantidad.'),
      a.candidatos && a.candidatos.length > 1 ? otrasOpciones(a) : null,
      buscando === a.id ? buscador(a) : null,
      boton(buscando === a.id ? 'Cerrar búsqueda' : 'Buscar en la base de datos', () => { buscando = buscando === a.id ? null : a.id; consulta = a.nombre; resultados = null; APP().pintar(); }, 'btn small'),
      valores(a, x));
  }
  function otrasOpciones(a) {
    const actual = a.candidatos.findIndex((c) => a.ref && c.fdcId === a.ref.fdcId);
    const sel = opciones(el('select'), a.candidatos.map((c, i) => [String(i), `${c.descripcion} · ${f0(c.per100.kcal)} kcal/100 g`]), String(actual < 0 ? 0 : actual));
    sel.setAttribute('aria-label', 'Otras coincidencias');
    sel.onchange = () => elegirCandidato(a, a.candidatos[+sel.value]);
    return etiqueta('Otra coincidencia de la base de datos', sel);
  }
  function valores(a, x) {
    const grid = con('div', 'row2 valores');
    [['kcal', 'Calorías'], ['proteina', 'Proteínas (g)'], ['carbo', 'Carbohidratos (g)'], ['grasa', 'Grasas (g)'], ['fibra', 'Fibra (g)']].forEach(([m, n]) => {
      const inp = el('input'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = f1(x[m]).replace(/,0$/, ''); inp.setAttribute('aria-label', `${n} de esta cantidad`);
      inp.onchange = () => {
        const v = numero(inp.value);
        if (v == null || !(a.gramos > 0)) return APP().toast('Introduce un número positivo.');
        const per = {kcal: 0, proteina: 0, carbo: 0, grasa: 0, fibra: 0, ...(a.per100 || {}), [m]: v * 100 / a.gramos};
        cambiarAlimento(a.id, {per100: per, fuente: 'manual'});
      };
      grid.append(etiqueta(n, inp));
    });
    return con('details', 'how', el('summary', null, 'Valores de esta cantidad'), grid);
  }
  function buscador(a) {
    const entrada = el('input');
    entrada.type = 'text'; entrada.value = consulta; entrada.placeholder = 'p. ej. cooked white rice'; entrada.setAttribute('aria-label', 'Alimento a buscar');
    entrada.oninput = () => { consulta = entrada.value; };
    let resto = null;
    if (resultados && resultados.id === a.id) {
      if (resultados.error) resto = el('p', 'callout', resultados.error);
      else if (!resultados.lista) resto = el('p', 'note', 'Buscando…');
      else if (!resultados.lista.length) resto = el('p', 'note', 'Sin resultados. Prueba otro nombre o escribe los valores a mano.');
      else resto = con('div', 'stack', ...resultados.lista.map((c) => boton(`${c.descripcion} · ${f0(c.per100.kcal)} kcal/100 g`, () => elegirCandidato(a, c, resultados.lista), 'candidato')));
    }
    return con('div', 'buscador', etiqueta('Busca en inglés para más acierto (la base es del USDA)', entrada), boton('Buscar', () => buscarEnBase(entrada.value, a.id), 'btn small primary'), resto);
  }
  function elegirCandidato(a, c, lista = a.candidatos) {
    buscando = null; resultados = null;
    cambiarAlimento(a.id, {per100: c.per100, fuente: 'usda', ref: {descripcion: c.descripcion, fdcId: c.fdcId}, candidatos: lista});
  }
  async function buscarEnBase(texto, id) {
    const clave = texto.trim().toLowerCase();
    if (clave.length < 2) return APP().toast('Escribe al menos dos letras.');
    const c = cfg(), previos = c.cache[clave];
    resultados = {id, lista: null};
    APP().pintar();
    try {
      const lista = previos || (await puente({tipo: 'buscar', consulta: clave}, ESPERA_BUSQUEDA_MS)).candidatos;
      if (!previos) await guardarCfg({cache: Object.fromEntries(Object.entries({...c.cache, [clave]: lista}).slice(-CACHE_MAX))});
      resultados = {id, lista};
    } catch (e) { resultados = {id, lista: [], error: e.message}; }
    APP().pintar();
  }
  function totalesCard() {
    const t = N.totalesComida(borrador);
    return tarjeta('Total de la comida', null, kpis([{n: 'Calorías', v: f0(t.kcal), u: 'kcal'}, {n: 'Proteínas', v: f1(t.proteina), u: 'g'}, {n: 'Carbohidratos', v: f1(t.carbo), u: 'g'},
      {n: 'Grasas', v: f1(t.grasa), u: 'g'}, {n: 'Fibra', v: f1(t.fibra), u: 'g'}]));
  }
  async function guardarBorrador() {
    const fallo = N.validarComida(borrador);
    if (fallo) return APP().toast(fallo);
    const b = borrador, estabaConFoto = ST().comidas.some((c) => c.id === b.id && c.foto), conFoto = b.foto || !!fotoNueva;
    const limpia = {id: b.id, dia: b.dia, hora: b.hora, franja: b.franja, alimentos: b.alimentos, foto: conFoto, foto_en: fotoNueva ? new Date().toISOString() : b.foto_en, analizada: b.analizada, creado: b.creado, editado: new Date().toISOString()};
    if (fotoNueva) await guardarFoto(b.id, fotoNueva);
    else if (estabaConFoto && !conFoto) await borrarFoto(b.id);
    ST().comidas = ST().comidas.filter((c) => c.id !== b.id).concat(limpia);
    await APP().guardar('comidas');
    borrador = null; fotoNueva = null; dia = limpia.dia === hoy() ? null : limpia.dia; seccion = 'hoy';
    APP().toast('Comida guardada'); APP().pintar();
  }

  // ------------------------------------------------------------ pantalla
  function pintar() {
    const caja = $('#ali');
    if (!caja || !APP()) return;
    if (borrador) return caja.replaceChildren(...pintarEditor());
    const bloques = {hoy: pintarHoy, historial: pintarHistorial, estadisticas: pintarEstadisticas, objetivos: pintarObjetivos}[seccion]();
    caja.replaceChildren(seccionesNav(), ...bloques);
  }
  function titular() {
    const r = N.resumenDia(hoy(), ST().comidas, ST().agua, cfg(), actividades());
    if (!r.comidas && !r.obj) return ['Alimentación.', 'Empieza hoy.', []];
    const sub = [r.obj && r.obj.proteina ? `Proteínas ${f0(r.total.proteina)} de ${f0(r.obj.proteina)} g` : null, `${r.comidas} ${r.comidas === 1 ? 'comida' : 'comidas'} hoy`,
      r.obj && r.obj.kcal > r.total.kcal ? `faltan ${f0(r.obj.kcal - r.total.kcal)} kcal` : null];
    return [`${f0(r.total.kcal)} kcal`, r.obj ? `de ${f0(r.obj.kcal)}.` : 'sin objetivos.', sub];
  }

  window.VISTAS = {...window.VISTAS, alimentacion: {pintar, titular}};
  window.ALIMENTACION = {copiaFotos, restaurarFotos, olvidar: (id) => (id ? fotos.delete(id) : fotos.clear())};
})();
