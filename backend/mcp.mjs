import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { MERCADOS } from './finance.mjs';

const uri = 'ui://oracle-business/panel.html';
const ui = { ui: { resourceUri: uri } };
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ONE_PANEL = ' Devuelve un panel interactivo completo: es la ÚNICA herramienta que necesitas para esta pregunta.';

function failure(name, error) {
  console.error(JSON.stringify({ event: 'mcp_tool_failed', tool: name, code: error.code, status: error.status ?? 503 }));
  return { isError: true, content: [{ type: 'text',
    text: error.status ? error.message : 'Oracle no disponible. No se ha completado la operación.' }] };
}
// The model only needs a compact summary (used later by the skills to draft agendas); the panel receives structuredContent.
function brief(data) {
  const proj = p => `${p.PROYECTO_ID} ${p.NOMBRE} · ${p.MERCADO} · semáforo ${p.metricas.semaforo} · margen ${p.metricas.margenPct}% · avance ${p.AVANCE_PCT}% · alertas ${p.metricas.alertas}`;
  const opp = o => `${o.OPORTUNIDAD_ID} ${o.NOMBRE} · ${o.CLIENTE} · ${o.FASE} · ${o.IMPORTE} € · ${o.PROBABILIDAD}% · cierre ${o.FECHA_CIERRE}`;
  switch (data.vista) {
    case 'negocio': return { vista: data.vista, resumen: data.resumen, porMercado: data.porMercado, proyectos: data.proyectos.map(proj) };
    case 'proyecto': return { vista: data.vista, id: data.proyecto.PROYECTO_ID, nombre: data.proyecto.NOMBRE,
      cliente: data.proyecto.CLIENTE, mercado: data.proyecto.MERCADO, director: data.proyecto.DIRECTOR,
      presupuesto: data.proyecto.PRESUPUESTO, costeReal: data.proyecto.COSTE_REAL, avancePct: data.proyecto.AVANCE_PCT,
      facturado: data.proyecto.FACTURADO, cobrado: data.proyecto.COBRADO, fechaFin: data.proyecto.FECHA_FIN,
      metricas: data.proyecto.metricas, accion: data.accion,
      hitos: data.hitos.map(h => `${h.HITO_ID} ${h.NOMBRE} · ${h.FECHA_PREVISTA} · ${h.ESTADO}${h.DIAS_RETRASO ? ` +${h.DIAS_RETRASO} días` : ''} · ${h.IMPORTE} € · alerta ${h.REVISION}`),
      notas: data.notas.map(n => `${n.CREADO}: ${n.TEXTO}`),
      tendenciaMargenDW: data.cierres.map(c => `${c.PERIODO} ${c.MARGEN_PCT}%`), cruce: data.cruce };
    case 'cliente': return { vista: data.vista, cliente: data.cliente, resumen: data.resumen,
      proyectos: data.proyectos.map(proj), oportunidades: data.oportunidades.map(opp) };
    case 'pipeline': return { vista: data.vista, mercado: data.mercado, resumen: data.resumen,
      oportunidades: data.oportunidades.map(opp), proyectos: data.proyectos.map(proj) };
    default: return data;
  }
}
function success(data) {
  return { content: [{ type: 'text', text: JSON.stringify(brief(data)) }], structuredContent: data };
}
function requireConfirmation(args) {
  if (args.confirmado !== true) {
    const error = new Error('Falta la confirmación explícita del usuario. Muestra lo que se va a guardar y pide confirmación antes de escribir.');
    error.status = 400;
    throw error;
  }
}

