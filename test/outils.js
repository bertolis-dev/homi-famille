// Outils communs : le même serveur, essayé sur SQLite (ordinateur) et sur Postgres (en ligne).
import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../server/index.js';
import { createApi } from '../server/api.js';
import { openPg } from '../server/pg.js';
import { scoped } from '../server/scope.js';
export const BORN = '1985-04-12';
export const fam = { family: 'D', name: 'Ana', birth: BORN, login: 'ana', password: 'motdepasse-long' };
// La vue de la seule famille présente, pour agir directement sur le serveur dans un essai.
export const only = async (app) => scoped(app.store, (await app.store.get('SELECT id FROM families')).id);
export async function sqlite(opts) { const dir = mkdtempSync(join(tmpdir(), 'homi-')); return { app: createApp(dir, opts), raw: async (id) => readFileSync(join(dir, 'fichiers', id)) }; }
export async function pglite(opts) {
  const db = new PGlite(), driver = (d) => ({ query: async (q, a) => (await d.query(q, a)).rows, begin: (fn) => db.transaction((t) => fn(driver(t))) });
  const store = await openPg(driver(db), 'cle-essai'); await openPg(driver(db), 'cle-essai'); // un second démarrage ne casse rien
  const api = createApi(store, { online: true, room: 1000, ...opts });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), get = req.method === 'GET';
    const r = await api.handle(new Request(url, { method: req.method, headers: req.headers, ...(!get && { body: Readable.toWeb(req), duplex: 'half' }) }), url.pathname, req.headers['x-ip'] || '1');
    res.writeHead(r.status, Object.fromEntries(r.headers)); await pipeline(Readable.fromWeb(r.body), res).catch(() => {});
  });
  return { app: { store, ...api, server, close: () => db.close() }, raw: async (id) => Buffer.from((await db.query('SELECT body FROM homi.blobs WHERE id=$1', [id])).rows[0].body) };
}
export async function start(t, make, opts) {
  const { app, raw } = await make(opts);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); t.after(async () => { app.server.closeAllConnections(); app.server.close(); await app.school.idle(); await app.close(); });
  return { app, raw, base: `http://127.0.0.1:${app.server.address().port}` };
}
export const client = (base) => {
  let cookie = '', token = '';
  return async (m, p, b, h) => {
    const r = await fetch(`${base}/api/${p}`, { method: m, headers: { 'X-Homi': '1', ...(cookie && { cookie }), ...(token && { 'X-Homi-Session': token }), ...h }, body: b === undefined ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b) });
    const s = r.headers.get('set-cookie'); if (s) cookie = s.split(';')[0];
    const x = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(x); } catch {} if (j?.token) token = j.token;
    return { s: r.status, j, x, set: s };
  };
};
