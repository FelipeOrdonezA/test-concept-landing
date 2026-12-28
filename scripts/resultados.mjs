// Escribe resultados.json con conteos agregados por funcionalidad. No consulta ni escribe nombres, teléfonos ni identificadores.
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import vm from 'node:vm';

const MIN_GRUPO = 5; // un tipo de negocio se muestra solo desde 5 personas
const IDS = ['fe', 'pos', 'cot', 'inv', 'ubi', 'com', 'cxc', 'caj', 'con', 'imp', 'nom', 'ref', 'veh', 'pag', 'pla', 'tal'];
const TIPOS = ['Mayorista', 'Minorista', 'Rodamentero', 'Taller'];
const SALIDA = process.env.SALIDA || 'sitio/resultados.json';
const { POSTHOG_KEY: clave, SITIO_URL: sitio, EVENTO: evento } = process.env;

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

async function anterior() {
  if (!sitio) return null;
  try { const r = await fetch(`${sitio.replace(/\/$/, '')}/resultados.json?t=${Date.now()}`); return r.ok ? await r.json() : null; } catch { return null; }
}

async function consultar(cfg) {
  const encuesta = cfg.encuestas.votos, proyecto = String(cfg.proyecto);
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
  const r = await fetch(`${api}/api/projects/${proyecto}/query/`, {
    method: 'POST', headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query }, name: 'landing_resultados' })
  });
  if (!r.ok) throw new Error(`PostHog respondió ${r.status}`);
  const { results } = await r.json();
  if (!Array.isArray(results)) throw new Error('PostHog no devolvió resultados');
  return results;
}

async function principal() {
  const caja = { window: {} }; vm.runInNewContext(await readFile('sitio/config.js', 'utf8'), caja);
  const cfg = caja.window.LANDING, antes = await anterior();
  let datos = antes, cambio = false;
  if (!clave || !cfg.token || !cfg.encuestas.votos) console.log('PostHog aún no está configurado: se publica sin resultados.');
  else try {
    const actualizado = new Date(Date.now() - 120000).toISOString();
    const nuevo = agregar(await consultar(cfg));
    cambio = !antes || JSON.stringify([antes.general, antes.tipos]) !== JSON.stringify([nuevo.general, nuevo.tipos]);
    datos = { actualizado, ...nuevo };
    console.log(`Personas: ${nuevo.general.n}. ${cambio ? 'Hay cambios.' : 'Sin cambios.'}`);
  } catch (e) {
    // Un fallo no borra lo publicado, pero sí deja la tarea en rojo si era la consulta programada.
    console.log(`::warning::${e.message}`);
    if (evento === 'schedule') process.exitCode = 1;
  }
  await writeFile(SALIDA, JSON.stringify(datos || { actualizado: new Date(0).toISOString(), general: vacio(), tipos: {} }));
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `publicar=${evento !== 'schedule' || cambio}\n`);
}
if (process.argv[1]?.endsWith('resultados.mjs')) await principal();
