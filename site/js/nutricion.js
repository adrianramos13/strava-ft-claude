/* Alimentación: cálculos puros (macros, objetivos, cumplimiento, recomendaciones). Sin pantalla ni red: se prueba con node --test. */
(() => {
  const NUTRIENTES = ['kcal', 'proteina', 'carbo', 'grasa', 'fibra'];
  const METRICAS = [...NUTRIENTES, 'agua'];
  const ETIQUETA = {kcal: 'Calorías', proteina: 'Proteínas', carbo: 'Carbohidratos', grasa: 'Grasas', fibra: 'Fibra', agua: 'Agua'};
  const UNIDAD = {kcal: 'kcal', proteina: 'g', carbo: 'g', grasa: 'g', fibra: 'g', agua: 'ml'};
  // hasta: minuto del día en que termina la franja; «otros» solo se elige a mano
  const FRANJAS = [{id: 'desayuno', nombre: 'Desayuno', hasta: 11 * 60}, {id: 'media_manana', nombre: 'Media mañana', hasta: 12 * 60 + 30},
    {id: 'comida', nombre: 'Comida', hasta: 16 * 60}, {id: 'merienda', nombre: 'Merienda', hasta: 19 * 60}, {id: 'cena', nombre: 'Cena', hasta: 24 * 60},
    {id: 'otros', nombre: 'Otros', hasta: null}];
  // gasto por hora y kilo (tablas de referencia de actividad física); se usa solo para estimar el entreno
  const MET = {run: 9.8, hyrox: 8, strength: 5, bike: 7.5, swim: 8, walk: 3.5, other: 5};
  const FACTOR_DIARIO = {sedentario: 1.2, ligero: 1.3, moderado: 1.4, alto: 1.5};  // vida diaria, sin contar el entreno
  const FACTOR_OBJETIVO = {perder: 0.8, mantener: 1, ganar: 1.1};
  const PROTEINA_G_KG = {perder: 2, mantener: 1.6, ganar: 1.8};
  const VENTANA_DIAS = 28;
  const DIA = 864e5;

  const redondear = (n, d = 0) => { const f = 10 ** d; return Math.round(n * f) / f; };
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  // ------------------------------------------------------------ fechas (YYYY-MM-DD, en el día local, como el resto de la app)
  const aDate = (iso) => new Date(`${iso}T00:00:00Z`);
  const fechaIso = (d) => d.toISOString().slice(0, 10);
  const sumarDias = (iso, n) => fechaIso(new Date(aDate(iso).getTime() + n * DIA));
  const lunesDe = (iso) => sumarDias(iso, -((aDate(iso).getUTCDay() + 6) % 7));
  const rangoDias = (hasta, n) => Array.from({length: n}, (_, i) => sumarDias(hasta, i - n + 1));
  const franjaPara = (hora) => {
    const [h, m] = String(hora || '').split(':').map(Number), minutos = (h || 0) * 60 + (m || 0);
    return (FRANJAS.find((f) => f.hasta != null && minutos < f.hasta) || FRANJAS[FRANJAS.length - 2]).id;
  };
  const edadDesde = (nacimiento, hoy) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento || '')) return null;
    const [y, m, d] = hoy.split('-').map(Number), [ny, nm, nd] = nacimiento.split('-').map(Number);
    return y - ny - ((m < nm || (m === nm && d < nd)) ? 1 : 0);
  };

  // ------------------------------------------------------------ alimentos y comidas
  // gramos y valores por 100 g: cada cantidad sale de multiplicar, así que corregir los gramos lo recalcula todo
  const aporte = (x) => { const f = (x.gramos || 0) / 100; return Object.fromEntries(NUTRIENTES.map((n) => [n, (x.per100 && x.per100[n] != null ? x.per100[n] : 0) * f])); };
  const CERO = Object.fromEntries(METRICAS.map((m) => [m, 0]));
  const sumar = (lista) => lista.reduce((t, f) => Object.fromEntries(METRICAS.map((m) => [m, t[m] + (f[m] || 0)])), CERO);
  const totalesComida = (c) => sumar(c.alimentos.map(aporte));
  const nuevoAlimento = (o = {}) => ({id: uid(), nombre: o.nombre || '', gramos: o.gramos ?? 100, grupo: o.grupo ?? null,
    per100: o.per100 === undefined ? {kcal: 0, proteina: 0, carbo: 0, grasa: 0, fibra: 0} : o.per100, fuente: o.fuente || 'manual', ref: o.ref ?? null, confianza: o.confianza ?? null, candidatos: o.candidatos || []});

  // respuesta de la IA → alimentos para revisar; cada ingrediente cuenta como un alimento del mismo grupo
  const desdeAnalisis = (alimentos) => alimentos.flatMap((a) => {
    const hojas = a.ingredientes && a.ingredientes.length ? a.ingredientes.map((i) => ({...i, grupo: a.nombre})) : [{...a, grupo: null}];
    return hojas.map((h) => {
      const [mejor] = h.candidatos || [];
      return nuevoAlimento({nombre: h.nombre, gramos: h.gramos, grupo: h.grupo, confianza: h.confianza || null, candidatos: h.candidatos || [],
        per100: mejor ? mejor.per100 : null, fuente: mejor ? 'usda' : 'ia', ref: mejor ? {descripcion: mejor.descripcion, fdcId: mejor.fdcId} : null});
    });
  });

  const validarComida = (c) => {
    if (!c.alimentos.length) return 'Añade al menos un alimento.';
    const sinNombre = c.alimentos.find((a) => !a.nombre.trim());
    if (sinNombre) return 'Pon nombre a todos los alimentos.';
    const sinGramos = c.alimentos.find((a) => !(a.gramos > 0));
    return sinGramos ? `Revisa los gramos de ${sinGramos.nombre}.` : null;
  };

  // alimentos ya usados, con sus valores: lo que el usuario come de verdad es la base de las recomendaciones
  const historialAlimentos = (comidas) => {
    const porNombre = new Map();
    comidas.forEach((c) => c.alimentos.forEach((a) => { if (a.per100) porNombre.set(a.nombre.trim().toLowerCase(), a); }));
    return [...porNombre.values()];
  };

  // ------------------------------------------------------------ días, objetivos y gasto de entreno
  const tipoDia = (dia, acts, forzados = {}) => forzados[dia] || (acts.some((a) => a.min > 0 && fechaIso(a.d) === dia) ? 'entreno' : 'descanso');
  const objetivosDia = (nutri, dia, acts) => (nutri.objetivos ? nutri.objetivos[tipoDia(dia, acts, nutri.forzados)] : null);
  const kcalEntreno = (acts, peso, hoy) => {
    const desde = sumarDias(hoy, -VENTANA_DIAS), sesiones = acts.filter((a) => a.min > 0 && fechaIso(a.d) > desde && fechaIso(a.d) <= hoy);
    return sesiones.length ? sesiones.reduce((t, a) => t + (MET[a.sport] || MET.other) * peso * a.min / 60, 0) / sesiones.length : null;
  };
  const gastoDia = (acts, peso, dia) => acts.filter((a) => a.min > 0 && fechaIso(a.d) === dia)
    .reduce((t, a) => t + (MET[a.sport] || MET.other) * (peso || 0) * a.min / 60, 0);
  const horasSemana = (acts, hoy) => {
    const desde = sumarDias(hoy, -VENTANA_DIAS);
    return acts.filter((a) => fechaIso(a.d) > desde && fechaIso(a.d) <= hoy).reduce((t, a) => t + a.min, 0) / 60 / (VENTANA_DIAS / 7);
  };
  const nivelAuto = (horas) => (horas < 2 ? 'sedentario' : horas < 4 ? 'ligero' : horas < 7 ? 'moderado' : 'alto');
  const basal = ({sexo, edad, altura_cm, peso_kg}) => 10 * peso_kg + 6.25 * altura_cm - 5 * edad + (sexo === 'h' ? 5 : sexo === 'm' ? -161 : -78);

  // reparto de macros: proteína por kilo según el objetivo, grasa al 25 % de las calorías y el resto en carbohidratos
  function macros(kcal, p, tipo) {
    const kc = redondear(kcal, -1), proteina = Math.round(PROTEINA_G_KG[p.objetivo] * p.peso_kg), grasa = Math.round(kc * 0.25 / 9);
    return {kcal: kc, proteina, carbo: Math.max(0, Math.round((kc - proteina * 4 - grasa * 9) / 4)), grasa,
      fibra: Math.max(25, Math.round(kc / 1000 * 14)), agua: Math.round((35 * p.peso_kg + (tipo === 'entreno' ? 500 : 0)) / 50) * 50};
  }
  const NOMBRE_CAMPO = {sexo: 'sexo', edad: 'fecha de nacimiento (en Perfil)', altura_cm: 'altura (en Perfil)', peso_kg: 'peso (en Perfil o en tu reloj)'};

  /** Propuesta de objetivos para día de entreno y de descanso. Si falta algún dato, devuelve error en lugar de adivinar. */
  function sugerir(p, acts, hoy) {
    const faltan = Object.keys(NOMBRE_CAMPO).filter((k) => !p[k]);
    if (faltan.length) return {error: `Falta: ${faltan.map((k) => NOMBRE_CAMPO[k]).join(', ')}.`};
    const horas = horasSemana(acts, hoy), nivel = p.nivel && p.nivel !== 'auto' ? p.nivel : nivelAuto(horas);
    const descanso = basal(p) * FACTOR_DIARIO[nivel], sesion = kcalEntreno(acts, p.peso_kg, hoy), k = FACTOR_OBJETIVO[p.objetivo] || 1;
    const notas = sesion ? [] : ['Aún no tienes entrenos recientes: el día de entreno no suma energía extra.'];
    return {nivel, horas, sesion, notas, objetivos: {entreno: macros((descanso + (sesion || 0)) * k, p, 'entreno'), descanso: macros(descanso * k, p, 'descanso')}};
  }

  // ------------------------------------------------------------ cumplimiento
  // 100 = exacto en todo; cada métrica pierde puntos al alejarse del objetivo, por encima o por debajo
  const puntuar = (total, obj) => {
    const ms = METRICAS.filter((m) => obj[m] > 0);
    return ms.length ? Math.round(100 * ms.reduce((s, m) => s + Math.max(0, 1 - Math.abs(total[m] / obj[m] - 1)), 0) / ms.length) : null;
  };
  // «alcanzado»: calorías entre el 90 y el 110 % y al menos el 95 % de la proteína
  const alcanzado = (total, obj) => obj.kcal > 0 && total.kcal / obj.kcal >= 0.9 && total.kcal / obj.kcal <= 1.1 && (!(obj.proteina > 0) || total.proteina >= 0.95 * obj.proteina);
  const pendiente = (total, obj) => Object.fromEntries(METRICAS.map((m) => [m, obj[m] > 0 ? redondear(obj[m] - total[m], 0) : null]));

  /** Resumen de un día: totales (con agua), tipo de día, objetivos y cumplimiento. */
  function resumenDia(dia, comidas, agua, nutri, acts) {
    const cs = comidas.filter((c) => c.dia === dia), total = {...sumar(cs.map(totalesComida)), agua: agua.filter((a) => a.dia === dia).reduce((t, a) => t + a.ml, 0)};
    const obj = objetivosDia(nutri, dia, acts), con = cs.length > 0;
    return {dia, comidas: cs.length, total, tipo: tipoDia(dia, acts, nutri.forzados), obj, puntuacion: con && obj ? puntuar(total, obj) : null, alcanzado: con && obj ? alcanzado(total, obj) : false};
  }
  // medias solo de los días con comidas apuntadas: un día sin registrar no cuenta como cero
  function medias(resumenes) {
    const con = resumenes.filter((r) => r.comidas);
    if (!con.length) return null;
    const suma = sumar(con.map((r) => r.total));
    return {dias: con.length, ...Object.fromEntries(METRICAS.map((m) => [m, suma[m] / con.length]))};
  }

  // ------------------------------------------------------------ recomendaciones
  const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  /** dias: resúmenes en orden, el último es hoy. Devuelve frases en lenguaje llano. */
  function recomendaciones(dias) {
    const hoy = dias[dias.length - 1], out = [];
    if (hoy.obj && hoy.comidas) {
      const falta = hoy.obj.proteina - hoy.total.proteina;
      if (hoy.obj.proteina && falta > 0.15 * hoy.obj.proteina) out.push(`Hoy llevas poca proteína. Te faltan ${redondear(falta)} g para alcanzar tu objetivo (${hoy.obj.proteina} g).`);
      if (hoy.obj.grasa && hoy.total.grasa > hoy.obj.grasa * 1.1) out.push(`Hoy llevas ${redondear(hoy.total.grasa)} g de grasa, por encima de tu objetivo (${hoy.obj.grasa} g).`);
      if (hoy.tipo === 'entreno' && hoy.obj.carbo && hoy.total.carbo < hoy.obj.carbo * 0.8) out.push(`Es día de entreno y te faltan ${redondear(hoy.obj.carbo - hoy.total.carbo)} g de carbohidratos para cubrir el gasto.`);
    }
    if (!hoy.comidas) out.push('Hoy aún no has apuntado comidas.');
    const tres = dias.slice(-3);
    if (tres.length === 3 && tres.every((d) => d.obj && d.obj.grasa && d.comidas && d.total.grasa > d.obj.grasa * 1.1)) out.push('Has superado tu objetivo de grasas durante tres días seguidos.');
    const semana = dias.slice(-7).filter((d) => d.comidas), antes = dias.slice(-14, -7).filter((d) => d.comidas);
    const objSemana = [...dias].reverse().find((d) => d.obj);
    if (semana.length >= 2 && objSemana && objSemana.obj.fibra) {
      const fibra = media(semana.map((d) => d.total.fibra));
      if (fibra < 0.8 * objSemana.obj.fibra) out.push(`Tu consumo de fibra está siendo bajo esta semana: de media ${redondear(fibra)} g frente a ${objSemana.obj.fibra} g.`);
    }
    if (semana.length >= 2 && antes.length >= 2) {
      const antes1 = media(antes.map((d) => d.total.proteina)), ahora = media(semana.map((d) => d.total.proteina));
      if (antes1 > 0) {
        const cambio = (ahora - antes1) / antes1;
        if (cambio >= 0.1) out.push(`Tu ingesta de proteínas ha mejorado un ${redondear(cambio * 100)} % respecto a la semana anterior.`);
        if (cambio <= -0.1) out.push(`Tu ingesta de proteínas ha bajado un ${redondear(-cambio * 100)} % respecto a la semana anterior.`);
      }
    }
    return out.slice(0, 5);
  }

  /** Qué comer a continuación, con lo que ya comes (de tu historial) que mejor encaja con lo que te falta. */
  function sugerirComida(falta, historial) {
    const proteina = falta.proteina > 0 && falta.proteina >= 15, carbo = !proteina && falta.carbo > 0 && falta.carbo >= 20;
    if (!proteina && !carbo) return null;
    const m = proteina ? 'proteina' : 'carbo';
    const cand = historial.filter((a) => a.per100 && (a.per100[m] || 0) >= (proteina ? 10 : 15))
      .map((a) => ({nombre: a.nombre, valor: a.per100[m], puntos: proteina ? a.per100.proteina / Math.max(1, a.per100.kcal) : a.per100.carbo / (1 + (a.per100.grasa || 0))}))
      .sort((x, y) => y.puntos - x.puntos).slice(0, 3);
    return cand.length ? {macro: m, faltan: redondear(falta[m]), alimentos: cand} : null;
  }

  window.NUTRI = {NUTRIENTES, METRICAS, ETIQUETA, UNIDAD, FRANJAS, MET, FACTOR_DIARIO, FACTOR_OBJETIVO, PROTEINA_G_KG,
    redondear, uid, fechaIso, sumarDias, lunesDe, rangoDias, aDate, franjaPara, edadDesde,
    aporte, sumar, totalesComida, nuevoAlimento, desdeAnalisis, validarComida, historialAlimentos,
    tipoDia, objetivosDia, kcalEntreno, gastoDia, horasSemana, nivelAuto, basal, macros, sugerir,
    puntuar, alcanzado, pendiente, resumenDia, medias, recomendaciones, sugerirComida};
})();
