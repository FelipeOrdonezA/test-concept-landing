// Responde /resultados.json con conteos agregados por funcionalidad. No consulta ni entrega nombres, teléfonos ni identificadores.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import vm from 'node:vm';

const MIN_GRUPO = 5; // un tipo de negocio se muestra solo desde 5 personas
const IDS = ['fe', 'pos', 'cot', 'inv', 'ubi', 'com', 'cxc', 'caj', 'con', 'imp', 'nom', 'ref', 'veh', 'pag', 'pla', 'tal'];
const TIPOS = ['Mayorista', 'Minorista', 'Rodamentero', 'Taller'];
const VIGENCIA = 300; // segundos entre consultas a PostHog

const vacio = () => ({ n: 0, f: Object.fromEntries(IDS.map(id => [id, [0, 0, 0, 0, 0]])) });

export function agregar(filas) {
  const general = vacio(), grupos = Object.fromEntries(TIPOS.map(t => [t, vacio()]));
  for (const [texto, tipo] of filas) {
    let r; try { r = JSON.parse(texto); } catch { continue; }
    if (!r || typeof r !== 'object') continue;
    const votos = IDS.filter(id => Number.isInteger(r[id]) && r[id] >= 1 && r[id] <= 5);
    if (!votos.length) continue;
    for (const g of [general, grupos[tipo]]) if (g) { g.n++; for (const id of votos) g.f[id][r[id] - 1]++; }
  }
  return { general, tipos: Object.fromEntries(Object.entries(grupos).filter(([, g]) => g.n >= MIN_GRUPO)) };
}

async function consultar() {
  const clave = process.env.POSTHOG_KEY;
  if (!clave) throw new Error('Falta la variable POSTHOG_KEY en Vercel');
  const caja = { window: {} }; vm.runInNewContext(await readFile(join(process.cwd(), 'sitio/config.js'), 'utf8'), caja);
  const cfg = caja.window.LANDING, encuesta = cfg.encuestas.votos, proyecto = String(cfg.proyecto);
  if (!/^[\w-]+$/.test(encuesta) || !/^\d+$/.test(proyecto)) throw new Error('Revisa proyecto y encuestas.votos en config.js');
  const desde = new Date(cfg.desde || 0);
  if (isNaN(desde)) throw new Error('Revisa la fecha desde en config.js');
  const api = cfg.host.replace(/\/$/, '').replace('.i.posthog.com', '.posthog.com');
  // Una fila por visitante, con su último voto. Las pruebas (#prueba) y lo anterior a `desde` quedan por fuera.
  const query = `SELECT argMax(toString(properties.votos), timestamp), argMax(toString(properties.tipo), timestamp)
FROM events
WHERE event = 'survey sent' AND properties.$survey_id = '${encuesta}' AND properties.entorno = 'real'
  AND timestamp >= toDateTime('${desde.toISOString().slice(0, 19).replace('T', ' ')}', 'UTC')
  AND timestamp > now() - INTERVAL 180 DAY AND timestamp <= now() - INTERVAL 2 MINUTE
GROUP BY distinct_id LIMIT 50000`;
  const actualizado = new Date(Date.now() - 120000).toISOString();
  const r = await fetch(`${api}/api/projects/${proyecto}/query/`, {
    method: 'POST', headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query }, name: 'landing_resultados' }),
    signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) throw new Error(`PostHog respondió ${r.status}`);
  const { results } = await r.json();
  if (!Array.isArray(results)) throw new Error('PostHog no devolvió resultados');
  return { actualizado, ...agregar(results) };
}

// Además de la caché de Vercel, cada instancia recuerda lo último: así, cambiar la dirección con ?x=... no repite la consulta.
let ultimo, hasta = 0, enCurso;
function resultados() {
  if (Date.now() < hasta) return ultimo;
  return enCurso ||= consultar()
    .then(d => { ultimo = d; hasta = Date.now() + VIGENCIA * 1000; return d; }, e => {
      console.error(e.message);
      hasta = ultimo ? Date.now() + 60000 : 0; // si hay datos previos, se conservan y se reintenta en un minuto
      return ultimo;
    })
    .finally(() => { enCurso = undefined; });
}

export async function GET() {
  const datos = await resultados();
  if (!datos) return Response.json({ error: 'Resultados no disponibles' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json(datos, { headers: {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Vercel-CDN-Cache-Control': `max-age=${VIGENCIA}, stale-while-revalidate=${VIGENCIA}, stale-if-error=86400`
  } });
}
