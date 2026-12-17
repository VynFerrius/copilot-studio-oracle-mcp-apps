import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import oracledb from 'oracledb';
import { MERCADOS, projectId, hitoId, noteText, lookupTerm, projectMetrics, portfolioSummary, pipelineSummary, reconcile } from './finance.mjs';
import { handleMcp } from './mcp.mjs';
import { createEntraValidator, protectedResourceMetadata } from './auth.mjs';

for (const name of ['DB_PASSWORD', 'DB_WRITER_PASSWORD', 'API_PASSWORD', 'DB_CONNECT_STRING']) {
  if (!process.env[name]) throw new Error(`Falta ${name}`);
}
const expected = Buffer.from(process.env.API_PASSWORD);
// Optional: Microsoft Entra ID (used by Copilot Cowork plugins, which don't support API keys).
const entraConfig = {
  tenantId: process.env.ENTRA_TENANT_ID, clientId: process.env.ENTRA_CLIENT_ID, scope: process.env.ENTRA_SCOPE,
  extraAudience: process.env.ENTRA_SSO_APP_ID_URI,
};
const validateEntra = createEntraValidator(entraConfig);
const publicMcpUrl = process.env.PUBLIC_MCP_URL;
const metadataPath = '/.well-known/oauth-protected-resource/mcp';
const scopeUri = `${entraConfig.extraAudience || `api://${entraConfig.clientId}`}/${entraConfig.scope}`;
const pool = await oracledb.createPool({
  user: 'FIN_READER', password: process.env.DB_PASSWORD,
  connectString: process.env.DB_CONNECT_STRING, poolMin: 1, poolMax: 4, poolTimeout: 30,
});
// FIN_WRITER can only insert notes and update HITOS.REVISION; each write is committed together with its audit note.
const writerPool = await oracledb.createPool({
  user: 'FIN_WRITER', password: process.env.DB_WRITER_PASSWORD,
  connectString: process.env.DB_CONNECT_STRING, poolMin: 0, poolMax: 2, poolTimeout: 30,
});
const AUTHOR = 'Agente Copilot Studio (demo)';

async function query(sql, binds = {}) {
  const connection = await pool.getConnection();
  connection.callTimeout = 15000;
  try {
    const result = await connection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT, maxRows: 200 });
    return result.rows;
  } finally { await connection.close(); }
}
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
const meta = () => ({
  datos: 'FICTICIOS - demo',
  fuente: 'Oracle Database Free · FIN_OP (operacional) + FIN_DW (Data Warehouse)',
  corteOperacional: '2026-12-10',
  corteDW: '2026-11-30',
  consultadoUTC: new Date().toISOString(),
});

const PROJECT_SQL = `SELECT P.PROYECTO_ID, P.NOMBRE, P.CLIENTE_ID, C.NOMBRE CLIENTE, P.MERCADO, P.DIRECTOR,
  P.PRESUPUESTO, P.COSTE_REAL, P.AVANCE_PCT, P.FACTURADO, P.COBRADO, TO_CHAR(P.FECHA_FIN,'YYYY-MM-DD') FECHA_FIN,
  (SELECT COUNT(*) FROM FIN_OP.HITOS H WHERE H.PROYECTO_ID = P.PROYECTO_ID AND H.REVISION = 'SI') ALERTAS
  FROM FIN_OP.PROYECTOS P JOIN FIN_OP.CLIENTES C ON C.CLIENTE_ID = P.CLIENTE_ID`;
const OPP_SQL = `SELECT O.OPORTUNIDAD_ID, O.NOMBRE, O.CLIENTE_ID, C.NOMBRE CLIENTE, O.MERCADO, O.IMPORTE,
  O.PROBABILIDAD, O.FASE, TO_CHAR(O.FECHA_CIERRE,'YYYY-MM-DD') FECHA_CIERRE
  FROM FIN_OP.OPORTUNIDADES O JOIN FIN_OP.CLIENTES C ON C.CLIENTE_ID = O.CLIENTE_ID`;
