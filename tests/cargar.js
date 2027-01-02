// Carga los scripts del navegador (sin pantalla) en un contexto aislado con un `window` falso.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

module.exports = function cargar() {
  const ctx = vm.createContext({window: {}, btoa, TextEncoder, AbortSignal, setTimeout});
  for (const f of ['analysis.js', 'fuentes.js', 'musculos.js', 'kpi.js', 'nutricion.js', 'fusion.js', 'nube.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/js', f), 'utf8'), ctx, {filename: f});
  return ctx.window;
};
