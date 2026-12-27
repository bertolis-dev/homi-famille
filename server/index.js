// HOMI sur un ordinateur : pages, serveur et données au même endroit.
process.env.TZ ||= 'Europe/Paris';
import http from 'node:http';
import os from 'node:os';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './db.js';
import { createApi } from './api.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PUBLIC = join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };

export function createApp(dir, options) {
  const store = openStore(dir), api = createApi(store, options);
  async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://homi'), path = url.pathname;
      res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'DENY');
      if (!path.startsWith('/api/')) return await statics(req, res, path);
      const has = !['GET', 'HEAD'].includes(req.method);
      const r = await api.handle(new Request(url, { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), ...(has && { body: Readable.toWeb(req), duplex: 'half' }) }), path, req.socket.remoteAddress);
      for (const [k, v] of r.headers) if (k !== 'set-cookie') res.setHeader(k, v);
      if (r.headers.getSetCookie().length) res.setHeader('Set-Cookie', r.headers.getSetCookie());
      res.statusCode = r.status;
      if (r.body) await pipeline(Readable.fromWeb(r.body), res); else res.end();
    } catch (e) {
      if (e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('[homi]', e);
      if (!res.headersSent) { res.statusCode = 400; res.end(); } else res.destroy();
    }
  }
  async function statics(req, res, path) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let file; try { file = normalize(join(PUBLIC, decodeURIComponent(path === '/' ? '/index.html' : path))); } catch { res.writeHead(400); return res.end(); }
    if (!file.startsWith(PUBLIC + sep)) { res.writeHead(404); return res.end(); }
    try {
      const data = await readFile(file), ext = extname(file);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'max-age=31536000' : 'no-cache',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
      res.end(data);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Introuvable'); }
  }
  const timer = setInterval(() => { api.school.tick().catch((e) => console.error('[école]', e.message)); api.alerts.tick().catch((e) => console.error('[rappels]', e.message)); }, api.school.every); timer.unref();
  return { store, ...api, server: http.createServer(handle), close() { clearInterval(timer); store.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo'), lan = process.argv.includes('--reseau');
  const app = createApp(process.env.HOMI_DATA || join(ROOT, demo ? 'data-demo' : 'data'), demo ? { many: true, providers: { demo: (await import('./demo.js')).demoProvider } } : undefined);
  if (demo) await (await import('./demo.js')).seed(app);
  await app.sweep();
  const port = +process.env.PORT || (demo ? 4311 : 4310);
  app.server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`HOMI est ouvert : http://localhost:${port}`);
    if (lan) for (const a of Object.values(os.networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`Sur le Wi-Fi de la maison : http://${a.address}:${port}`);
  });
  if (!demo) app.school.tick().catch((e) => console.error('[école]', e.message));
  // Arrêt propre : on laisse finir une synchronisation, sinon le nouveau jeton Pronote serait perdu.
  let stopping = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => {
    if (stopping) return; stopping = true;
    app.server.close();
    await Promise.race([app.school.idle(), new Promise((r) => setTimeout(r, 45000))]);
    app.close(); process.exit(0);
  });
}
