/* App: almacenamiento local, navegación, inicio, importación y copia de seguridad. Cada pantalla vive en su archivo (window.VISTAS). */
(() => {
  const {analizar, iso, parse, addDays, hoyUTC, fechaTxt, ETIQUETA, ORDEN} = window.AN;
  const {nf} = window.CH;
  const {el, anillo, barras, kpis, velocidad, signo, duracion, horas, corta} = window.PANEL;
  const K = window.KPI, V = window.VISTAS;

  // ------------------------------------------------------------ almacenamiento
  const DB = {
    db: null, mem: new Map(),
    open() {
      return new Promise((res) => {
        try {
          const r = indexedDB.open('entreno', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => { this.db = r.result; res(true); };
          r.onerror = () => res(false);
        } catch (e) { res(false); }
      });
    },
    get(k) {
      if (!this.db) return Promise.resolve(this.mem.get(k));
      return new Promise((res) => { const q = this.db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); });
    },
    set(k, v) {
      if (!this.db) { this.mem.set(k, v); return Promise.resolve(); }
      return new Promise((res, rej) => { const t = this.db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    },
    clear() {
      if (!this.db) { this.mem.clear(); return Promise.resolve(); }
      return new Promise((res) => { const t = this.db.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = () => res(); });
    },
    // claves guardadas (las fotos de Alimentación van como «foto:<id>») y borrado de una sola
    claves() {
      if (!this.db) return Promise.resolve([...this.mem.keys()]);
      return new Promise((res) => { const q = this.db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result); q.onerror = () => res([]); });
    },
    del(k) {
      if (!this.db) { this.mem.delete(k); return Promise.resolve(); }
      return new Promise((res, rej) => { const t = this.db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    },
  };
  // Para guardar algo nuevo basta con añadirlo aquí y usar guardar(): entra solo en la copia, el borrado y la sincronización
  // entre dispositivos (salvo lo que excluye fusion.js). En las listas, cada registro con su «id».
  const inicial = () => ({perfil: {nombre: ''}, acts: [], retos: [], ajustes: {}, salud: [], comidas: [], agua: [], nutricion: {}});
  const ST = inicial();
  const CLAVES = Object.keys(ST);
  const guardar = async (...ks) => { await Promise.all(ks.map((k) => DB.set(k, ST[k]))); if (window.NUBE) window.NUBE.cambio(ks); };
  let R = null;

  // ------------------------------------------------------------ utilidades UI
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let toastT;
  const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); };
  const confirmar = (titulo, texto, ok = 'Aceptar') => new Promise((res) => {
    $('#modal-t').textContent = titulo; $('#modal-p').textContent = texto; $('#modal-ok').textContent = ok;
    $('#modal').hidden = false;
    const fin = (v) => { $('#modal').hidden = true; $('#modal-ok').onclick = $('#modal-no').onclick = null; res(v); };
    $('#modal-ok').onclick = () => fin(true); $('#modal-no').onclick = () => fin(false);
  });
  const hoy = () => hoyUTC();

  function recalcular() {
    // el pulso en reposo y el peso medidos mandan sobre los escritos a mano
    const reposo = window.FUENTES.fcReposo(ST.salud, hoy()), peso = ST.salud.filter((f) => f.metrica === 'peso_kg').pop();
    try { R = analizar(window.FUENTES.unificar(ST.acts), {...ST.perfil, ...(reposo && {fc_reposo: reposo}), ...(peso && {peso_kg: peso.valor})}); } catch (e) { console.error(e); R = null; toast('No he podido calcular las métricas: ' + e.message); }
    pintar();
  }

  // ------------------------------------------------------------ navegación
  // destino: «pantalla» o «pantalla/detalle» (cuerpo/salud, actividad/<id>). «actividad» no tiene icono propio en el menú.
  const PANTALLAS = ['inicio', 'cuerpo', 'actividades', 'retos', 'alimentacion', 'perfil', 'actividad'];
  let tab = 'inicio';
  function ir(destino) {
    const [t, id] = destino.split('/');
    tab = PANTALLAS.includes(t) ? t : 'inicio';
    const abrir = V[tab] && V[tab].abrir, hash = abrir && id ? destino : tab;
    if (abrir) abrir(decodeURIComponent(id || ''));
    PANTALLAS.forEach((x) => { $(`#v-${x}`).hidden = x !== tab; });
    $$('.tabs button').forEach((b) => { const on = b.dataset.tab === (tab === 'actividad' ? 'actividades' : hash); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (location.hash.slice(1) !== hash) history.replaceState(null, '', '#' + hash);
    window.scrollTo(0, 0);
    pintar();
  }
  $$('.tabs button').forEach((b) => b.addEventListener('click', () => ir(b.dataset.tab)));
  let desdeLaApp = false;
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]'), a = e.target.closest('[data-actividad]');
    if (g) ir(g.dataset.goto);
    else if (a && !e.target.closest('a')) { desdeLaApp = true; location.hash = `actividad/${encodeURIComponent(a.dataset.actividad)}`; }
  });
  $('#volver').addEventListener('click', () => { if (desdeLaApp) history.back(); else ir('actividades'); });
  window.addEventListener('hashchange', () => ir(location.hash.slice(1)));

  function titular() {
    const [a, b, sub] = tab === 'inicio' ? titularInicio() : V[tab].titular();
    const h = $('#bar-title'); h.textContent = `${a} `; h.append(el('span', null, b));
    $('#bar-fecha').textContent = hoy().toLocaleDateString('es-ES', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
    $('#inicial').textContent = (ST.perfil.nombre || 'Entreno').trim().charAt(0).toUpperCase();
    $('#bar-sub').textContent = sub.filter(Boolean).join('  /  ');
  }
  function pintar() {
    titular();
    if (tab === 'inicio') pintarInicio(); else V[tab].pintar();
  }
  let rt, ancho = window.innerWidth;
  // en el móvil, la barra del navegador cambia el alto al desplazarte: solo interesa el ancho
  window.addEventListener('resize', () => { if (window.innerWidth === ancho) return; ancho = window.innerWidth; clearTimeout(rt); rt = setTimeout(pintar, 200); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pintar);
  const pintarTema = () => $$('#tema button').forEach((b) => { const on = b.dataset.tema === (document.documentElement.dataset.theme || ''); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $$('#tema button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.tema) { document.documentElement.dataset.theme = b.dataset.tema; localStorage.setItem('tema', b.dataset.tema); } else { delete document.documentElement.dataset.theme; localStorage.removeItem('tema'); }
    pintarTema(); pintar();
  }));
  pintarTema();

  // ------------------------------------------------------------ inicio
  function titularInicio() {
    const e = V.cuerpo.estado(), {l} = e, {sueno_min: s, hrv_ms: v} = l.m, n = ST.perfil.nombre;
    if (l.puntos != null) return [`${l.texto}.`, `Preparación: ${l.puntos}.`, [v && `HRV ${nf(v.valor)} ms${v.base ? `, media ${nf(v.base)}` : ''}`, s && `Sueño ${horas(s.valor)}`, e.recuperacion && V.cuerpo.cuandoListo(e.recuperacion)]];
    if (R && !R.vacio) return [`Estás ${R.estado.estado}.`, `Frescura ${signo(R.estado.frescura)}.`, [V.cuerpo.cuandoListo(e.recuperacion)]];
    return [n ? `Hola, ${n}.` : 'Hola.', 'Vamos a empezar.', []];
  }
  function pintarInicio() {
    const hay = R && !R.vacio;
    $('#onboard').hidden = ST.acts.length > 0;
    $('#inicio-datos').hidden = !hay && !ST.salud.length && !V.retos.proximo();
    if (!R) return;
    const e = V.cuerpo.estado();
    pintarPreparacion(e.l); pintarUltimo(); pintarReto(); pintarVolumen();
    const r = e.recuperacion, z = hay ? K.zonasCuerpo(R.acts, new Date())[0] : null;
    $('#i-cuerpo-card').hidden = !hay;
    if (hay) $('#i-cuerpo').replaceChildren(kpis([
      {n: 'Recuperación', v: r.horas > 0 ? r.horas : 'Completa', u: r.horas > 0 ? 'h' : '', nota: V.cuerpo.cuandoListo(r), nivel: V.cuerpo.nivelRec(r.horas)}, {n: 'Fatiga', v: e.fatiga.puntos, u: 'de 100', nota: e.fatiga.texto, nivel: e.fatiga.nivel},
      e.estres && {n: 'Estrés corporal', v: e.estres.puntos, u: 'de 100', nota: e.estres.texto, nivel: e.estres.nivel}, z && {n: 'Zona más cargada', v: window.MUSCULOS.NOMBRE[z.zona], nota: z.horas ? `Al ${z.pct} %, lista en ~${z.horas} h` : 'Descansada'}]));
    $('#i-ultimos-card').hidden = !hay;
    $('#i-ultimos').replaceChildren(...R.acts.slice(-6).reverse().map(V.actividades.fila));
  }
  const cifra = (sel, n, unidad) => $(sel).replaceChildren(String(n), el('small', null, ` ${unidad}`));
  function pintarPreparacion(l) {
    $('#i-hoy').hidden = l.puntos == null;
    if (l.puntos == null) return;
    const chip = $('#i-hoy-chip'); chip.textContent = l.texto; chip.className = `chip is-${l.nivel}`;
    anillo($('#i-anillo'), l.puntos, l.nivel);
    $('#i-hoy-txt').textContent = l.avisos.length ? `Ojo: ${l.avisos.join('; ')}.` : 'Sueño, pulso y carga dentro de lo normal para ti.';
    const fila = (nombre, nota, valor) => { const li = el('li'), t = el('span'); t.append(el('b', null, nombre), el('small', null, nota)); li.append(t, el('span', 'num', valor)); return li; };
    const filas = [['hrv_ms', 'HRV', (v) => `${nf(v)} ms`], ['fc_reposo', 'Pulso en reposo', (v) => `${nf(v)} ppm`], ['sueno_min', 'Sueño', horas], ['sueno_puntos', 'Calidad del sueño', (v) => `${nf(v)}/100`], ['pasos', 'Pasos', (v) => nf(v)]]
      .filter(([k]) => l.m[k]).map(([k, nombre, fmt]) => fila(nombre, `${l.m[k].base ? `media ${fmt(l.m[k].base)}` : 'aún sin media'} · ${corta(l.m[k].dia)}`, fmt(l.m[k].valor)));
    if (!R.vacio) filas.push(fila('Frescura', 'forma menos fatiga', signo(R.estado.frescura)));
    $('#i-hoy-datos').replaceChildren(...filas);
    const dias = Array.from({length: 14}, (_, i) => addDays(hoy(), i - 13)), fres = new Map(R.pmc.map((r) => [r.dia, r]));
    barras($('#i-14'), dias.map((d) => ({nombre: corta(iso(d)), v: iso(d) === iso(hoy()) ? l.puntos : window.FUENTES.lectura(fres.get(iso(d)) || null, ST.salud, d).puntos})));
  }
  // sin recorrido, en lugar del mapa van los músculos trabajados; solo se redibuja cuando cambia la actividad
  function pintarUltimo() {
    const a = R.acts[R.acts.length - 1], caja = $('#i-ultimo'), mapa = $('#i-ultimo-mapa');
    caja.hidden = !a;
    if (!a) return;
    caja.dataset.actividad = a.id;
    cifra('#i-ultimo-n', a.km ? nf(a.km, 1) : nf(a.min), a.km ? 'km' : 'min');
    $('#i-ultimo-chip').textContent = window.MAPA.conocido(a) || ETIQUETA[a.sport];
    const v = velocidad(a.sport, K.velocidad(a));
    $('#i-ultimo-txt').textContent = [a.nombre, corta(iso(a.d)), a.km ? duracion(a.min) : null, v && `${v.v} ${v.u}`, a.fc ? `${nf(a.fc)} ppm` : null].filter(Boolean).join(' / ');
    const marca = `${a.id},${a.ruta ? a.ruta.length : 0}`;
    if (mapa.dataset.marca === marca) return;
    mapa.dataset.marca = marca;
    window.MAPA.pintar(mapa, a.ruta, {fijo: true});
    $('#i-ultimo-musculos').hidden = !!a.ruta; $('#i-ultimo-musculos').replaceChildren(...(a.ruta ? [] : window.MUSCULOS.dibujar(K.cargaMuscular(a))));
    window.MAPA.lugar(a).then((l) => { if (l && mapa.dataset.marca === marca) $('#i-ultimo-chip').textContent = l; });
  }
  function pintarReto() {
    const o = V.retos.proximo();
    $('#i-carrera').hidden = !o;
    if (!o) return;
    const n = V.retos.faltan(o);
    cifra('#i-carrera-n', n ? nf(n) : 'Hoy', n ? (n === 1 ? 'día' : 'días') : '');
    $('#i-carrera-txt').textContent = `${[o.nombre, fechaTxt(parse(o.dia)), o.lugar].filter(Boolean).join(', ')}.${o.meta_min ? ` Meta: ${window.AN.hm(o.meta_min)}.` : ''}`;
  }
  // km de carrera; si no corres, horas totales
  function pintarVolumen() {
    $('#i-volumen').hidden = R.vacio;
    if (R.vacio) return;
    const km = R.kmSemana.slice(-12), corre = km.some((s) => s.km > 0);
    const filas = corre ? km.map((s) => ({semana: s.semana, v: s.km})) : R.horasSemana.slice(-12).map((s) => ({semana: s.semana, v: ORDEN.reduce((t, k) => t + s[k], 0)}));
    const u = corre ? 'km' : 'h';
    cifra('#i-volumen-n', nf(filas[filas.length - 1].v, 1), corre ? 'km corriendo' : 'h');
    barras($('#i-volumen-b'), filas.map((f) => ({nombre: `Semana del ${corta(f.semana)}`, v: f.v, txt: `${nf(f.v, 1)} ${u}`})));
  }

  // importación de Strava (inicio y perfil)
  $$('[data-import-strava]').forEach((inp) => inp.addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    toast('Leyendo tu export de Strava…');
    try {
      const {acts, perfil} = await window.IMP.leerStrava(f);
      const manual = ST.acts.filter((a) => a.origen !== 'strava');
      const sust = manual.filter((m) => acts.some((s) => window.FUENTES.esDuplicada(s, m))).length;
      ST.acts = acts.concat(manual);  // las repetidas se unifican al calcular
      if (!ST.perfil.nombre && perfil && perfil.nombre) ST.perfil.nombre = perfil.nombre;
      ST.ajustes.ultimaImportacion = {fecha: new Date().toISOString(), n: acts.length};
      await guardar('acts', 'perfil', 'ajustes');
      recalcular();
      toast(`Importadas ${nf(acts.length)} actividades${sust ? `; ${sust === 1 ? '1 que ya tenías se ha unido' : `${sust} que ya tenías se han unido`} a su versión de Strava` : ''}.`);
    } catch (err) { console.error(err); toast('No he podido importar: ' + err.message); }
  }));

  // copia de seguridad
  $('#b-exportar').addEventListener('click', async () => {
    const fotos = await window.ALIMENTACION.copiaFotos();
    const blob = new Blob([JSON.stringify({version: 1, exportado: new Date().toISOString(), ...ST, fotos})], {type: 'application/json'});
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = `entreno-copia-${iso(hoy())}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#b-importar').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d.perfil || !Array.isArray(d.acts)) throw new Error('no es una copia de Entreno');
      if (!(await confirmar('Restaurar copia', `Se sustituirán tus datos actuales por la copia del ${d.exportado ? fechaTxt(new Date(d.exportado)) : 'archivo'}.${window.NUBE.conectado() ? ' El cambio llegará también a tus otros dispositivos.' : ''}`, 'Restaurar'))) return;
      const vacio = inicial();
      CLAVES.forEach((k) => { ST[k] = d[k] || vacio[k]; });
      if (!d.retos) ST.retos = V.retos.desdeObjetivos(d.perfil.objetivos);
      await guardar(...CLAVES); await window.ALIMENTACION.restaurarFotos(d.fotos); recalcular(); toast('Copia restaurada');
    } catch (err) { toast('No he podido restaurar: ' + err.message); }
  });
  $('#b-borrar').addEventListener('click', async () => {
    if (!(await confirmar('Borrar todo', 'Se borrarán tu perfil, tus retos y tus entrenos de este dispositivo. No se puede deshacer.' + (window.NUBE.conectado() ? ' Lo que tienes en GitHub y en tus otros dispositivos se conserva.' : ''), 'Borrar todo'))) return;
    await window.NUBE.desconectar();  // lo primero: si no, el vacío llegaría a los demás dispositivos
    await window.SYNC.desconectar();
    await DB.clear();
    Object.assign(ST, inicial());
    window.ALIMENTACION.olvidar();
    recalcular(); toast('Datos borrados');
  });

  // ------------------------------------------------------------ arranque
  const listo = (async () => {
    const ok = await DB.open();
    if (!ok) toast('Este navegador no deja guardar datos: se perderán al cerrar.');
    for (const k of CLAVES) { const v = await DB.get(k); if (v) ST[k] = v; }
    if (!(await DB.get('retos'))) { ST.retos = V.retos.desdeObjetivos(ST.perfil.objetivos); await guardar('retos'); }
    recalcular();
    ir(location.hash.slice(1) || 'inicio');
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();

  window.APP = {ST, get R() { return R; }, recalcular, guardar, ir, pintar, titular, DB, toast, confirmar, listo};
})();
