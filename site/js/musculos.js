/* Mapa muscular: reparte las series de fuerza por grupo según el nombre del ejercicio (español o inglés) y dibuja el cuerpo. */
(() => {
  const NOMBRE = {pecho: 'Pecho', hombro: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps', antebrazo: 'Antebrazos', abdomen: 'Abdomen', dorsal: 'Espalda', lumbar: 'Lumbares',
    gluteo: 'Glúteos', cuadriceps: 'Cuádriceps', femoral: 'Femorales', gemelo: 'Gemelos'};
  // El orden importa: gana la primera regla que coincide, de la más concreta a la más general.
  const REGLAS = [
    [/peso muerto|deadlift|good morning|buenos dias/, ['femoral', 'gluteo', 'lumbar']],
    [/hip thrust|glut|abduc|puente/, ['gluteo']],
    [/leg curl|curl femoral|curl de pierna|femoral|hamstring|nordic/, ['femoral']],
    [/calf|gemelo|soleo|pantorrilla|talones/, ['gemelo']],
    [/squat|sentadilla|leg press|prensa|lunge|zancada|step.?up|leg extension|extension(es)? de (pierna|cuadriceps)|split|wall ball|thruster/, ['cuadriceps', 'gluteo']],
    [/wrist|muneca|antebrazo|farmer|granjero/, ['antebrazo']],
    [/tricep|pushdown|skull|frances|fondos|\bdips?\b/, ['triceps']],
    [/leg raise|knee raise|elevacion(es)? de (pierna|rodilla)/, ['abdomen']],
    [/raise|elevacion|overhead|shoulder|hombro|militar|military|face pull|pajaro|rear delt|reverse fly|arnold/, ['hombro']],
    [/\brows?\b|\bremo|pull.?ups?|dominada|chin.?up|pull.?down|jalon|pullover/, ['dorsal', 'biceps']],
    [/curl|bicep/, ['biceps']],
    [/press|bench|chest|pecho|push.?up|flexion|fly|apertura|\bpec|cruce/, ['pecho', 'triceps']],
    [/crunch|plank|plancha|abdominal|\babs?\b|core|russian|dead bug|rueda|pallof|sit.?up/, ['abdomen']],
    [/back extension|lumbar|hiperext|hyperext|superman/, ['lumbar']],
  ];
  const plano = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const gruposDe = (ejercicio) => (REGLAS.find(([re]) => re.test(plano(ejercicio))) || [null, []])[1];

  /** series: [[ejercicio, kg, reps]] -> {total, porGrupo, sinGrupo} */
  function repartir(series) {
    const porGrupo = {}, sinGrupo = new Set();
    series.forEach(([ej]) => {
      const g = gruposDe(ej);
      if (!g.length) sinGrupo.add(ej);
      g.forEach((k) => { porGrupo[k] = (porGrupo[k] || 0) + 1; });
    });
    return {total: series.length, porGrupo, sinGrupo: [...sinGrupo]};
  }

  // medio cuerpo; la otra mitad es su espejo
  const SILUETA = 'M50 28 L45 29 Q43 36 33 38 Q19 41 17 56 L13 84 Q9 100 9 114 Q12 121 16 115 L24 88 L30 66 Q32 84 34 94 Q30 106 31 128 Q32 152 35 166 Q33 184 38 212 L46 212 Q46 186 47 166 L49.5 118 L50 118 Z';
  const elipse = (x, y, a, b, giro = 0) => ({t: 'ellipse', at: {cx: x, cy: y, rx: a, ry: b, transform: `rotate(${giro} ${x} ${y})`}});
  const trazo = (d) => ({t: 'path', at: {d}});
  const DELANTE = [['hombro', elipse(24, 48, 6.5, 8, 20)], ['pecho', trazo('M49 43 Q36 41 31 48 Q31 60 39 62 Q47 62 49 58 Z')], ['biceps', elipse(21.5, 68, 4.3, 10.5, 8)], ['antebrazo', elipse(16, 95, 4, 13, 10)],
    ['abdomen', trazo('M49 65 h-8 q-2 0 -2 2 v5 q0 2 2 2 h8 Z')], ['abdomen', trazo('M49 76 h-8 q-2 0 -2 2 v5 q0 2 2 2 h8 Z')], ['abdomen', trazo('M49 87 h-8 q-2 0 -1 3 l5 14 q2 3 4 3 Z')],
    ['cuadriceps', elipse(40, 136, 7.3, 25, -2)], ['gemelo', elipse(41, 186, 4.6, 16)]];
  const DETRAS = [['hombro', elipse(24, 48, 6.5, 8, 20)], ['dorsal', trazo('M49 40 Q36 42 31 52 Q32 72 38 82 L49 86 Z')], ['triceps', elipse(21.5, 68, 4.5, 11, 8)], ['antebrazo', elipse(16, 95, 4, 13, 10)],
    ['lumbar', trazo('M49 88 L39 85 Q37 92 38 97 L49 100 Z')], ['gluteo', elipse(41, 110, 8, 9)], ['femoral', elipse(40, 142, 7, 20, -2)], ['gemelo', elipse(41, 183, 5.4, 15)]];

  const NS = 'http://www.w3.org/2000/svg';
  const nodo = (t, at) => { const n = document.createElementNS(NS, t); Object.entries(at).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  function cuerpo(piezas, porGrupo, max, nombre) {
    const s = nodo('svg', {viewBox: '0 0 100 216', class: 'cuerpo', role: 'img', 'aria-label': nombre});
    s.append(nodo('ellipse', {cx: 50, cy: 15, rx: 8.5, ry: 11, class: 'silueta'}));
    ['', 'translate(100 0) scale(-1 1)'].forEach((transform) => {
      const g = nodo('g', transform ? {transform} : {});
      g.append(nodo('path', {d: SILUETA, class: 'silueta'}));
      piezas.forEach(([k, p]) => { const n = nodo(p.t, {...p.at, class: 'musculo'}); if (porGrupo[k]) { n.classList.add('activo'); n.style.fillOpacity = 0.3 + 0.7 * porGrupo[k] / max; } g.append(n); });
      s.append(g);
    });
    return s;
  }
  const dibujar = (porGrupo, max = Math.max(1, ...Object.values(porGrupo))) => [cuerpo(DELANTE, porGrupo, max, 'Cuerpo de frente'), cuerpo(DETRAS, porGrupo, max, 'Cuerpo de espaldas')];

  window.MUSCULOS = {NOMBRE, gruposDe, repartir, dibujar};
})();