const withMetrics = p => ({ ...p, metricas: projectMetrics(p, p.ALERTAS) });
const severity = { rojo: 0, ambar: 1, verde: 2 };

async function resolve(kind, term) {
  const t = lookupTerm(term, kind);
  const table = kind === 'proyecto' ? 'FIN_OP.PROYECTOS' : 'FIN_OP.CLIENTES';
  const key = kind === 'proyecto' ? 'PROYECTO_ID' : 'CLIENTE_ID';
  const rows = t.id
    ? await query(`SELECT ${key} ID, NOMBRE FROM ${table} WHERE ${key} = :id`, { id: t.id })
    : await query(`SELECT ${key} ID, NOMBRE FROM ${table} WHERE UPPER(NOMBRE) LIKE '%' || UPPER(:q) || '%' ORDER BY ${key}`, { q: t.name });
  if (!rows.length) fail(404, `No he encontrado ningún ${kind} que coincida con «${term}».`);
  return rows;
}

export async function health() {
  const rows = await query("SELECT VERSION_FULL FROM PRODUCT_COMPONENT_VERSION WHERE PRODUCT LIKE 'Oracle%' AND ROWNUM = 1");
  const [counts] = await query(`SELECT (SELECT COUNT(*) FROM FIN_OP.PROYECTOS) PROYECTOS,
    (SELECT COUNT(*) FROM FIN_OP.OPORTUNIDADES) OPORTUNIDADES, (SELECT COUNT(*) FROM FIN_DW.CIERRES) CIERRES FROM DUAL`);
  return { vista: 'estado', ...meta(), estado: 'Conectado', version: rows[0].VERSION_FULL, volumen: counts };
}

export async function negocio() {
  const proyectos = (await query(`${PROJECT_SQL} ORDER BY P.PROYECTO_ID`)).map(withMetrics)
    .sort((a, b) => severity[a.metricas.semaforo] - severity[b.metricas.semaforo] || b.PRESUPUESTO - a.PRESUPUESTO);
  const oportunidades = await query(`${OPP_SQL} ORDER BY O.IMPORTE * O.PROBABILIDAD DESC`);
  const porMercado = MERCADOS.map(mercado => ({
    mercado,
    ingresos: proyectos.filter(p => p.MERCADO === mercado).reduce((t, p) => t + p.metricas.ingresosReconocidos, 0),
    pipeline: Math.round(oportunidades.filter(o => o.MERCADO === mercado && o.FASE !== 'Ganada')
      .reduce((t, o) => t + o.IMPORTE * o.PROBABILIDAD / 100, 0)),
  }));
  return { vista: 'negocio', ...meta(), resumen: portfolioSummary(proyectos, oportunidades), porMercado, proyectos,
    oportunidades: oportunidades.filter(o => o.FASE !== 'Ganada').slice(0, 4) };
}

export async function proyecto(term) {
  const matches = await resolve('proyecto', term);
  if (matches.length > 1) return { vista: 'eleccion', ...meta(), tipo: 'proyecto', termino: term, opciones: matches };
  const id = matches[0].ID;
  const [p] = (await query(`${PROJECT_SQL} WHERE P.PROYECTO_ID = :id`, { id })).map(withMetrics);
  const hitos = await query(`SELECT HITO_ID, NOMBRE, TO_CHAR(FECHA_PREVISTA,'YYYY-MM-DD') FECHA_PREVISTA, IMPORTE,
    ESTADO, DIAS_RETRASO, REVISION FROM FIN_OP.HITOS WHERE PROYECTO_ID = :id ORDER BY FECHA_PREVISTA`, { id });
  const notas = await query(`SELECT NOTA_ID, HITO_ID, TIPO, TEXTO, AUTOR, TO_CHAR(CREADO,'YYYY-MM-DD HH24:MI') CREADO
    FROM FIN_OP.NOTAS WHERE PROYECTO_ID = :id ORDER BY NOTA_ID DESC FETCH FIRST 5 ROWS ONLY`, { id });
  const cierres = await query('SELECT * FROM FIN_DW.CIERRES WHERE PROYECTO_ID = :id ORDER BY PERIODO', { id });
  if (!cierres.length) fail(404, 'No hay cierres en el Data Warehouse para este proyecto.');
  return { vista: 'proyecto', ...meta(), proyecto: p, hitos, notas, cierres,
    cruce: reconcile(p.metricas, p, cierres.at(-1)) };
}

