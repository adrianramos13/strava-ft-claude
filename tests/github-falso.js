// GitHub en memoria: solo lo que usa nube.js, con sus reglas (sha según el contenido, 409/422 si el sha no es el actual, 404 si falta).
const {createHash} = require('node:crypto');

module.exports = function githubFalso({repo = 'ana/entreno-datos', privado = true, token = 'tok'} = {}) {
  const g = {archivos: new Map(), privado, caido: false, soloLectura: false, peticiones: []};
  const sha = (b64) => createHash('sha1').update(Buffer.from(b64, 'base64')).digest('hex');
  const json = (status, cuerpo) => ({status, cuerpo});

  g.atender = (metodo, url, autorizacion, texto) => {
    const ruta = decodeURIComponent(new URL(url).pathname), cuerpo = texto ? JSON.parse(texto) : {};
    g.peticiones.push(`${metodo} ${ruta}`);
    if (autorizacion !== `Bearer ${token}`) return json(401, {});
    if (ruta === '/user') return json(200, {login: repo.split('/')[0]});
    if (ruta === `/repos/${repo}`) return json(200, {full_name: repo, private: g.privado});
    const blob = ruta.match(/\/git\/blobs\/(\w+)$/);
    if (blob) { const a = [...g.archivos.values()].find((x) => x.sha === blob[1]); return a ? json(200, JSON.parse(Buffer.from(a.content, 'base64').toString('utf8'))) : json(404, {}); }
    const base = `/repos/${repo}/contents/`;
    if (!ruta.startsWith(base)) return json(404, {});
    const p = ruta.slice(base.length), actual = g.archivos.get(p);
    if (metodo !== 'GET' && g.soloLectura) return json(403, {});
    if (metodo === 'PUT') {
      if (actual && !cuerpo.sha) return json(422, {});
      if ((actual ? actual.sha : undefined) !== cuerpo.sha) return json(409, {});
      const nuevo = {content: cuerpo.content, sha: sha(cuerpo.content)};
      g.archivos.set(p, nuevo); return json(200, {content: {sha: nuevo.sha}});
    }
    if (metodo === 'DELETE') { if (!actual) return json(404, {}); if (actual.sha !== cuerpo.sha) return json(409, {}); g.archivos.delete(p); return json(200, {}); }
    if (actual) return json(200, {...actual, name: p.split('/').pop()});
    const dentro = [...g.archivos].filter(([k]) => k.startsWith(`${p}/`)).map(([k, v]) => ({name: k.slice(p.length + 1), sha: v.sha}));
    return dentro.length ? json(200, dentro) : json(404, {});
  };
  g.http = async (url, o) => {
    if (g.caido) throw new TypeError('sin red');
    const {status, cuerpo} = g.atender(o.method, url, o.headers.Authorization, o.body);
    return {ok: status < 300, status, headers: new Map(), json: async () => structuredClone(cuerpo)};
  };
  g.leer = (clave) => JSON.parse(Buffer.from(g.archivos.get(`datos/${clave}.json`).content, 'base64').toString('utf8')).datos;
  return g;
};
