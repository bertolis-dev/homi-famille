// HOMI en ligne : une « Edge Function » Supabase. scripts/fonction.mjs en fait un seul fichier,
// supabase/functions/homi/index.js. Secrets à définir : HOMI_KEY et HOMI_CODE.
import postgres from 'postgres';
import { openPg } from './pg.js';
import { createApi } from './api.js';
import { clock } from '../public/js/dates.js';
const env = (k) => Deno.env.get(k);
// Les serveurs sont à l'heure universelle ; la journée de la famille est celle de Paris.
clock.now = () => new Date(new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T'));

const sql = postgres(env('SUPABASE_DB_URL'), { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 15, onnotice: () => {}, types: { bigint: { to: 20, from: [20], parse: Number, serialize: String } } });
const driver = (s) => ({ query: (q, a) => s.unsafe(q, a), begin: (fn) => s.begin((t) => fn(driver(t))) });

// La base rappelle HOMI tous les quarts d'heure pour relever l'école, même quand personne n'a l'application ouverte.
async function schedule(store) {
  const url = `${env('SUPABASE_URL')}/functions/v1/homi/tick`, job = `select net.http_post(url:='${url}', headers:='${JSON.stringify({ 'Content-Type': 'application/json', 'X-Homi': '1', 'X-Tick': store.sign('tick') })}'::jsonb, body:='{}'::jsonb, timeout_milliseconds:=5000)`;
  try {
    if ((await sql.unsafe(`SELECT to_regnamespace('cron') IS NOT NULL AND to_regnamespace('net') IS NOT NULL AS ok`))[0].ok && (await sql.unsafe(`SELECT 1 FROM cron.job WHERE jobname='homi-ecole' AND command=$1`, [job])).length) return;
    await sql.unsafe('CREATE EXTENSION IF NOT EXISTS pg_cron'); await sql.unsafe('CREATE EXTENSION IF NOT EXISTS pg_net');
    await sql.unsafe(`SELECT cron.schedule('homi-ecole', '*/15 * * * *', $1)`, [job]);
  } catch (e) { console.error('[homi] mise à jour automatique non programmée', e.message); }
}
let ready;
const start = () => (ready ??= (async () => {
  if (!(env('HOMI_KEY')?.length >= 32)) throw new Error('HOMI_KEY (32 caractères minimum) est obligatoire.');
  const store = await openPg(driver(sql), env('HOMI_KEY')), defer = (p) => globalThis.EdgeRuntime?.waitUntil(p);
  const api = createApi(store, { online: true, code: env('HOMI_CODE'), poll: 20, room: 100 * 1024 * 1024, defer });
  defer(schedule(store));
  return api;
})().catch((e) => { ready = undefined; throw e; }));

// Pas de cookie, donc rien à protéger par l'origine : sans jeton de session, une demande n'obtient rien.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Allow-Headers': 'content-type, x-homi, x-homi-session, x-nom, x-code, x-mot-de-passe', 'Access-Control-Max-Age': '86400' };
Deno.serve(async (req) => {
  let r;
  if (req.method === 'OPTIONS') r = new Response(null, { status: 204 });
  else try {
    const path = new URL(req.url).pathname.replace(/^(\/functions\/v1)?\/homi(?=\/|$)/, '/api');
    r = await (await start()).handle(req, path, req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'inconnue');
  } catch (e) { console.error('[homi] démarrage', e.message); r = Response.json({ error: 'HOMI ne peut pas démarrer. Vérifiez les réglages Supabase.' }, { status: 503 }); }
  for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
});
