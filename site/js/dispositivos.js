/* Tarjeta «Mis dispositivos» y cuándo se sincroniza: al abrir, al volver, tras cada cambio y cada pocos minutos. El motor está en nube.js. */
(() => {
  const {APP} = window;
  const TRAS_CAMBIO_MS = 3000, CADA_MS = 5 * 60000, REVISION_MS = 60000, MINIMO_MS = 10000;
  const $ = (s) => document.querySelector(s);
  const nube = window.crearNube({DB: APP.DB, ST: APP.ST, alPerderFoto: (id) => window.ALIMENTACION.olvidar(id)});
  let ocupado = false, pendiente = false, error = null, ultima = 0, intento = 0, espera;

  // dos pestañas abiertas no sincronizan a la vez
  const enExclusiva = (f) => (navigator.locks ? navigator.locks.request('entreno-nube', f) : f());

  async function sincronizar() {
    clearTimeout(espera);
    if (!nube.repo) return;
    if (ocupado) { pendiente = true; return; }
    ocupado = true; pendiente = false; intento = Date.now(); pintar();
    try {
      await enExclusiva(() => nube.sincronizar(APP.recalcular));
      error = null; ultima = Date.now();
    } catch (e) { error = e; pendiente = true; if (!(e.status >= 0)) console.error(e); }
    ocupado = false; pintar();
    if (pendiente && !error) sincronizar();
  }
  // lo llama APP.guardar con las claves que acaban de cambiar
  function cambio(claves) {
    if (!nube.repo || !claves.some(window.FUSION.sincronizable)) return;
    pendiente = true;
    clearTimeout(espera); espera = setTimeout(sincronizar, TRAS_CAMBIO_MS);
  }

  function pintar() {
    const con = !!nube.repo, sinRed = error && error.status === 0;
    const chip = $('#n-chip');
    chip.textContent = !con ? 'sin conectar' : ocupado ? 'sincronizando' : sinRed ? 'sin conexión' : error ? 'con errores' : 'conectado';
    chip.className = `chip is-${!con || sinRed ? 'muted' : error ? 'bad' : 'ok'}`;
    $('#n-form').hidden = con; $('#n-estado').hidden = !con; $('#n-sync').disabled = ocupado;
    $('#copia-nota').textContent = con ? 'Tus datos se comparten entre tus dispositivos. Una copia te protege si borras algo por error.' : 'Tus datos solo están en este dispositivo. Guarda una copia por si cambias de móvil o borras el navegador.';
    if (!con) return;
    const hora = ultima ? new Date(ultima).toLocaleTimeString('es-ES', {hour: '2-digit', minute: '2-digit'}) : null;
    $('#n-texto').textContent = `Conectado a ${nube.repo}. ${hora ? `Al día a las ${hora}.` : 'Aún sin sincronizar desde que has abierto la app.'}${sinRed ? ' Sin conexión: lo nuevo se guarda aquí y se subirá después.' : error ? ` Error: ${error.message}` : ''}`;
  }

  $('#n-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const token = $('#n-token').value.trim(), b = $('#n-form button');
    if (!/^[\x21-\x7e]+$/.test(token)) { APP.toast('Pega el token de GitHub.'); return; }
    b.disabled = true;
    try { await nube.conectar($('#n-repo').value, token); } catch (e) { APP.toast(e.message); return; } finally { b.disabled = false; }
    $('#n-token').value = ''; error = null;
    APP.toast('Conectado. Uniendo tus datos…');
    await sincronizar();
    if (!error) APP.toast('Este dispositivo ya está al día');
  });
  $('#n-sync').addEventListener('click', sincronizar);
  async function desconectar() { clearTimeout(espera); pendiente = false; await nube.desconectar(); error = null; ultima = 0; pintar(); }
  $('#n-desconectar').addEventListener('click', async () => {
    if (!(await APP.confirmar('Desconectar', 'Este dispositivo deja de sincronizar y olvida el token. Tus datos siguen aquí, en GitHub y en tus otros dispositivos.', 'Desconectar'))) return;
    await desconectar(); APP.toast('Desconectado');
  });

  // foto de una comida apuntada en otro dispositivo; sin red o si aún no está, null y se reintenta al volver a pintar
  const foto = (id) => nube.foto(id).catch(() => null);

  window.NUBE = {conectado: () => !!nube.repo, cambio, desconectar, foto};
  (async () => {
    await APP.listo;
    await nube.abrir();
    pintar(); sincronizar();
    setInterval(() => { if (!document.hidden && Date.now() - intento > CADA_MS) sincronizar(); }, REVISION_MS);
    window.addEventListener('online', sincronizar);
    // al salir de la app se envía lo pendiente sin esperar; al volver se busca lo nuevo
    document.addEventListener('visibilitychange', () => { if (document.hidden ? pendiente : Date.now() - intento > MINIMO_MS) sincronizar(); });
  })();
})();
