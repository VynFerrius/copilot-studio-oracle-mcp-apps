function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

const ID = { proyecto: /^PRY-\d{3}$/, hito: /^HIT-\d{3}$/, cliente: /^CLI-\d{3}$/ };
export const MERCADOS = ['Transporte', 'Defensa', 'Energía', 'Administración Pública'];
export const FASES = ['Cualificación', 'Propuesta', 'Negociación', 'Ganada'];

export function projectId(value) {
  if (!ID.proyecto.test(value ?? '')) invalid('Usa un identificador de proyecto con formato PRY-001.');
  return value;
}
export function hitoId(value) {
  if (!ID.hito.test(value ?? '')) invalid('Usa un identificador de hito con formato HIT-001.');
  return value;
}
export function noteText(value) {
  const text = String(value ?? '').trim();
  if (text.length < 3 || text.length > 500) invalid('El texto debe tener entre 3 y 500 caracteres.');
  return text;
}

// Accepts an exact ID (PRY-001 / CLI-001) or a free-text name fragment searched with bind variables.
export function lookupTerm(value, kind) {
  const text = String(value ?? '').trim();
  if (ID[kind].test(text.toUpperCase())) return { id: text.toUpperCase() };
  if (text.length < 2 || text.length > 80 || /[%_;'"\\]|--/.test(text)) {
    invalid(`Indica el ${kind} por su identificador (${kind === 'proyecto' ? 'PRY-001' : 'CLI-001'}) o por parte de su nombre.`);
  }
  return { name: text };
}

const round1 = n => Math.round(n * 10) / 10;

export function projectMetrics(p, alertas = 0) {
  const ingresos = p.PRESUPUESTO * p.AVANCE_PCT / 100;
  const margen = ingresos ? (1 - p.COSTE_REAL / ingresos) * 100 : 0;
  const consumo = p.COSTE_REAL / p.PRESUPUESTO * 100;
  const desviacion = consumo - p.AVANCE_PCT;
  const semaforo = margen < 0 || alertas >= 2 ? 'rojo' : margen < 8 || alertas >= 1 || desviacion > 5 ? 'ambar' : 'verde';
  return {
    ingresosReconocidos: Math.round(ingresos),
    margenPct: round1(margen),
    consumoPresupuestoPct: round1(consumo),
    desviacionPts: round1(desviacion),
    pendienteCobro: Math.round(p.FACTURADO - p.COBRADO),
    cartera: Math.round(p.PRESUPUESTO - ingresos),
    alertas,
    semaforo,
  };
}

export function portfolioSummary(projects, opportunities) {
  const ingresos = projects.reduce((t, p) => t + p.metricas.ingresosReconocidos, 0);
  const costes = projects.reduce((t, p) => t + p.COSTE_REAL, 0);
  const open = opportunities.filter(o => o.FASE !== 'Ganada');
  return {
    proyectos: projects.length,
    ingresosReconocidos: Math.round(ingresos),
    margenPct: ingresos ? round1((1 - costes / ingresos) * 100) : 0,
    cartera: projects.reduce((t, p) => t + p.metricas.cartera, 0),
    pendienteCobro: projects.reduce((t, p) => t + p.metricas.pendienteCobro, 0),
    alertas: projects.reduce((t, p) => t + p.metricas.alertas, 0),
    enRiesgo: projects.filter(p => p.metricas.semaforo === 'rojo').length,
    pipelinePonderado: Math.round(open.reduce((t, o) => t + o.IMPORTE * o.PROBABILIDAD / 100, 0)),
    pipelineTotal: open.reduce((t, o) => t + o.IMPORTE, 0),
  };
}

export function pipelineSummary(opportunities) {
  const byFase = FASES.map(fase => {
    const items = opportunities.filter(o => o.FASE === fase);
    return { fase, numero: items.length, importe: items.reduce((t, o) => t + o.IMPORTE, 0),
      ponderado: Math.round(items.reduce((t, o) => t + o.IMPORTE * o.PROBABILIDAD / 100, 0)) };
  });
  const open = opportunities.filter(o => o.FASE !== 'Ganada');
  return {
    oportunidadesAbiertas: open.length,
    total: open.reduce((t, o) => t + o.IMPORTE, 0),
    ponderado: Math.round(open.reduce((t, o) => t + o.IMPORTE * o.PROBABILIDAD / 100, 0)),
    ganado: byFase.find(f => f.fase === 'Ganada').importe,
    porFase: byFase,
  };
}

export function reconcile(metrics, project, lastClose) {
  return {
    periodoCierre: lastClose.PERIODO,
    ingresosOperacional: metrics.ingresosReconocidos,
    ingresosDW: lastClose.INGRESOS_ACUM,
    difIngresos: Math.round(metrics.ingresosReconocidos - lastClose.INGRESOS_ACUM),
    costesOperacional: project.COSTE_REAL,
    costesDW: lastClose.COSTES_ACUM,
    difCostes: Math.round(project.COSTE_REAL - lastClose.COSTES_ACUM),
    margenOperacional: metrics.margenPct,
    margenDW: lastClose.MARGEN_PCT,
    nota: 'El operacional incluye la actividad posterior al último cierre del Data Warehouse; no son periodos equivalentes.',
  };
}