export async function cliente(term) {
  const matches = await resolve('cliente', term);
  if (matches.length > 1) return { vista: 'eleccion', ...meta(), tipo: 'cliente', termino: term, opciones: matches };
  const id = matches[0].ID;
  const [c] = await query('SELECT * FROM FIN_OP.CLIENTES WHERE CLIENTE_ID = :id', { id });
  const proyectos = (await query(`${PROJECT_SQL} WHERE P.CLIENTE_ID = :id ORDER BY P.PROYECTO_ID`, { id })).map(withMetrics);
  const oportunidades = await query(`${OPP_SQL} WHERE O.CLIENTE_ID = :id ORDER BY O.FECHA_CIERRE`, { id });
  return { vista: 'cliente', ...meta(), cliente: c, proyectos, oportunidades,
    resumen: { ...portfolioSummary(proyectos, oportunidades), contratado: proyectos.reduce((t, p) => t + p.PRESUPUESTO, 0) } };
}

export async function pipeline(mercado) {
  if (mercado && !MERCADOS.includes(mercado)) fail(400, `Mercado no válido. Usa: ${MERCADOS.join(', ')}.`);
  const oportunidades = mercado
    ? await query(`${OPP_SQL} WHERE O.MERCADO = :m ORDER BY O.IMPORTE * O.PROBABILIDAD DESC`, { m: mercado })
    : await query(`${OPP_SQL} ORDER BY O.IMPORTE * O.PROBABILIDAD DESC`);
  const proyectos = mercado
    ? (await query(`${PROJECT_SQL} WHERE P.MERCADO = :m ORDER BY P.PROYECTO_ID`, { m: mercado })).map(withMetrics)
    : [];
  return { vista: 'pipeline', ...meta(), mercado: mercado ?? null, resumen: pipelineSummary(oportunidades), oportunidades, proyectos };
}

export async function write(action, args, principal) {
  const author = principal?.kind === 'entra' ? `${principal.name} (Cowork)` : AUTHOR;
  const connection = await writerPool.getConnection();
  connection.callTimeout = 15000;
  try {
    let id;
    if (action === 'nota') {
      id = projectId(args.proyectoId);
      const texto = noteText(args.texto);
      const r = await connection.execute(`INSERT INTO FIN_OP.NOTAS (PROYECTO_ID, TIPO, TEXTO, AUTOR)
        SELECT PROYECTO_ID, 'NOTA', :texto, :autor FROM FIN_OP.PROYECTOS WHERE PROYECTO_ID = :id`, { texto, autor: author, id });
      if (r.rowsAffected !== 1) fail(404, 'Proyecto no encontrado.');
    } else if (action === 'resolver') {
      const hito = hitoId(args.hitoId);
      const texto = noteText(args.comentario);
      const owner = await connection.execute('SELECT PROYECTO_ID FROM FIN_OP.HITOS WHERE HITO_ID = :hito',
        { hito }, { outFormat: oracledb.OUT_FORMAT_OBJECT });
      if (!owner.rows.length) fail(404, 'Hito no encontrado.');
      id = owner.rows[0].PROYECTO_ID;
      const u = await connection.execute(`UPDATE FIN_OP.HITOS SET REVISION = 'RESUELTA'
        WHERE HITO_ID = :hito AND REVISION = 'SI'`, { hito });
      if (u.rowsAffected !== 1) fail(409, 'Ese hito no tiene ninguna alerta abierta.');
      await connection.execute(`INSERT INTO FIN_OP.NOTAS (PROYECTO_ID, HITO_ID, TIPO, TEXTO, AUTOR)
        VALUES (:id, :hito, 'ALERTA_RESUELTA', :texto, :autor)`, { id, hito, texto, autor: author });
    } else {
      fail(400, 'Operación de escritura no soportada.');
    }
    await connection.commit();
    console.log(JSON.stringify({ event: 'write_committed', action, proyectoId: id }));
    return id;
  } catch (error) {
    await connection.rollback().catch(e => console.error('Rollback failed', e.message));
    throw error;
  } finally { await connection.close(); }
}