export async function handleMcp(req, res, api, principal) {
  const server = new McpServer({ name: 'oracle-business', version: '3.1.0' });
  const peek = req.headers['user-agent'] ?? 'n/a';
  console.log(JSON.stringify({ event: 'mcp_request', ua: String(peek).slice(0, 80), auth: principal?.kind }));
  const tool = (name, description, inputSchema, annotations, fn) =>
    server.registerTool(name, { description, inputSchema, annotations, _meta: ui }, async args => {
      try { return success(await fn(args)); } catch (error) { return failure(name, error); }
    });

  tool('panel_negocio',
    'LECTURA. Panel ejecutivo del negocio en Oracle: ingresos reconocidos, margen, cartera pendiente, cobros, proyectos en riesgo (semáforo), reparto por mercado y pipeline ponderado. Úsala para preguntas generales: cómo va el negocio, qué reviso hoy, qué proyectos están en riesgo.' + ONE_PANEL,
    {}, readOnly, () => api.negocio());
  tool('ficha_proyecto',
    'LECTURA. Ficha completa de UN proyecto: presupuesto, avance frente a coste, margen, facturación y cobro, hitos y alertas, notas de seguimiento, tendencia mensual del Data Warehouse y cruce operacional frente a Data Warehouse. Acepta el identificador (PRY-002) o parte del nombre (ticketing). Úsala también para preguntas de tendencia, histórico o cruce de un proyecto.' + ONE_PANEL,
    { proyecto: z.string().min(2).max(80).describe('Identificador PRY-001 o parte del nombre del proyecto.') }, readOnly,
    args => api.proyecto(args.proyecto));
  tool('ficha_cliente',
    'LECTURA. Visión de cuenta de UN cliente: proyectos en curso con su semáforo, importe contratado, margen y oportunidades comerciales abiertas. Acepta el identificador (CLI-002) o parte del nombre (Ferrovías).' + ONE_PANEL,
    { cliente: z.string().min(2).max(80).describe('Identificador CLI-001 o parte del nombre del cliente.') }, readOnly,
    args => api.cliente(args.cliente));
  tool('pipeline_ventas',
    'LECTURA. Pipeline comercial: oportunidades por fase (Cualificación, Propuesta, Negociación, Ganada), importe total y ponderado por probabilidad, y principales oportunidades. Filtro opcional por mercado.' + ONE_PANEL,
    { mercado: z.enum(MERCADOS).optional().describe('Mercado opcional para filtrar.') }, readOnly,
    args => api.pipeline(args.mercado));
  tool('comprobar_oracle',
    'LECTURA. Comprueba la conexión real con Oracle y muestra la versión y el volumen de datos. No simula la respuesta.' + ONE_PANEL,
    {}, readOnly, () => api.health());

  const confirmado = z.boolean().describe('true SOLO después de que el usuario haya confirmado explícitamente esta escritura.');
  const writeThenShow = (action, message) => async args => {
    requireConfirmation(args);
    const id = await api.write(action, args);
    return { ...await api.proyecto(id), accion: { tipo: action, mensaje: message } };
  };
  tool('registrar_nota',
    'ESCRITURA en Oracle (FIN_OP.NOTAS). Añade una nota de seguimiento a un proyecto. Antes de llamarla muestra el proyecto y el texto exactos y pide confirmación; llama solo tras un sí explícito. Queda auditada con autor y fecha y devuelve la ficha actualizada.',
    { proyectoId: z.string().regex(/^PRY-\d{3}$/).describe('Identificador del proyecto, por ejemplo PRY-002.'),
      texto: z.string().min(3).max(500).describe('Texto literal de la nota.'), confirmado },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    writeThenShow('nota', 'Nota registrada en Oracle'));
  tool('resolver_alerta',
    'ESCRITURA en Oracle (FIN_OP.HITOS). Marca como resuelta la alerta abierta de un hito y guarda el comentario como nota auditada. Antes de llamarla muestra el hito y el comentario y pide confirmación; llama solo tras un sí explícito. Devuelve la ficha actualizada.',
    { hitoId: z.string().regex(/^HIT-\d{3}$/).describe('Identificador del hito, por ejemplo HIT-005.'),
      comentario: z.string().min(3).max(500).describe('Plan de acción o motivo del cierre.'), confirmado },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    writeThenShow('resolver', 'Alerta resuelta en Oracle'));

  server.registerResource('oracle-business-ui', uri, {
    mimeType: 'text/html;profile=mcp-app',
    _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: false } },
  }, async () => {
    const template = await readFile(new URL('./ui/index.html', import.meta.url), 'utf8');
    const script = await readFile(new URL('./ui/app.bundle.js', import.meta.url), 'utf8');
    return { contents: [{ uri, mimeType: 'text/html;profile=mcp-app',
      text: template.replace('/* APP_BUNDLE */', () => script.replaceAll('</script', '<\\/script')),
      _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: false } } }] };
  });

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  res.on('close', () => { void server.close().catch(error => console.error('MCP close failed', error.message)); });
  let body = '';
  for await (const chunk of req) body += chunk;
  let parsed;
  try { parsed = JSON.parse(body || 'null'); } catch { parsed = null; }
  const methods = [parsed].flat().filter(Boolean).map(m => (m.method === 'tools/call' ? `tools/call:${m.params?.name}` : m.method));
  console.log(JSON.stringify({ event: 'mcp_methods', methods }));
  await transport.handleRequest(req, res, parsed);
}
