import { App } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Oráculo de Negocio', version: '3.0.0' }, {});
const SVG = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);
const eur = v => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always', maximumFractionDigits: 0 }).format(v);
const meur = v => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v / 1e6)} M€`;
const pct = v => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(v)} %`;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const monthLabel = periodo => MONTHS[Number(periodo.slice(5, 7)) - 1];
const clean = name => name.replace(/\s*\(demo\)/i, '');
const initials = name => clean(name).split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const LIGHT = { rojo: '🔴', ambar: '🟠', verde: '🟢' };
const LIGHT_TEXT = { rojo: 'En riesgo', ambar: 'Vigilar', verde: 'En plan' };
const MARKET_ICON = { Transporte: '✈️', Defensa: '🛡️', 'Energía': '⚡', 'Administración Pública': '🏛️' };

let data = null;
let tab = 'resumen';
let pending = null;
let busy = false;

function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return node;
}
function s(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids.flat().filter(Boolean));
  return node;
}

/* Navigation buttons continue the conversation: the host sends the prompt and the agent answers with one new panel. */
async function ask(prompt, fallback) {
  if (busy) return;
  busy = true;
  setStatus('Enviando a la conversación…');
  try {
    const r = await app.sendMessage({ role: 'user', content: [{ type: 'text', text: prompt }] });
    if (r?.isError) throw new Error('El host rechazó el mensaje');
    setStatus('Pregunta enviada al agente');
  } catch (error) {
    console.warn('sendMessage failed, refreshing in place', error.message);
    busy = false;
    if (fallback) { await call(fallback.tool, fallback.args ?? {}); return; }
    setStatus('No se pudo enviar la pregunta.', true);
  } finally { busy = false; }
}
const next = (label, prompt, fallback, cls = '') => h('button', { class: `chip ${cls}`, onclick: () => void ask(prompt, fallback), text: label });