const restRoutes = {
  '/health': () => health(),
  '/negocio': () => negocio(),
  '/proyecto': url => proyecto(url.searchParams.get('q')),
  '/cliente': url => cliente(url.searchParams.get('q')),
  '/pipeline': url => pipeline(url.searchParams.get('mercado') || undefined),
};

async function authenticate(req) {
  const key = Buffer.from(String(req.headers['x-api-key'] ?? ''));
  if (key.length === expected.length && timingSafeEqual(key, expected)) return { kind: 'apikey' };
  if (validateEntra && req.headers.authorization) {
    try { return await validateEntra(req.headers.authorization); }
    catch (error) { console.warn(JSON.stringify({ event: 'entra_token_rejected', reason: error.code ?? error.message })); }
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === metadataPath && req.method === 'GET' && validateEntra && publicMcpUrl) {
    return res.end(JSON.stringify(protectedResourceMetadata({ publicMcpUrl, tenantId: entraConfig.tenantId, scopeUri })));
  }
  const principal = await authenticate(req);
  if (!principal) {
    console.warn(JSON.stringify({ event: 'unauthenticated', method: req.method, path,
      ua: String(req.headers['user-agent'] ?? '').slice(0, 120), bearer: /^Bearer\s/i.test(req.headers.authorization ?? '') }));
    const challenge = validateEntra && publicMcpUrl
      ? { 'WWW-Authenticate': `Bearer resource_metadata="${new URL(metadataPath, publicMcpUrl)}", scope="${scopeUri}"` } : {};
    res.writeHead(401, challenge);
    return res.end(JSON.stringify({ error: 'Autenticacion requerida.' }));
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/mcp') {
    try {
      return await handleMcp(req, res, {
        health, negocio, proyecto, cliente, pipeline,
        write: (action, args) => write(action, args, principal),
      }, principal);
    }
    catch (error) {
      console.error(JSON.stringify({ event: 'mcp_transport_failed', message: error.message }));
      if (!res.headersSent) res.writeHead(500);
      if (!res.writableEnded) res.end(JSON.stringify({ error: 'Error de transporte MCP.' }));
      return;
    }
  }
  const handler = restRoutes[url.pathname];
  if (req.method !== 'GET' || !handler) {
    res.writeHead(handler ? 405 : 404);
    return res.end(JSON.stringify({ error: handler ? 'Solo lectura.' : 'Ruta no encontrada.' }));
  }
  try {
    res.end(JSON.stringify(await handler(url)));
  } catch (error) {
    console.error(JSON.stringify({ event: 'request_failed', code: error.code, status: error.status ?? 503 }));
    res.statusCode = error.status ?? 503;
    res.end(JSON.stringify({ error: error.status ? error.message : 'Oracle no disponible. Reintenta o revisa el servicio.' }));
  }
});
server.listen(8080, '0.0.0.0', () => console.log('API Oracle iniciada en 8080'));
process.on('SIGTERM', () => server.close(async () => { await pool.close(5); await writerPool.close(5); process.exit(0); }));
