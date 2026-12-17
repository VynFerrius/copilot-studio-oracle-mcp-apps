import test from 'node:test';
import assert from 'node:assert/strict';
import { createEntraValidator, protectedResourceMetadata } from './auth.mjs';
import { projectId, hitoId, noteText, lookupTerm, projectMetrics, portfolioSummary, pipelineSummary, reconcile } from './finance.mjs';

test('la validación Entra solo se activa con configuración completa y cabecera Bearer', async () => {
  assert.equal(createEntraValidator({ tenantId: 't', clientId: '', scope: 's' }), null);
  const validate = createEntraValidator({ tenantId: '00000000-0000-0000-0000-000000000000', clientId: 'c', scope: 's' });
  assert.equal(await validate(undefined), null);
  assert.equal(await validate('Basic abc'), null);
  await assert.rejects(() => validate('Bearer no-es-un-jwt'));
  const meta = protectedResourceMetadata({ publicMcpUrl: 'https://x/mcp', tenantId: 't', scopeUri: 'api://c/s' });
  assert.deepEqual(meta.authorization_servers, ['https://login.microsoftonline.com/t/v2.0']);
  assert.equal(meta.resource, 'https://x/mcp');
});

const pry002 = { PRESUPUESTO: 8200000, COSTE_REAL: 6200000, AVANCE_PCT: 71, FACTURADO: 5100000, COBRADO: 3900000 };
const pry003 = { PRESUPUESTO: 21500000, COSTE_REAL: 8100000, AVANCE_PCT: 47, FACTURADO: 9000000, COBRADO: 9000000 };

test('valida identificadores y textos antes de tocar Oracle', () => {
  assert.equal(projectId('PRY-002'), 'PRY-002');
  assert.equal(hitoId('HIT-005'), 'HIT-005');
  for (const bad of ["PRY-001' OR 1=1--", '', 'HIT-1']) assert.throws(() => projectId(bad), { status: 400 });
  assert.equal(noteText('  Revisado con el cliente  '), 'Revisado con el cliente');
  assert.throws(() => noteText('ok'), { status: 400 });
});

test('resuelve búsquedas por identificador o nombre y bloquea comodines e inyección', () => {
  assert.deepEqual(lookupTerm('pry-002', 'proyecto'), { id: 'PRY-002' });
  assert.deepEqual(lookupTerm(' ticketing ', 'proyecto'), { name: 'ticketing' });
  for (const bad of ["x' OR 1=1", '%', 'a', 'radar; DROP']) assert.throws(() => lookupTerm(bad, 'proyecto'), { status: 400 });
});

test('calcula margen, desviación y semáforo de un proyecto', () => {
  const m = projectMetrics(pry002, 2);
  assert.equal(m.ingresosReconocidos, 5822000);
  assert.equal(m.margenPct, -6.5);
  assert.equal(m.desviacionPts, 4.6);
  assert.equal(m.pendienteCobro, 1200000);
  assert.equal(m.semaforo, 'rojo');
  assert.equal(projectMetrics(pry003, 0).semaforo, 'verde');
  assert.equal(projectMetrics(pry003, 1).semaforo, 'ambar');
});

test('agrega cartera y pipeline ponderado sin contar lo ya ganado', () => {
  const projects = [pry002, pry003].map((p, i) => ({ ...p, metricas: projectMetrics(p, i ? 0 : 2) }));
  const opps = [
    { IMPORTE: 1000000, PROBABILIDAD: 50, FASE: 'Propuesta' },
    { IMPORTE: 2000000, PROBABILIDAD: 100, FASE: 'Ganada' },
  ];
  const s = portfolioSummary(projects, opps);
  assert.equal(s.pipelinePonderado, 500000);
  assert.equal(s.pipelineTotal, 1000000);
  assert.equal(s.enRiesgo, 1);
  const p = pipelineSummary(opps);
  assert.equal(p.ganado, 2000000);
  assert.equal(p.oportunidadesAbiertas, 1);
  assert.equal(p.porFase.length, 4);
});

test('cruza operacional y Data Warehouse explicitando que no son periodos equivalentes', () => {
  const m = projectMetrics(pry002, 2);
  const r = reconcile(m, pry002, { PERIODO: '2026-11', INGRESOS_ACUM: 5530900, COSTES_ACUM: 5890000, MARGEN_PCT: -6.49 });
  assert.equal(r.difIngresos, 291100);
  assert.equal(r.difCostes, 310000);
  assert.match(r.nota, /no son periodos equivalentes/);
});
