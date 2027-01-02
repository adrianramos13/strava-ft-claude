/* Motor de sincronización entre dispositivos: un repositorio privado de GitHub hace de almacén. Sin pantalla (está en dispositivos.js).
   datos/<clave>.json: un archivo por clave de ST, así solo viaja lo que cambia. fotos/<id>.jpg: una por comida. */
(() => {
  const F = window.FUSION;
  const API = 'https://api.github.com';
  const VERSION = 1, INTENTOS = 4, PAUSA_MS = 300, ESPERA_MS = 60000, SHAS_PREVIOS = 20;

  class ErrorNube extends Error { constructor(status, message) { super(message); this.status = status; } }
  const MENSAJES = {
    401: 'GitHub no acepta el token: puede haber caducado. Crea otro y vuelve a conectar.',
    403: 'El token no tiene permiso. Necesita «Contents: Read and write» sobre tu repositorio de datos.',
    404: 'No encuentro el repositorio, o el token no tiene acceso a él.',
    429: 'Demasiadas peticiones a GitHub. Se reintentará solo.',
  };
  const choque = (e) => e.status === 409 || e.status === 422;  // otro dispositivo ha escrito antes, o el archivo ya existía

  function aBase64(txt) {
    const bytes = new TextEncoder().encode(txt), trozos = [];
    for (let i = 0; i < bytes.length; i += 32768) trozos.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
    return btoa(trozos.join(''));
  }

  /** DB y ST son los de la app. alPerderFoto(id): la foto guardada aquí ya no vale. */
  window.crearNube = ({DB, ST, http = (...a) => fetch(...a), alPerderFoto = () => {}}) => {
    let cfg = null, verificado = false, fotos = {subidas: {}, borrar: []}, enCurso = Promise.resolve();

    async function pedir(ruta, {metodo = 'GET', cuerpo, acepta = 'application/vnd.github+json', token = cfg && cfg.token} = {}) {
      if (!token) throw new ErrorNube(-1, 'Desconectado.');
      let r;
      try {
        // no-store: GitHub permite guardar respuestas 60 s y aquí hace falta la última
        r = await http(API + ruta, {method: metodo, cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MS), ...(cuerpo && {body: JSON.stringify(cuerpo)}),
          headers: {Authorization: `Bearer ${token}`, Accept: acepta, 'X-GitHub-Api-Version': '2022-11-28'}});
      } catch (e) { throw new ErrorNube(0, 'Sin conexión con GitHub.'); }
      if (r.ok) return r.json();
      const s = r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after')) ? 429 : r.status;
      throw new ErrorNube(s, MENSAJES[s] || `GitHub ha respondido con un error (${s}).`);
    }
    const enRepo = (ruta) => `/repos/${cfg ? cfg.repo : ''}/${ruta}`;  // ya desconectado, pedir() corta antes de llamar
    const contenido = (ruta) => enRepo(`contents/${ruta}`);
    const siExiste = (promesa) => promesa.catch((e) => { if (e.status === 404) return null; throw e; });
    const subir = async (ruta, content, sha) => (await pedir(contenido(ruta), {metodo: 'PUT', cuerpo: {message: `Entreno: ${ruta}`, content, ...(sha && {sha})}})).content.sha;

    async function exigirPrivado(repo, token) {
      const r = await pedir(`/repos/${repo}`, {token});
      if (r.private !== true) throw new ErrorNube(-2, 'Ese repositorio es público: cualquiera vería tus datos. Usa uno privado.');
      return r.full_name;
    }

    // ---------------------------------------------------------- datos
    async function listar() {
      const l = await siExiste(pedir(contenido('datos')));
      return Object.fromEntries((l || []).map((f) => [f.name.replace(/\.json$/, ''), f.sha]));
    }
    async function bajar(clave, sha) {
      const d = await pedir(enRepo(`git/blobs/${sha}`), {acepta: 'application/vnd.github.raw+json'});
      if (d && d.version > VERSION) throw new ErrorNube(-3, 'Tus datos son de una versión más nueva. Cierra y vuelve a abrir la app para actualizarla.');
      if (!d || d.datos === null || typeof d.datos !== 'object' || Array.isArray(d.datos) !== Array.isArray(ST[clave])) throw new ErrorNube(-3, `El archivo datos/${clave}.json no es válido.`);
      return d.datos;
    }
    // manda lo guardado en disco: otra pestaña puede haber cambiado datos que esta aún no tiene en memoria
    async function leerLocal(clave) {
      for (;;) {
        const antes = ST[clave], v = await DB.get(clave);
        if (ST[clave] === antes) return F.extraer(clave, v || antes);
      }
    }
    async function sincronizarClave(clave, shaRemoto) {
      let sha = shaRemoto, cambio = false;
      for (let intento = 1; ; intento++) {
        const guardada = (await DB.get(`nube:${clave}`)) || null;
        // GitHub puede devolver por un momento una versión anterior a la nuestra: tomarla por nueva borraría lo último apuntado
        if (guardada && guardada.previos.includes(sha)) sha = guardada.sha;
        const base = guardada && sha ? guardada.datos : undefined;
        const remoto = !sha ? null : guardada && guardada.sha === sha ? guardada.datos : await bajar(clave, sha);
        const local = await leerLocal(clave);
        const unido = F.fusionar(base, local, remoto || (Array.isArray(local) ? [] : {}));
        if (!F.igual(unido, local) || !F.igual(unido, F.extraer(clave, ST[clave]))) {
          ST[clave] = F.aplicar(clave, unido, ST[clave]); cambio = true;
          await DB.set(clave, ST[clave]);
        }
        if (clave === 'comidas') await revisarFotos(base || [], local, unido);
        if (!sha && F.vacio(unido)) return cambio;
        if (!remoto || !F.igual(unido, remoto)) {
          // rev hace único cada envío: sin ella, volver a un contenido anterior daría el mismo sha
          const rev = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          try { sha = await subir(`datos/${clave}.json`, aBase64(JSON.stringify({version: VERSION, rev, datos: unido})), sha); } catch (e) {
            if (!choque(e) || intento >= INTENTOS) throw e;
            await new Promise((res) => setTimeout(res, PAUSA_MS * intento));
            sha = (await listar())[clave]; continue;
          }
        }
        if (!guardada || guardada.sha !== sha) await DB.set(`nube:${clave}`, {sha, datos: unido, previos: guardada ? [...guardada.previos, guardada.sha].slice(-SHAS_PREVIOS) : []});
        return cambio;
      }
    }

    // ---------------------------------------------------------- fotos
    const marca = (c) => c.foto_en || '';  // cambia cuando se sustituye la foto
    const guardarFotos = () => DB.set('nube_fotos', fotos);
    const archivoFoto = (id) => `fotos/${encodeURIComponent(id)}.jpg`;
    async function revisarFotos(base, local, unido) {
      const queda = new Map(unido.filter((c) => c.foto).map((c) => [c.id, marca(c)]));
      for (const c of local) if (c.foto && queda.get(c.id) !== marca(c)) { await DB.del(`foto:${c.id}`); alPerderFoto(c.id); }
      const sobran = base.filter((c) => c.foto && !queda.has(c.id)).map((c) => c.id);
      if (sobran.length) { fotos = {...fotos, borrar: [...new Set([...fotos.borrar, ...sobran])]}; await guardarFotos(); }
    }
    async function sincronizarFotos() {
      const conFoto = ST.comidas.filter((c) => c.foto), hay = new Set(conFoto.map((c) => c.id));
      for (const id of fotos.borrar) {
        const f = hay.has(id) ? null : await siExiste(pedir(contenido(archivoFoto(id))));
        if (f) await siExiste(pedir(contenido(archivoFoto(id)), {metodo: 'DELETE', cuerpo: {message: 'Entreno: borrar foto', sha: f.sha}}));
        fotos = {subidas: Object.fromEntries(Object.entries(fotos.subidas).filter(([k]) => k !== id || hay.has(id))), borrar: fotos.borrar.filter((x) => x !== id)};
        await guardarFotos();
      }
      const aqui = new Set(await DB.claves());
      for (const c of conFoto.filter((x) => fotos.subidas[x.id] !== marca(x) && aqui.has(`foto:${x.id}`))) {
        const f = await DB.get(`foto:${c.id}`), datos = f && f.split(',')[1];
        if (!datos) continue;
        try { await subir(archivoFoto(c.id), datos); } catch (e) {
          if (!choque(e)) throw e;
          const ya = await siExiste(pedir(contenido(archivoFoto(c.id))));
          await subir(archivoFoto(c.id), datos, ya && ya.sha);
        }
        fotos = {...fotos, subidas: {...fotos.subidas, [c.id]: marca(c)}}; await guardarFotos();
      }
    }
    /** Descarga la foto de una comida apuntada en otro dispositivo; null si aún no está. */
    async function foto(id) {
      const c = ST.comidas.find((x) => x.id === id);
      if (!cfg || !c || !c.foto) return null;
      const r = await siExiste(pedir(contenido(archivoFoto(id))));
      if (!r || !r.content) return null;
      const f = `data:image/jpeg;base64,${r.content.replace(/\s/g, '')}`;
      await DB.set(`foto:${id}`, f);
      fotos = {...fotos, subidas: {...fotos.subidas, [id]: marca(c)}}; await guardarFotos();
      return f;
    }

    // ---------------------------------------------------------- conexión
    async function abrir() {
      cfg = (await DB.get('nube_config')) || null;
      fotos = (await DB.get('nube_fotos')) || fotos;
    }
    /** repo: «usuario/nombre», su enlace o solo el nombre. */
    async function conectar(repo, token) {
      const limpio = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
      const completo = limpio.includes('/') ? limpio : `${(await pedir('/user', {token})).login}/${limpio}`;
      if (!/^[\w.-]+\/[\w.-]+$/.test(completo)) throw new ErrorNube(-4, 'Escribe el repositorio como usuario/entreno-datos.');
      const nombre = await exigirPrivado(completo, token);
      cfg = {repo: nombre, token}; verificado = true;
      await DB.set('nube_config', cfg);
    }
    /** Lo guardado en GitHub y en los demás dispositivos no se toca. */
    async function desconectar() {
      cfg = null; verificado = false;
      await enCurso;  // si se vaciara la app con un envío a medias, el vacío llegaría a los demás dispositivos
      fotos = {subidas: {}, borrar: []};
      for (const k of await DB.claves()) if (k.startsWith('nube:') || k.startsWith('nube_')) await DB.del(k);
    }
    async function ronda(alCambiar) {
      let cambio = false;
      try {
        if (!verificado) { await exigirPrivado(cfg.repo, cfg.token); verificado = true; }
        const remotos = await listar();
        for (const clave of Object.keys(ST).filter(F.sincronizable)) cambio = (await sincronizarClave(clave, remotos[clave])) || cambio;
        await sincronizarFotos();
      } finally { if (cambio) alCambiar(); }
    }
    /** alCambiar: han llegado datos de otro dispositivo (se avisa aunque después falle algo). */
    function sincronizar(alCambiar = () => {}) {
      if (!cfg) return Promise.resolve();
      const r = ronda(alCambiar);
      enCurso = r.catch(() => {});
      return r;
    }
    return {abrir, conectar, desconectar, sincronizar, foto, get repo() { return cfg && cfg.repo; }};
  };
})();
