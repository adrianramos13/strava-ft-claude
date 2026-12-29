/* Pantalla «Perfil»: quién eres como deportista (nivel, totales, récords, zonas) y, debajo, los ajustes. */
(() => {
  const {iso, hoyUTC, fechaTxt, ETIQUETA, addDays} = window.AN;
  const {nf} = window.CH;
  const {el, tarjeta, kpis, duracion} = window.PANEL;
  const K = window.KPI;
  const $ = (s) => document.querySelector(s);
  const NIVEL = ['Empezando', 'Principiante', 'Intermedio', 'Avanzado', 'Muy entrenado'];

  function cabecera(ST, R) {
    const c = R.capacidad, n = ST.perfil.nombre || 'Deportista', caja = el('div', 'card c-prep ficha'), av = el('div', 'avatar', n.trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()), t = el('div');
    const vo2 = ST.salud.filter((f) => f.metrica === 'vo2max').pop(), r90 = R.deportes90 && R.deportes90[0];
    t.append(el('h2', null, n), el('p', 'note', R.vacio ? 'Aún sin entrenos' : `${NIVEL[c.nivel]} · ${nf(c.sesionesSemana, 1)} sesiones y ${nf(c.horasSemana, 1)} h por semana${r90 ? ` · sobre todo ${r90.deporte.toLowerCase()}` : ''}`));
    const arriba = el('div', 'ficha-top'); arriba.append(av, t);
    caja.append(arriba, kpis([{n: 'Edad', v: c.edad, u: 'años'}, {n: 'Altura', v: c.altura_cm, u: 'cm'}, {n: 'Peso', v: c.peso_kg ? nf(c.peso_kg, 1) : null, u: 'kg'}, {n: 'Pulso máximo', v: R.meta.fc_max ? nf(R.meta.fc_max) : null, u: 'ppm', nota: ST.perfil.fc_max ? 'Puesto por ti' : 'Calculado'},
      {n: 'Pulso en reposo', v: window.FUENTES.fcReposo(ST.salud, hoyUTC()) || ST.perfil.fc_reposo, u: 'ppm'}, {n: 'VO₂ máx.', v: vo2 && nf(vo2.valor, 1)}, {n: 'Forma', v: R.vacio ? null : nf(R.estado.forma)}]));
    return caja;
  }
  const fila = (n, v, a) => { const li = el('li'), b = el(a ? 'button' : 'span', 'record'); if (a) { b.type = 'button'; b.dataset.actividad = a.id; } const t = el('span'); t.append(el('b', null, n), el('small', null, a ? `${a.nombre || ETIQUETA[a.sport]}, ${fechaTxt(a.d)}` : '')); b.append(t, el('span', 'num', v)); li.append(b); return li; };
  function records(R) {
    const ul = el('ul', 'list'), max = (f) => R.acts.reduce((m, a) => (f(a) > (m ? f(m) : 0) ? a : m), null), carrera = (a) => (a.sport === 'run' ? a.km : 0), bici = (a) => (a.sport === 'bike' ? a.km : 0);
    R.mejores.forEach((m) => ul.append(fila(`Mejor ritmo en ${m.distancia === 'Media' ? 'media maratón' : m.distancia}`, `${m.ritmo}/km`, R.acts.find((a) => a.id === m.id))));
    [[carrera, 'Carrera más larga', (a) => `${nf(a.km, 1)} km`], [bici, 'Salida en bici más larga', (a) => `${nf(a.km, 1)} km`], [(a) => a.desnivel || 0, 'Mayor subida', (a) => `${nf(a.desnivel)} m`], [(a) => a.min, 'Sesión más larga', (a) => duracion(a.min)], [(a) => a.carga, 'Sesión más dura', (a) => `${nf(a.carga)} puntos`]]
      .forEach(([f, n, txt]) => { const a = max(f); if (a) ul.append(fila(n, txt(a), a)); });
    const c = tarjeta('Tus récords', null, ul, el('p', 'note', 'Los ritmos usan la actividad entera, no tramos. Toca uno para ver la actividad.')); c.classList.add('alta');
    return c;
  }
  function anyo(R) {
    const h = hoyUTC(), y = h.getUTCFullYear(), este = K.totales(R.acts.filter((a) => a.d.getUTCFullYear() === y)), corte = new Date(Date.UTC(y - 1, h.getUTCMonth(), h.getUTCDate()));
    const ant = K.totales(R.acts.filter((a) => a.d.getUTCFullYear() === y - 1 && a.d <= corte)), dif = (a, b) => (b ? `${a >= b ? '+' : '−'}${nf(Math.abs(a / b - 1) * 100)} % frente a ${y - 1}` : '');
    return tarjeta(`Tu ${y}`, 'hasta hoy', kpis([{n: 'Actividades', v: nf(este.n), nota: dif(este.n, ant.n)}, {n: 'Horas', v: nf(este.horas), nota: dif(este.horas, ant.horas)}, {n: 'Kilómetros', v: nf(este.km), nota: dif(este.km, ant.km)}, {n: 'Subida', v: nf(este.desnivel), u: 'm', nota: dif(este.desnivel, ant.desnivel)},
      {n: 'Días activos', v: este.dias, nota: `de ${Math.round((h - Date.UTC(y, 0, 1)) / 864e5) + 1}`}, {n: 'Calorías', v: este.calorias ? nf(este.calorias) : null, u: 'kcal'}, {n: 'Racha', v: K.racha(R.acts, h), u: 'semanas', nota: 'seguidas entrenando'}]));
  }
  function deportes(R) {
    const por = new Map(); R.acts.filter((a) => a.d > addDays(hoyUTC(), -365)).forEach((a) => por.set(a.sport, [...(por.get(a.sport) || []), a]));
    const filas = [...por].map(([k, v]) => [k, K.totales(v)]).sort((a, b) => b[1].horas - a[1].horas), total = filas.reduce((s, [, t]) => s + t.horas, 0) || 1, ul = el('ul', 'mus-carga dep');
    filas.forEach(([k, t]) => { const li = el('li'), p = el('span', 'pista'), i = el('i', `b-${k}`); i.style.width = `${t.horas / total * 100}%`; p.append(i); li.append(el('b', null, ETIQUETA[k]), p, el('span', 'num', `${nf(t.horas)} h`), el('span', 'tnote', `${nf(t.n)} sesiones${t.km >= 1 ? ` · ${nf(t.km)} km` : ''}`)); ul.append(li); });
    return tarjeta('A qué dedicas el tiempo', '12 meses', ul);
  }
  function zonasPulso(R) {
    const a = R.acts.slice().reverse().find((x) => x.zonas_ppm), lim = K.limites(a, R.meta.fc_max);
    if (!lim) return null;
    const USO = ['Recuperar', 'Base y rodajes', 'Ritmo cómodo-fuerte', 'Umbral', 'Series'], r = K.rangos(lim);
    const c = tarjeta('Tus zonas de pulso', null, kpis(r.map((x, i) => ({n: `Z${i + 1}`, v: x, u: 'ppm', nota: lim.length === 5 ? USO[i] : ''}))), el('p', 'note', a ? 'Vienen de tu configuración de intervals.icu.' : 'Calculadas con tu pulso máximo. Si lo sabes, ponlo en «Tus datos».')); c.classList.add('ancha');
    return c;
  }

  // los campos no se tocan mientras escribes en ellos (la sincronización repinta la pantalla)
  function rellenar(ST, R) {
    if ($('#f-perfil').contains(document.activeElement)) return;
    const p = ST.perfil;
    $('#p-nombre').value = p.nombre || ''; $('#p-fcmax').value = p.fc_max || ''; $('#p-fcmax').placeholder = R.meta.fc_max ? `auto: ${Math.round(R.meta.fc_max)}` : 'auto'; $('#p-fcrep').value = p.fc_reposo || '';
    $('#p-nac').value = p.fecha_nacimiento || ''; $('#p-nac').max = iso(hoyUTC()); $('#p-altura').value = p.altura_cm || ''; $('#p-peso').value = p.peso_kg ? String(p.peso_kg).replace('.', ',') : '';
    const pesoReloj = ST.salud.some((f) => f.metrica === 'peso_kg'); $('#p-peso').disabled = pesoReloj; $('#p-peso').placeholder = pesoReloj ? 'lo pone tu reloj' : '';
    const ult = ST.ajustes.ultimaImportacion; $('#p-import-estado').textContent = ult ? `Última importación: ${fechaTxt(new Date(ult.fecha))} (${nf(ult.n)} actividades).` : 'Solo si te falta historial anterior al reloj.';
  }
  function pintar() {
    const {ST, R} = window.APP; if (!R) return;
    rellenar(ST, R);
    $('#ficha').replaceChildren(...[cabecera(ST, R), ...(R.vacio ? [] : [anyo(R), records(R), deportes(R)]), zonasPulso(R)].filter(Boolean));
  }
  $('#f-perfil').addEventListener('submit', async (e) => {
    e.preventDefault();
    const {APP} = window, nac = $('#p-nac').value, alt = +$('#p-altura').value, peso = parseFloat($('#p-peso').value.replace(',', '.'));
    APP.ST.perfil = {...APP.ST.perfil, nombre: $('#p-nombre').value.trim(), fc_max: +$('#p-fcmax').value || null, fc_reposo: +$('#p-fcrep').value || null, fecha_nacimiento: /^\d{4}-\d{2}-\d{2}$/.test(nac) && nac <= iso(hoyUTC()) ? nac : null,
      altura_cm: alt >= 100 && alt <= 230 ? alt : null, peso_kg: peso >= 30 && peso <= 250 ? peso : null};
    document.activeElement.blur();
    await APP.guardar('perfil'); APP.recalcular(); APP.toast('Perfil guardado');
  });

  window.VISTAS = {...window.VISTAS, perfil: {pintar, titular() {
    const {ST, R} = window.APP, n = ST.perfil.nombre; if (!R || R.vacio) return [n ? `${n}.` : 'Tu perfil.', 'Conecta tu reloj para empezar.', []];
    const t = K.totales(R.acts); return [n ? `${n}.` : 'Tu perfil.', `${nf(t.horas)} horas entrenando.`, [`Desde el ${R.meta.desde}`, `${nf(t.n)} actividades`, `${nf(t.km)} km`]];
  }}};
})();
