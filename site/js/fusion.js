/* Fusión de los datos de dos dispositivos. Compara tres versiones: la última sincronizada (base), la de aquí y la remota.
   Vale para cualquier clave de ST, lista o ficha: una funcionalidad nueva no necesita código aquí. */
(() => {
  // lo que NO se comparte: cada dispositivo ya lo descarga del reloj, o es estado y caché suyos. Todo lo demás se sincroniza.
  const SOLO_AQUI = new Set(['salud', 'ajustes']);
  const esDelReloj = (a) => !!a.api;

  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const vacio = (v) => v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length);
  const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar) : esObjeto(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
  const texto = (v) => JSON.stringify(ordenar(v));
  const igual = (a, b) => a === b || texto(a) === texto(b);
  // sin id, un registro se reconoce por su contenido
  const identidad = (x) => (esObjeto(x) && x.id != null ? `id:${x.id}` : `v:${texto(x)}`);
  const porIdentidad = (lista) => new Map((lista || []).map((x) => [identidad(x), x]));
  // mismo orden en todos los dispositivos: si no, se reenviarían datos iguales sin parar
  const canonico = (v) => (Array.isArray(v) ? [...porIdentidad(v)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, x]) => x) : v);

  const sincronizable = (clave) => !SOLO_AQUI.has(clave);
  /** La parte de ST[clave] que se comparte. */
  function extraer(clave, v) {
    if (clave === 'acts') return canonico(v.filter((a) => !esDelReloj(a)));
    if (clave === 'nutricion') { const {cache, ...resto} = v; return resto; }
    return canonico(v);
  }
  /** Devuelve a ST lo compartido sin perder lo que es solo de este dispositivo. */
  function aplicar(clave, compartido, actual) {
    if (clave === 'acts') return actual.filter(esDelReloj).concat(compartido);
    if (clave === 'nutricion') return {...compartido, ...(actual.cache && {cache: actual.cache})};
    return compartido;
  }

  function valor(b, l, r, primera) {
    if (igual(l, r)) return l;
    if (!primera && igual(l, b)) return r;
    if (!primera && igual(r, b)) return l;
    if (esObjeto(l) && esObjeto(r)) return campos(esObjeto(b) ? b : {}, l, r, primera);
    if (l === undefined) return r;  // borrado en un lado y editado en el otro: se conserva lo editado
    if (r === undefined) return l;
    return primera && !vacio(r) ? r : l;
  }
  const campos = (b, l, r, primera) => Object.fromEntries([...new Set([...Object.keys(r), ...Object.keys(l)])]
    .map((k) => [k, valor(b[k], l[k], r[k], primera)]).filter(([, v]) => v !== undefined));
  function lista(b, l, r, primera) {
    const [B, L, R] = [b, l, r].map(porIdentidad);
    return [...new Set([...L.keys(), ...R.keys()])].map((k) => valor(B.get(k), L.get(k), R.get(k), primera)).filter((v) => v !== undefined);
  }
  /** Sin base (primera vez en este dispositivo) se suma todo y, si un mismo dato difiere, manda lo que ya estaba en la nube. */
  function fusionar(base, local, remoto) {
    const primera = base === undefined;
    return canonico(Array.isArray(local) ? lista(base, local, remoto, primera) : campos(base || {}, local, remoto, primera));
  }

  window.FUSION = {sincronizable, extraer, aplicar, fusionar, igual, vacio};
})();