/* ---------------- Negocio ---------------- */
function marketBars(rows) {
  const max = Math.max(1, ...rows.map(r => Math.max(r.ingresos, r.pipeline)));
  return h('div', { class: 'markets' }, rows.map(r => h('button', { class: 'market', title: `Revisar el mercado de ${r.mercado}`,
    onclick: () => void ask(`Revisa el mercado de ${r.mercado}`, { tool: 'pipeline_ventas', args: { mercado: r.mercado } }) },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('strong', { text: `${MARKET_ICON[r.mercado] ?? ''} ${r.mercado}` }), h('span', { class: 'soft num', text: `${meur(r.ingresos)} ›` })),
    h('div', { class: 'bar2' }, h('i', { class: 'a', style: `width:${r.ingresos / max * 100}%` })),
    h('div', { class: 'bar2' }, h('i', { class: 'b', style: `width:${r.pipeline / max * 100}%` })),
    h('div', { class: 'soft', style: 'font-size:11px', text: `Pipeline ponderado ${meur(r.pipeline)}` }))));
}
function renderNegocio(d) {
  const r = d.resumen;
  return [
    h('section', { class: 'card hero' },
      h('div', {},
        h('div', { class: 'eyebrow', text: 'Panel de negocio · Oracle ERP + Data Warehouse' }),
        h('div', { class: 'big num', text: meur(r.ingresosReconocidos) }),
        h('div', { class: 'muted', text: `ingresos reconocidos en ${r.proyectos} proyectos · margen ${pct(r.margenPct)}` })),
      h('div', { class: 'kpis' },
        kpi('Cartera pendiente', meur(r.cartera)),
        kpi('Pipeline ponderado', meur(r.pipelinePonderado)),
        kpi('Pendiente de cobro', meur(r.pendienteCobro)),
        kpi('Alertas abiertas', String(r.alertas), r.alertas ? 'warn' : ''))),
    h('section', { class: 'cols' },
      h('div', { class: 'card' }, h('h2', { text: 'Proyectos · ordenados por riesgo' }),
        h('div', { class: 'list' }, d.proyectos.map(p => h('button', {
          class: 'item', onclick: () => void ask(`Abre el proyecto ${p.PROYECTO_ID}`, { tool: 'ficha_proyecto', args: { proyecto: p.PROYECTO_ID } }) },
        h('span', { class: 'light', text: LIGHT[p.metricas.semaforo], title: LIGHT_TEXT[p.metricas.semaforo] }),
        h('div', { class: 'grow' }, h('strong', { text: p.NOMBRE }), h('div', { class: 'soft', text: `${clean(p.CLIENTE)} · ${p.MERCADO}` })),
        h('div', { class: 'right' }, h('div', { class: `num ${p.metricas.margenPct < 0 ? 'neg' : ''}`, text: pct(p.metricas.margenPct) }), h('div', { class: 'soft', text: 'margen' })),
        h('span', { class: 'go', text: '›' }))))),
      h('div', { class: 'card' }, h('h2', { text: 'Mercados · ingresos vs pipeline' }), marketBars(d.porMercado),
        h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw a' }), 'Ingresos reconocidos'), h('span', {}, h('i', { class: 'sw b' }), 'Pipeline ponderado')))),
    h('div', { class: 'actions' },
      d.proyectos[0] && next(`${LIGHT.rojo} Analizar ${d.proyectos[0].NOMBRE}`, `Analiza el proyecto ${d.proyectos[0].PROYECTO_ID}`, { tool: 'ficha_proyecto', args: { proyecto: d.proyectos[0].PROYECTO_ID } }, 'primary'),
      next('📈 Ver pipeline comercial', 'Enséñame el pipeline comercial', { tool: 'pipeline_ventas' }),
      next('🛡️ Mercado de Defensa', '¿Cómo va el pipeline de Defensa?', { tool: 'pipeline_ventas', args: { mercado: 'Defensa' } }))];
}
const kpi = (label, value, cls = '') => h('div', { class: `kpi ${cls}` }, h('span', { class: 'muted', text: label }), h('strong', { class: 'num', text: value }));

/* ---------------- Proyecto ---------------- */
function progressVsCost(m, p) {
  return h('div', { class: 'pvc' },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { text: 'Avance físico' }), h('strong', { class: 'num', text: pct(p.AVANCE_PCT) })),
    h('div', { class: 'meter' }, h('i', { style: `width:${p.AVANCE_PCT}%` })),
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { text: 'Presupuesto consumido' }), h('strong', { class: 'num', text: pct(m.consumoPresupuestoPct) })),
    h('div', { class: `meter ${m.desviacionPts > 0 ? 'warn' : 'ok'}` }, h('i', { style: `width:${Math.min(m.consumoPresupuestoPct, 100)}%` })),
    h('div', { class: m.desviacionPts > 0 ? 'neg' : 'pos', style: 'font-size:12px',
      text: m.desviacionPts > 0 ? `▲ El coste va ${pct(m.desviacionPts)} por delante del avance` : `✓ El coste va ${pct(-m.desviacionPts)} por detrás del avance` }));
}
function lineChart(rows) {
  const W = 620, H = 200, P = { l: 48, r: 16, t: 14, b: 26 };
  const vals = rows.map(r => r.MARGEN_PCT);
  const lo = Math.min(0, ...vals) - 2, hi = Math.max(...vals) + 2;
  const x = i => P.l + i * (W - P.l - P.r) / (rows.length - 1);
  const y = v => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b);
  const path = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.MARGEN_PCT)}`).join(' ');
  return s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Evolución del margen' },
    s('line', { class: 'zero', x1: P.l, x2: W - P.r, y1: y(0), y2: y(0) }),
    s('text', { x: P.l - 6, y: y(0) + 4, 'text-anchor': 'end' }, '0 %'),
    s('text', { x: P.l - 6, y: y(hi - 2) + 4, 'text-anchor': 'end' }, pct(hi - 2)),
    s('path', { class: 'area', d: `${path} L${x(rows.length - 1)},${y(lo)} L${x(0)},${y(lo)} Z` }),
    s('path', { class: 'line', d: path }),
    ...rows.map((r, i) => s('circle', { class: `pt ${r.MARGEN_PCT < 0 ? 'neg' : ''}`, cx: x(i), cy: y(r.MARGEN_PCT), r: 4 }, s('title', {}, `${r.PERIODO}: ${pct(r.MARGEN_PCT)}`))),
    ...rows.map((r, i) => s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, monthLabel(r.PERIODO))));
}
function revenueBars(rows) {
  const W = 620, H = 130, max = Math.max(...rows.map(r => Math.max(r.INGRESOS_ACUM, r.COSTES_ACUM)));
  const slot = W / rows.length, bw = Math.min(22, slot / 4);
  return s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Ingresos y costes acumulados' },
    ...rows.map((r, i) => {
      const cx = slot * i + slot / 2, hi = r.INGRESOS_ACUM / max * (H - 26), hc = r.COSTES_ACUM / max * (H - 26);
      return [s('rect', { class: 'inc', x: cx - bw - 2, y: H - 18 - hi, width: bw, height: hi, rx: 4 }, s('title', {}, `Ingresos ${eur(r.INGRESOS_ACUM)}`)),
        s('rect', { class: 'cost', x: cx + 2, y: H - 18 - hc, width: bw, height: hc, rx: 4 }, s('title', {}, `Costes ${eur(r.COSTES_ACUM)}`)),
        s('text', { x: cx, y: H - 3, 'text-anchor': 'middle' }, monthLabel(r.PERIODO))];
    }).flat());
}
function tabResumen(d) {
  const p = d.proyecto, m = p.metricas;
  return [
    h('section', { class: 'tiles' },
      tile('💶', 'Presupuesto', meur(p.PRESUPUESTO)),
      tile('📊', 'Ingresos reconocidos', meur(m.ingresosReconocidos)),
      tile('🧾', 'Facturado / cobrado', `${meur(p.FACTURADO)} / ${meur(p.COBRADO)}`, m.pendienteCobro ? `Pendiente ${meur(m.pendienteCobro)}` : 'Todo cobrado'),
      tile('🗓️', 'Fin previsto', p.FECHA_FIN)),
    h('section', { class: 'cols' },
      h('div', { class: 'card' }, h('h2', { text: 'Avance frente a coste' }), progressVsCost(m, p)),
      h('div', { class: 'card' }, h('h2', { text: 'Hitos' }),
        h('div', { class: 'timeline' }, d.hitos.map(x => h('div', { class: `ev ${x.REVISION === 'SI' ? 'flag' : x.REVISION === 'RESUELTA' ? 'done' : x.ESTADO === 'Completado' ? 'ok' : ''}` },
          h('div', {}, h('strong', { text: x.NOMBRE })),
          h('div', { class: 'num soft', text: meur(x.IMPORTE) }),
          h('div', { class: 'meta' },
            h('span', { class: 'soft', text: `${x.HITO_ID} · ${x.FECHA_PREVISTA} · ${x.ESTADO}` }),
            x.REVISION === 'SI' && h('span', { class: 'pill warn', text: `⚠ +${x.DIAS_RETRASO} días` }),
            x.REVISION === 'RESUELTA' && h('span', { class: 'pill ok', text: '✓ Alerta resuelta' }),
            x.REVISION === 'SI' && h('button', { class: 'small', onclick: () => askResolve(x), text: 'Resolver alerta' }))))))),
    h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { text: 'Notas de seguimiento' }),
        h('button', { class: 'small', onclick: () => askNote(p), text: '📝 Añadir nota' })),
      d.notas.length ? h('div', { class: 'notes' }, d.notas.map(n => h('div', { class: 'note' }, h('div', { text: n.TEXTO }),
        h('small', { text: `${n.TIPO === 'ALERTA_RESUELTA' ? `✓ ${n.HITO_ID} · ` : ''}${n.CREADO} UTC · ${n.AUTOR}` }))))
        : h('p', { class: 'muted', text: 'Sin notas todavía.' }))];
}
function tabTendencia(d) {
  const first = d.cierres[0], last = d.cierres.at(-1);
  const diff = last.MARGEN_PCT - first.MARGEN_PCT;
  return [
    h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { text: 'Margen mensual · FIN_DW.CIERRES' }),
        h('span', { class: `pill ${diff < 0 ? 'warn' : 'ok'}`, text: `${diff < 0 ? '▼' : '▲'} ${pct(Math.abs(diff))} en 6 meses` })),
      lineChart(d.cierres)),
    h('section', { class: 'card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { text: 'Ingresos y costes acumulados' }),
        h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw a' }), 'Ingresos'), h('span', {}, h('i', { class: 'sw c' }), 'Costes'))),
      revenueBars(d.cierres),
      h('p', { class: 'soft', style: 'font-size:12px', text: `Cartera pendiente al cierre de ${last.PERIODO}: ${meur(last.CARTERA)}` }))];
}
function tabCruce(d) {
  const c = d.cruce;
  const side = (cls, label, ing, cost, mg) => h('div', { class: `side ${cls}` }, h('span', { class: `pill ${cls === 'op' ? 'accent' : ''}`, text: label }),
    h('div', { class: 'val num', text: meur(ing) }), h('div', { class: 'muted', text: `Costes ${meur(cost)}` }), h('div', { class: 'muted', text: `Margen ${pct(mg)}` }));
  return [
    h('section', { class: 'split' },
      side('dw', `🗄️ Data Warehouse · cierre ${c.periodoCierre}`, c.ingresosDW, c.costesDW, c.margenDW),
      h('div', { class: 'bridge' }, h('div', { class: 'arrow', text: '→' }),
        h('div', { class: 'chipv num', text: `+${meur(c.difIngresos)}` }), h('div', { class: 'soft', style: 'font-size:12px', text: `costes +${meur(c.difCostes)}` })),
      side('op', `⚡ Operacional · ${d.corteOperacional}`, c.ingresosOperacional, c.costesOperacional, c.margenOperacional)),
    h('section', { class: 'card' }, h('h2', { text: 'Por qué no coinciden' }),
      h('p', { class: 'muted', text: c.nota }),
      h('p', { class: 'soft', style: 'font-size:12px', text: 'Unión por PROYECTO_ID entre FIN_OP.PROYECTOS y FIN_DW.CIERRES.' }))];
}
const tile = (ico, label, value, sub) => h('div', { class: 'tile' }, h('span', { class: 'ico', text: ico }), h('div', { class: 'muted', text: label }), h('strong', { class: 'num', text: value }), sub && h('div', { class: 'soft', style: 'font-size:11px', text: sub }));
function renderProyecto(d) {
  const p = d.proyecto, m = p.metricas;
  const tabs = [['resumen', 'Resumen'], ['tendencia', 'Tendencia DW'], ['cruce', 'Operacional vs DW']];
  return [
    d.accion && h('div', { class: 'toast', role: 'status' }, '✅', h('strong', { text: d.accion.mensaje }), h('span', { class: 'muted', text: 'Auditado en FIN_OP.NOTAS' })),
    h('section', { class: 'card head' },
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start' },
        h('div', {}, h('div', { class: 'eyebrow', text: `${p.PROYECTO_ID} · ${MARKET_ICON[p.MERCADO] ?? ''} ${p.MERCADO}` }),
          h('h1', { text: p.NOMBRE }),
          h('div', { class: 'row' }, h('span', { class: 'pill', text: `🏢 ${clean(p.CLIENTE)}` }), h('span', { class: 'pill', text: `👤 ${clean(p.DIRECTOR)}` }),
            h('span', { class: `pill ${p.metricas.semaforo}`, text: `${LIGHT[m.semaforo]} ${LIGHT_TEXT[m.semaforo]}` }))),
        h('div', { class: 'margin' }, h('div', { class: `bigm num ${m.margenPct < 0 ? 'neg' : ''}`, text: pct(m.margenPct) }), h('div', { class: 'soft', text: 'margen actual' }))),
      h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) =>
        h('button', { class: `tab ${tab === id ? 'on' : ''}`, role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; draw(); }, text: label })))),
    ...(tab === 'tendencia' ? tabTendencia(d) : tab === 'cruce' ? tabCruce(d) : tabResumen(d)),
    h('div', { class: 'actions' },
      next('📋 Preparar comité', `Prepara la agenda del comité del proyecto ${p.PROYECTO_ID} con los datos del panel`, null, 'primary'),
      next(`🏢 Cuenta ${clean(p.CLIENTE)}`, `Enséñame la cuenta de ${p.CLIENTE_ID}`, { tool: 'ficha_cliente', args: { cliente: p.CLIENTE_ID } }),
      next('← Panel de negocio', 'Vuelve al panel de negocio', { tool: 'panel_negocio' }))];
}

/* ---------------- Cliente ---------------- */
function renderCliente(d) {
  const c = d.cliente, r = d.resumen;
  return [
    h('section', { class: 'card' },
      h('div', { class: 'profile' }, h('div', { class: 'avatar', text: initials(c.NOMBRE) }),
        h('div', { class: 'grow' }, h('div', { class: 'eyebrow', text: `Cuenta · ${c.CLIENTE_ID}` }), h('h1', { text: clean(c.NOMBRE) }),
          h('div', { class: 'row' }, h('span', { class: 'pill', text: `${MARKET_ICON[c.SECTOR] ?? ''} ${c.SECTOR}` }), h('span', { class: 'pill', text: `📍 ${c.PAIS}` })))),
      h('div', { class: 'kpis four' }, kpi('Contratado', meur(r.contratado)), kpi('Ingresos reconocidos', meur(r.ingresosReconocidos)),
        kpi('Pipeline ponderado', meur(r.pipelinePonderado)), kpi('Alertas', String(r.alertas), r.alertas ? 'warn' : ''))),
    h('section', { class: 'cols' },
      h('div', { class: 'card' }, h('h2', { text: `Proyectos en curso (${d.proyectos.length})` }),
        d.proyectos.length ? h('div', { class: 'list' }, d.proyectos.map(p => h('button', { class: 'item',
          onclick: () => void ask(`Abre el proyecto ${p.PROYECTO_ID}`, { tool: 'ficha_proyecto', args: { proyecto: p.PROYECTO_ID } }) },
        h('span', { class: 'light', text: LIGHT[p.metricas.semaforo] }), h('div', { class: 'grow' }, h('strong', { text: p.NOMBRE }), h('div', { class: 'soft', text: `Avance ${pct(p.AVANCE_PCT)} · ${meur(p.PRESUPUESTO)}` })),
        h('span', { class: 'go', text: '›' }))))
          : h('p', { class: 'muted', text: 'Sin proyectos en curso: cuenta en fase comercial.' })),
      h('div', { class: 'card' }, h('h2', { text: `Oportunidades (${d.oportunidades.length})` }),
        h('div', { class: 'list' }, d.oportunidades.map(o => h('div', { class: 'opp' },
          h('div', { class: 'row', style: 'justify-content:space-between' }, h('strong', { text: o.NOMBRE }), h('span', { class: 'num', text: meur(o.IMPORTE) })),
          h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', { class: `pill ${o.FASE === 'Ganada' ? 'ok' : ''}`, text: o.FASE }), h('span', { class: 'soft', text: `${o.PROBABILIDAD} % · cierre ${o.FECHA_CIERRE}` })),
          h('div', { class: 'meter thin' }, h('i', { style: `width:${o.PROBABILIDAD}%` }))))))),
    h('div', { class: 'actions' },
      next('📋 Preparar reunión con el cliente', `Prepara la reunión de cuenta con ${c.CLIENTE_ID} con los datos del panel`, null, 'primary'),
      next(`📈 Mercado de ${c.SECTOR}`, `Revisa el mercado de ${c.SECTOR}`, { tool: 'pipeline_ventas', args: { mercado: c.SECTOR } }),
      next('← Panel de negocio', 'Vuelve al panel de negocio', { tool: 'panel_negocio' }))];
}

/* ---------------- Pipeline ---------------- */
function funnel(stages) {
  const max = Math.max(1, ...stages.map(st => st.importe));
  return h('div', { class: 'funnel' }, stages.map((st, i) => h('div', { class: 'stage' },
    h('div', { class: 'fbar', style: `width:${Math.max(18, st.importe / max * 100)}%;opacity:${1 - i * 0.15}` },
      h('strong', { text: st.fase }), h('span', { class: 'num', text: `${meur(st.importe)} · ${st.numero}` })),
    h('span', { class: 'soft num', text: `pond. ${meur(st.ponderado)}` }))));
}
function renderPipeline(d) {
  const r = d.resumen;
  return [
    h('section', { class: 'card hero' },
      h('div', {}, h('div', { class: 'eyebrow', text: `Pipeline comercial${d.mercado ? ` · ${d.mercado}` : ''}` }),
        h('div', { class: 'big num', text: meur(r.ponderado) }), h('div', { class: 'muted', text: `ponderado por probabilidad · ${meur(r.total)} en ${r.oportunidadesAbiertas} oportunidades abiertas` })),
      h('div', { class: 'kpis' }, kpi('Ganado', meur(r.ganado)), kpi('Abiertas', String(r.oportunidadesAbiertas)))),
    h('section', { class: 'card' }, h('h2', { text: 'Embudo por fase' }), funnel(r.porFase)),
    h('section', { class: 'card' }, h('h2', { text: 'Oportunidades por valor ponderado' }),
      h('div', { class: 'list' }, d.oportunidades.filter(o => o.FASE !== 'Ganada').map(o => h('button', { class: 'item',
        onclick: () => void ask(`Enséñame la cuenta de ${o.CLIENTE_ID}`, { tool: 'ficha_cliente', args: { cliente: o.CLIENTE_ID } }) },
      h('div', { class: 'grow' }, h('strong', { text: o.NOMBRE }), h('div', { class: 'soft', text: `${clean(o.CLIENTE)} · ${o.FASE} · cierre ${o.FECHA_CIERRE}` }),
        h('div', { class: 'meter thin' }, h('i', { style: `width:${o.PROBABILIDAD}%` }))),
      h('div', { class: 'right' }, h('div', { class: 'num', text: meur(o.IMPORTE) }), h('div', { class: 'soft', text: `${o.PROBABILIDAD} %` })),
      h('span', { class: 'go', text: '›' }))))),
    d.proyectos?.length ? h('section', { class: 'card' }, h('h2', { text: `Proyectos en ejecución en ${d.mercado} (${d.proyectos.length})` }),
      h('div', { class: 'list' }, d.proyectos.map(p => h('button', { class: 'item',
        onclick: () => void ask(`Abre el proyecto ${p.PROYECTO_ID}`, { tool: 'ficha_proyecto', args: { proyecto: p.PROYECTO_ID } }) },
      h('span', { class: 'light', text: LIGHT[p.metricas.semaforo] }),
      h('div', { class: 'grow' }, h('strong', { text: p.NOMBRE }), h('div', { class: 'soft', text: `${clean(p.CLIENTE)} · avance ${pct(p.AVANCE_PCT)}` })),
      h('div', { class: 'right' }, h('div', { class: `num ${p.metricas.margenPct < 0 ? 'neg' : ''}`, text: pct(p.metricas.margenPct) }), h('div', { class: 'soft', text: 'margen' })),
      h('span', { class: 'go', text: '›' }))))) : null,
    h('div', { class: 'actions' },
      d.mercado ? next(`📋 Resumen del mercado ${d.mercado}`, `Prepara el resumen ejecutivo del mercado ${d.mercado} con los datos del panel`, null, 'primary') : null,
      d.mercado ? next('📈 Todo el pipeline', 'Enséñame el pipeline comercial completo', { tool: 'pipeline_ventas' }) : null,
      next('← Panel de negocio', 'Vuelve al panel de negocio', { tool: 'panel_negocio' }))];
}

/* ---------------- Estado / elección ---------------- */
function renderEstado(d) {
  return [h('section', { class: 'card health' },
    h('div', { class: 'pulse', 'aria-hidden': 'true', text: '✓' }),
    h('div', { class: 'eyebrow', text: 'Conexión verificada en directo' }),
    h('h1', { text: `Oracle ${d.version}` }),
    h('p', { class: 'muted', text: 'Respuesta obtenida de la base de datos en esta consulta.' }),
    h('div', { class: 'tiles' },
      tile('⚡', 'FIN_OP · operacional', `${d.volumen.PROYECTOS} proyectos`, `${d.volumen.OPORTUNIDADES} oportunidades · corte ${d.corteOperacional}`),
      tile('🗄️', 'FIN_DW · Data Warehouse', `${d.volumen.CIERRES} cierres`, `último corte ${d.corteDW}`),
      tile('🔒', 'Mínimo privilegio', 'Lectura', '+ 2 escrituras auditadas'))),
  h('div', { class: 'actions' }, next('📊 Ver el panel de negocio', '¿Cómo va el negocio?', { tool: 'panel_negocio' }, 'primary'))];
}
function renderEleccion(d) {
  const tool = d.tipo === 'proyecto' ? 'ficha_proyecto' : 'ficha_cliente';
  return [h('section', { class: 'card' },
    h('div', { class: 'eyebrow', text: 'Varias coincidencias' }),
    h('h1', { text: `¿Qué ${d.tipo} buscas con «${d.termino}»?` }),
    h('div', { class: 'list' }, d.opciones.map(o => h('button', { class: 'item',
      onclick: () => void ask(`Abre ${d.tipo === 'proyecto' ? 'el proyecto' : 'la cuenta de'} ${o.ID}`, { tool, args: { [d.tipo]: o.ID } }) },
    h('div', { class: 'grow' }, h('strong', { text: clean(o.NOMBRE) }), h('div', { class: 'soft mono', text: o.ID })), h('span', { class: 'go', text: '›' })))))];
}

/* ---------------- Escrituras con confirmación (en el panel) ---------------- */
function askNote(p) {
  pending = { title: `Nueva nota en ${p.NOMBRE}`, detail: 'Se guardará en Oracle (FIN_OP.NOTAS) con autor y fecha.',
    tool: 'registrar_nota', field: 'texto', args: { proyectoId: p.PROYECTO_ID }, placeholder: 'Ej.: Comité con el cliente el jueves para replanificar la integración.' };
  draw();
}
function askResolve(x) {
  pending = { title: `Resolver alerta de ${x.HITO_ID}`, detail: `${x.NOMBRE} · ${x.DIAS_RETRASO} días de retraso · ${meur(x.IMPORTE)}. La alerta pasa a RESUELTA y el comentario queda auditado.`,
    tool: 'resolver_alerta', field: 'comentario', args: { hitoId: x.HITO_ID }, placeholder: 'Ej.: Plan de recuperación aprobado; nueva fecha 20/12.' };
  draw();
}
function sheet() {
  const p = pending;
  const area = h('textarea', { maxlength: 500, placeholder: p.placeholder, 'aria-label': 'Texto' });
  const hint = h('div', { class: 'soft', style: 'font-size:12px', text: 'Entre 3 y 500 caracteres.' });
  const confirm = () => {
    const text = area.value.trim();
    if (text.length < 3) { hint.textContent = 'Escribe al menos 3 caracteres.'; hint.className = 'neg'; area.focus(); return; }
    const req = pending; pending = null;
    void call(req.tool, { ...req.args, [req.field]: text, confirmado: true });
  };
  queueMicrotask(() => area.focus());
  return h('section', { class: 'sheet', role: 'dialog', 'aria-label': p.title },
    h('div', { class: 'eyebrow', text: '✍️ Escritura en Oracle · requiere confirmación' }),
    h('strong', { text: p.title }), h('div', { class: 'muted', text: p.detail }), area, hint,
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: confirm, text: 'Confirmar y guardar' }),
      h('button', { class: 'ghost', onclick: () => { pending = null; draw(); }, text: 'Cancelar' })));
}

/* ---------------- Render & host wiring ---------------- */
const views = { negocio: renderNegocio, proyecto: renderProyecto, cliente: renderCliente, pipeline: renderPipeline, estado: renderEstado, eleccion: renderEleccion };
function draw() {
  const main = $('content');
  main.replaceChildren();
  if (pending) main.append(sheet());
  if (!data) return;
  main.append(...(views[data.vista] ?? (() => []))(data).filter(Boolean));
  $('source').textContent = `DEMO · Datos ficticios · ${data.fuente} · Consulta ${data.consultadoUTC.slice(0, 16).replace('T', ' ')} UTC`;
}
function show(d) {
  if (data?.vista !== d.vista || data?.proyecto?.PROYECTO_ID !== d.proyecto?.PROYECTO_ID) tab = 'resumen';
  data = d;
  draw();
}
function unpack(result) {
  if (result.isError) throw new Error(result.content?.find(x => x.type === 'text')?.text ?? 'La herramienta devolvió un error.');
  if (result.structuredContent) return result.structuredContent;
  throw new Error('La herramienta no devolvió datos para el panel.');
}
function setStatus(text, error = false) { $('status').textContent = text; $('status').className = error ? 'error' : ''; }
async function call(name, args) {
  if (busy) return;
  busy = true;
  const writing = name === 'registrar_nota' || name === 'resolver_alerta';
  setStatus(writing ? 'Guardando en Oracle…' : 'Consultando Oracle…');
  document.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try {
    const d = unpack(await app.callServerTool({ name, arguments: args }));
    show(d);
    setStatus(d.accion ? `${d.accion.mensaje} ✓` : 'Datos en directo de Oracle');
    if (writing) {
      await app.updateModelContext({ content: [{ type: 'text', text: `El usuario ha confirmado y ejecutado desde el panel: ${d.accion.mensaje} en ${d.proyecto.PROYECTO_ID}.` }] })
        .catch(error => console.warn('updateModelContext failed', error.message));
    }
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    busy = false;
    document.querySelectorAll('button').forEach(b => { b.disabled = false; });
  }
}
app.ontoolresult = result => {
  try { show(unpack(result)); setStatus(''); } catch (error) { setStatus(error.message, true); }
};
app.onhostcontextchanged = ctx => { if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme; };
// Design previews outside a host (never present when embedded by Copilot).
if (window.parent === window && window.__PREVIEW__) { tab = window.__TAB__ ?? 'resumen'; data = window.__PREVIEW__; draw(); }
try {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) document.documentElement.dataset.theme = ctx.theme;
} catch (error) { if (!window.__PREVIEW__) setStatus(`No se pudo conectar al host: ${error.message}`, true); }
