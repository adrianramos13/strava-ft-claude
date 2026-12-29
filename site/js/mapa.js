/* Mapas con calles (Leaflet + OpenStreetMap) y nombre del municipio.
   OpenStreetMap recibe la zona que se ve en pantalla y, para el nombre, el punto de salida redondeado a ~1 km. */
(() => {
  const {ruta} = window.PANEL;
  const TESELAS = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const CREDITO = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const NOMBRES = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=es';
  const punto = (cls) => L.divIcon({className: `hito ${cls}`, iconSize: [16, 16]});

  /** Dibuja el recorrido y devuelve una función que marca el punto i (o lo quita con null). fijo: imagen sin gestos, para no atrapar el desplazamiento. */
  function pintar(box, puntos, {fijo = false} = {}) {
    if (box._mapa) { box._mapa.remove(); box._mapa = null; }
    const p = (puntos || []).filter((q) => q && q[0] != null && q[1] != null);
    box.replaceChildren(); box.hidden = p.length < 2;
    if (box.hidden) return () => {};
    if (!window.L) { box.append(ruta(p, 340, 230, true)); return () => {}; }  // sin conexión no hay Leaflet: queda la forma del recorrido
    const gestos = !fijo;
    const mapa = L.map(box, {zoomControl: gestos, dragging: gestos, touchZoom: gestos, doubleClickZoom: gestos, boxZoom: gestos, keyboard: gestos, scrollWheelZoom: false, zoomSnap: 0.5});
    box._mapa = mapa;
    mapa.attributionControl.setPrefix(false);
    L.tileLayer(TESELAS, {maxZoom: 19, attribution: CREDITO}).addTo(mapa);
    L.polyline(p, {className: 'traza-borde', weight: 8, interactive: false}).addTo(mapa);
    const linea = L.polyline(p, {className: 'traza', weight: 4, interactive: false}).addTo(mapa);
    L.marker(p[0], {icon: punto('inicio'), interactive: false}).addTo(mapa); L.marker(p[p.length - 1], {icon: punto('fin'), interactive: false}).addTo(mapa);
    mapa.fitBounds(linea.getBounds(), {padding: [24, 24], maxZoom: 17});
    let aqui = null;
    return (q) => {
      if (!q || q[0] == null) { if (aqui) aqui.remove(); aqui = null; return; }
      if (aqui) aqui.setLatLng(q); else aqui = L.marker(q, {icon: punto('aqui'), interactive: false}).addTo(mapa);
    };
  }

  // ------------------------------------------------------------ municipio: se pregunta una vez por zona y se guarda
  const clave = (q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`;
  const conocido = (a) => (a.ruta && (window.APP.ST.ajustes.lugares || {})[clave(a.ruta[0])]) || null;
  const pendientes = new Map();
  let cola = Promise.resolve();
  function lugar(a) {
    if (!a.ruta) return Promise.resolve(null);
    const k = clave(a.ruta[0]);
    if (conocido(a)) return Promise.resolve(conocido(a));
    if (!pendientes.has(k)) {
      const [lat, lon] = k.split(',');
      const tarea = cola.then(async () => {
        const r = await fetch(`${NOMBRES}&lat=${lat}&lon=${lon}`);
        if (!r.ok) throw new Error(`municipio: ${r.status}`);
        const d = (await r.json()).address || {}, muni = d.city || d.town || d.village || d.municipality || d.county;
        if (!muni) return null;
        const nombre = [muni, d.province || d.state].filter((x, i, v) => x && v.indexOf(x) === i).join(', '), {APP} = window;
        APP.ST.ajustes = {...APP.ST.ajustes, lugares: {...APP.ST.ajustes.lugares, [k]: nombre}};
        await APP.guardar('ajustes');
        return nombre;
      }).catch(() => { pendientes.delete(k); return null; });  // sin nombre, el mapa sigue sirviendo: se reintenta la próxima vez
      cola = tarea.then(() => new Promise((ok) => setTimeout(ok, 1100)));  // el servicio admite una petición por segundo
      pendientes.set(k, tarea);
    }
    return pendientes.get(k);
  }

  window.MAPA = {pintar, lugar, conocido};
})();
