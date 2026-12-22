process.env.TZ ||= 'Europe/Paris';
import http from 'node:http';
import os from 'node:os';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore, newId } from './db.js';
import * as auth from './auth.js';
import { Refus, listItems, createItem, updateItem, deleteItem, toggleTask, canRead } from './items.js';
import { schoolService } from './school/sync.js';
import { SchoolError } from './school/common.js';
import { writeBackup, restoreBackup } from './backup.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PUBLIC = join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const FILE_TYPES = { 'application/pdf': 1, 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
const MAX_FILE = 10 * 1024 * 1024;

// `online` : installation publique, derrière le proxy HTTPS de l'hébergeur. `code` : exigé pour créer la famille.
export function createApp(dir, { providers, online = false, code } = {}) {
  if (online && !(code?.length >= 12)) throw new Error('HOMI_CODE (12 caractères minimum) est obligatoire en ligne : sans lui, un inconnu pourrait créer la famille avant vous.');
  const store = openStore(dir), streams = new Set();
  // Les flux n'envoient qu'un signal « quelque chose a changé » : chacun relit ensuite selon ses droits.
  const notify = (what) => { for (const s of streams) s.res.write(`data: ${what}\n\n`); };
  const school = schoolService(store, notify, providers);
  const members = (me) => store.all('SELECT id, name, role, color, birth, login FROM members ORDER BY created').map((m) => ({ ...m, login: me.role === 'parent' || m.id === me.id ? m.login : undefined, hasLogin: !!m.login }));

  async function body(req, max = 1e6) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new Refus(413, 'Ce fichier dépasse 10 Mo.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  const json = async (req) => { try { const v = JSON.parse((await body(req)).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (e) { if (e instanceof Refus) throw e; } throw new Refus(400, 'Demande illisible.'); };
  const str = (v, label, max = 80) => { const s = typeof v === 'string' ? v.trim() : ''; if (!s || s.length > max) throw new Refus(400, `« ${label} » est obligatoire.`); return s; };
  const password = (v) => { if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw new Refus(400, 'Le mot de passe doit contenir au moins 10 caractères.'); return v; };
  const secure = (req) => online || req.headers['x-forwarded-proto'] === 'https';
  // Derrière le proxy, l'adresse directe est la même pour tous : seule la sienne fait foi, et seulement en ligne.
  const ip = (req) => (online && req.headers['cf-connecting-ip']) || req.socket.remoteAddress;
  function checkCode(req, given) {
    if (!code) return;
    const k = `ip:${ip(req)}`, h = (s) => createHash('sha256').update(String(s ?? '').trim()).digest();
    if (auth.limiter.blocked(k)) throw new Refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    if (!timingSafeEqual(h(given), h(code))) { auth.limiter.fail(k); throw new Refus(403, 'Code d’installation incorrect.'); }
  }
  let restoring = false;
  const isSetup = () => !!store.get('SELECT 1 FROM family');

  async function memberFields(b, old) {
    const m = { name: str(b.name, 'Prénom', 40), role: b.role === 'parent' ? 'parent' : 'enfant', color: Number.isInteger(b.color) && b.color >= 0 && b.color < 6 ? b.color : 0, birth: /^\d{4}-\d\d-\d\d$/.test(b.birth || '') ? b.birth : null, login: b.login ? str(b.login, 'Identifiant', 60).toLowerCase() : null, pass: old?.pass ?? null };
    if (b.password) m.pass = await auth.hashPassword(password(b.password));
    if (m.login && !m.pass) throw new Refus(400, 'Choisissez un mot de passe pour cet identifiant.');
    if (!m.login) m.pass = null;
    if (m.login && store.get('SELECT 1 FROM members WHERE login=? AND id<>?', m.login, old?.id || '')) throw new Refus(400, 'Cet identifiant est déjà pris.');
    return m;
  }

  const open = {
    'GET /api/state': (req) => { const me = auth.sessionMember(store, req); return { setup: !isSetup(), code: !!code && !isSetup(), demo: !!providers?.demo, me: me && { id: me.id, name: me.name, role: me.role }, family: me && { ...store.get('SELECT name, zone FROM family') }, members: me ? members(me) : [] }; },
    'POST /api/setup': async (req, res) => {
      const b = await json(req);
      if (isSetup()) throw new Refus(403, 'La famille existe déjà. Connectez-vous.');
      checkCode(req, b.code);
      const family = str(b.family, 'Nom de la famille', 60), pass = await auth.hashPassword(password(b.password)), id = newId();
      store.tx(() => {
        if (isSetup()) throw new Refus(403, 'La famille existe déjà.');
        store.run('INSERT INTO family VALUES(1,?,NULL)', family);
        store.run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?)', id, str(b.name, 'Prénom', 40), 'parent', 0, null, str(b.login, 'Identifiant', 60).toLowerCase(), pass, new Date().toISOString());
      });
      res.setHeader('Set-Cookie', auth.cookie(auth.startSession(store, id), secure(req)));
      return {};
    },
    'POST /api/restore': async (req) => {
      if (isSetup()) throw new Refus(403, 'La famille existe déjà. Connectez-vous.');
      const dec = (h) => { try { return decodeURIComponent(req.headers[h] || ''); } catch { return ''; } };
      checkCode(req, dec('x-code'));
      if (restoring) throw new Refus(409, 'Une reprise est déjà en cours.');
      restoring = true;
      try { await restoreBackup(store, dec('x-mot-de-passe'), req, 800 * 1024 * 1024); } finally { restoring = false; }
      school.refresh(0);
      return {};
    },
    'GET /api/sante': () => { store.get('SELECT 1'); return { ok: true }; },
    'POST /api/login': async (req, res) => {
      const b = await json(req), login = str(b.login, 'Identifiant', 60).toLowerCase(), keys = [`ip:${ip(req)}`, `id:${login}`];
      if (keys.some(auth.limiter.blocked)) throw new Refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
      const m = store.get('SELECT * FROM members WHERE login=?', login);
      if (!(await auth.checkPassword(String(b.password || ''), m?.pass))) { keys.forEach(auth.limiter.fail); throw new Refus(401, 'Identifiant ou mot de passe incorrect.'); }
      keys.forEach(auth.limiter.clear);
      res.setHeader('Set-Cookie', auth.cookie(auth.startSession(store, m.id), secure(req)));
      return {};
    },
    'POST /api/logout': (req, res) => { auth.endSession(store, req); res.setHeader('Set-Cookie', auth.cookie('', secure(req))); return {}; },
  };
  const parents = (me) => { if (me.role !== 'parent') throw new Refus(403, 'Cette action est réservée aux parents.'); };
  const findMember = (id) => { const m = store.get('SELECT * FROM members WHERE id=?', id); if (!m) throw new Refus(404, 'Membre introuvable.'); return m; };
  const oneParentLeft = (id) => { if (!store.get(`SELECT 1 FROM members WHERE role='parent' AND login IS NOT NULL AND id<>?`, id)) throw new Refus(400, 'Il faut garder au moins un parent avec un identifiant.'); };

  const routes = [
    ['GET', /^\/api\/items$/, (me) => listItems(store, me)],
    ['POST', /^\/api\/items\/(\w+)$/, async (me, req, [kind]) => { const r = createItem(store, me, kind, await json(req)); notify('items'); return r; }],
    ['PATCH', /^\/api\/items\/([\w-]+)$/, async (me, req, [id]) => { const r = updateItem(store, me, id, await json(req)); notify('items'); return r; }],
    ['DELETE', /^\/api\/items\/([\w-]+)$/, (me, req, [id]) => { deleteItem(store, me, id); notify('items'); return {}; }],
    ['POST', /^\/api\/tasks\/([\w-]+)\/toggle$/, (me, req, [id]) => { toggleTask(store, me, id); notify('items'); return {}; }],
    ['POST', /^\/api\/shopping\/clear$/, () => { store.run(`DELETE FROM items WHERE kind='shopping' AND json_extract(data,'$.done')`); notify('items'); return {}; }],
    ['POST', /^\/api\/members$/, async (me, req) => { parents(me); const m = await memberFields(await json(req)); store.run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?)', newId(), m.name, m.role, m.color, m.birth, m.login, m.pass, new Date().toISOString()); notify('state'); return {}; }],
    ['PATCH', /^\/api\/members\/([\w-]+)$/, async (me, req, [id]) => {
      parents(me); const old = findMember(id), m = await memberFields(await json(req), old);
      if (m.role !== 'parent' || !m.login) oneParentLeft(id);
      store.run('UPDATE members SET name=?, role=?, color=?, birth=?, login=?, pass=? WHERE id=?', m.name, m.role, m.color, m.birth, m.login, m.pass, id);
      if (m.pass !== old.pass && id !== me.id) store.run('DELETE FROM sessions WHERE member=?', id);
      notify('state'); return {};
    }],
    ['DELETE', /^\/api\/members\/([\w-]+)$/, (me, req, [id]) => { parents(me); findMember(id); oneParentLeft(id); if (id === me.id) throw new Refus(400, 'Vous ne pouvez pas retirer votre propre compte.'); store.run('DELETE FROM members WHERE id=?', id); for (const s of [...streams]) if (s.member === id) s.res.end(); notify('state'); return {}; }],
    ['PATCH', /^\/api\/family$/, async (me, req) => { parents(me); const b = await json(req); store.run('UPDATE family SET name=?, zone=?', str(b.name, 'Nom de la famille', 60), ['A', 'B', 'C'].includes(b.zone) ? b.zone : null); notify('state'); return {}; }],
    ['POST', /^\/api\/backup$/, async (me, req, _, res) => { parents(me); const b = await json(req); await writeBackup(store, password(b.password), res); }],
    ['GET', /^\/api\/vacances$/, () => vacances()],
    ['POST', /^\/api\/files$/, async (me, req) => {
      const type = req.headers['content-type'];
      if (!FILE_TYPES[type]) throw new Refus(415, 'Formats acceptés : PDF, JPEG, PNG ou WebP.');
      const buf = await body(req, MAX_FILE), id = newId();
      let name = 'document'; try { name = decodeURIComponent(req.headers['x-nom'] || name).replace(/[\r\n"\\/]/g, '').slice(0, 120); } catch {}
      await writeFile(join(dir, 'fichiers', id), store.seal(buf));
      store.run('INSERT INTO files VALUES(?,?,?,?,?)', id, name, type, buf.length, me.id);
      return { id, name };
    }],
    ['GET', /^\/api\/files\/([\w-]+)$/, async (me, req, [id], res) => {
      const f = store.get('SELECT * FROM files WHERE id=?', id);
      const holder = f && store.all(`SELECT kind, data FROM items WHERE json_extract(data,'$.file')=?`, id);
      if (!f || !(holder.some((h) => canRead(me, h.kind, JSON.parse(h.data))) || f.author === me.id)) throw new Refus(404, 'Fichier introuvable.');
      res.writeHead(200, { 'Content-Type': f.type, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'private, no-store' });
      res.end(store.open(await readFile(join(dir, 'fichiers', id))));
    }],
    ['GET', /^\/api\/school$/, (me) => school.snapshot(me)],
    ['POST', /^\/api\/school\/connect$/, async (me, req) => {
      parents(me); const b = await json(req); let secret, label;
      if (b.provider === 'ecoledirecte') { secret = { username: str(b.username, 'Identifiant', 120), password: str(b.password, 'Mot de passe', 200) }; label = 'École Directe'; }
      else if (b.provider === 'pronote' && b.qr) {
        let qr; try { qr = JSON.parse(b.qr); } catch {}
        if (!qr || ![qr.url, qr.login, qr.jeton].every((x) => typeof x === 'string')) throw new Refus(400, 'Cette image ne contient pas un QR code Pronote.');
        if (!/^\d{4}$/.test(b.pin || '')) throw new Refus(400, 'Le code choisi sur Pronote comporte 4 chiffres.');
        secret = { qr: { url: qr.url, login: qr.login, jeton: qr.jeton }, pin: b.pin }; label = 'Pronote';
      } else if (b.provider === 'pronote') { secret = { url: str(b.url, 'Adresse Pronote', 300), kind: b.as === 'eleve' ? 6 : 7, username: str(b.username, 'Identifiant', 120), password: str(b.password, 'Mot de passe', 200) }; label = 'Pronote'; }
      else if (b.provider === 'demo') { secret = {}; label = 'École de démonstration'; }
      else throw new Refus(400, 'Service scolaire inconnu.');
      return school.connect(me.id, b.provider, secret, label, b.account || undefined);
    }],
    ['POST', /^\/api\/school\/answer$/, async (me, req) => { parents(me); const b = await json(req); return school.answer(me.id, String(b.flow), b.answer); }],
    ['POST', /^\/api\/school\/sync$/, async (me, req) => { const b = await json(req); await school.refresh(b.force ? 60e3 : 10 * 60e3); return {}; }],
    ['DELETE', /^\/api\/school\/accounts\/([\w-]+)$/, (me, req, [id]) => { parents(me); store.run('DELETE FROM school_accounts WHERE id=?', id); notify('school'); return {}; }],
    ['PATCH', /^\/api\/school\/students\/([\w-]+)$/, async (me, req, [id]) => { parents(me); const b = await json(req); if (b.member) findMember(b.member); store.run('UPDATE students SET member=? WHERE id=?', b.member || null, id); notify('school'); return {}; }],
    ['POST', /^\/api\/school\/homework$/, async (me, req) => {
      const b = await json(req), s = store.get('SELECT * FROM students WHERE id=?', String(b.student));
      if (!s || (me.role !== 'parent' && s.member !== me.id)) throw new Refus(404, 'Devoir introuvable.');
      store.run('INSERT INTO homework_done VALUES(?,?,?) ON CONFLICT(student,hw) DO UPDATE SET done=excluded.done', s.id, String(b.id).slice(0, 80), b.done ? 1 : 0);
      notify('school'); return {};
    }],
  ];

  // Vacances scolaires officielles (données ouvertes de l'Éducation nationale), gardées une semaine.
  async function vacances() {
    const zone = store.get('SELECT zone FROM family')?.zone;
    if (!zone) return [];
    const key = `vacances:${zone}`, c = store.get('SELECT * FROM cache WHERE key=?', key);
    if (c && Date.now() - c.at < 7 * 864e5) return JSON.parse(c.value);
    try {
      const where = `zones="Zone ${zone}" and end_date>"${new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)}" and population in ("-","Élèves")`;
      const r = await fetch(`https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records?limit=60&group_by=description,start_date,end_date&where=${encodeURIComponent(where)}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      // Les bornes sont données à minuit heure de Paris ; la fin est le matin de la reprise.
      const day = (s, shift = 0) => new Date(new Date(s).getTime() + shift).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
      const list = (await r.json()).results.map((x) => ({ title: x.description, start: day(x.start_date), end: x.end_date ? day(x.end_date, -36e5) : day(x.start_date) }))
        .map((v) => (v.end < v.start ? { ...v, end: v.start } : v));
      store.run('INSERT INTO cache VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, at=excluded.at', key, JSON.stringify(list), Date.now());
      return list;
    } catch { return c ? JSON.parse(c.value) : []; }
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://homi'), path = url.pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (online) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    if (!path.startsWith('/api/')) return statics(req, res, path);
    res.setHeader('Cache-Control', 'no-store');
    try {
      // En-tête propre à l'application : un autre site ne peut pas l'ajouter sans autorisation.
      if (req.method !== 'GET' && req.headers['x-homi'] !== '1') throw new Refus(403, 'Demande refusée.');
      const o = open[`${req.method} ${path}`];
      let out;
      if (o) out = await o(req, res);
      else {
        const me = auth.sessionMember(store, req);
        if (!me) throw new Refus(401, 'Votre session a expiré. Reconnectez-vous.');
        if (path === '/api/events') return stream(req, res, me);
        for (const [m, re, fn] of routes) { const hit = m === req.method && re.exec(path); if (hit) { out = await fn(me, req, hit.slice(1), res); break; } }
        if (res.headersSent) return;
        if (out === undefined) throw new Refus(404, 'Introuvable.');
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out));
    } catch (e) {
      const known = e instanceof Refus || e instanceof SchoolError;
      if (!known) console.error('[homi]', req.method, path, e);
      if (res.headersSent) return res.end();
      res.writeHead(e.status || (known ? 422 : 500), { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: known ? e.message : 'Une erreur est survenue. Réessayez.' }));
    }
  }
  function stream(req, res, me) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }); res.write('retry: 4000\n\n');
    const s = { res, member: me.id }, beat = setInterval(() => res.write(': \n\n'), 25000);
    streams.add(s); res.on('close', () => { clearInterval(beat); streams.delete(s); });
  }
  async function statics(req, res, path) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let file; try { file = normalize(join(PUBLIC, decodeURIComponent(path))); } catch { res.writeHead(400); return res.end(); }
    if (path === '/' || !extname(path)) file = join(PUBLIC, 'index.html');
    if (!file.startsWith(PUBLIC + sep)) { res.writeHead(404); return res.end(); }
    try {
      const data = await readFile(file), ext = extname(file);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'max-age=31536000' : 'no-cache',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
      res.end(data);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Introuvable'); }
  }
  // Fichiers envoyés puis jamais rattachés, ou dont la fiche a été supprimée.
  async function sweep() {
    for (const f of store.all(`SELECT id FROM files WHERE id NOT IN (SELECT json_extract(data,'$.file') FROM items WHERE json_extract(data,'$.file') IS NOT NULL)`)) {
      store.run('DELETE FROM files WHERE id=?', f.id); await unlink(join(dir, 'fichiers', f.id)).catch(() => {});
    }
  }
  return { store, school, sweep, server: http.createServer(handle), close() { school.stop(); for (const s of streams) s.res.end(); store.db.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo'), lan = process.argv.includes('--reseau');
  const dir = process.env.HOMI_DATA || join(ROOT, demo ? 'data-demo' : 'data');
  const providers = demo ? { demo: (await import('./demo.js')).demoProvider } : undefined;
  const online = !demo && process.env.HOMI_EN_LIGNE === '1';
  if (online && !process.env.HOMI_KEY) throw new Error('HOMI_KEY est obligatoire en ligne.');
  const app = createApp(dir, { providers, online, code: demo ? undefined : process.env.HOMI_CODE });
  if (demo) await (await import('./demo.js')).seed(app);
  await app.sweep();
  const port = +process.env.PORT || (demo ? 4311 : 4310);
  app.server.listen(port, lan || online ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`HOMI est ouvert : http://localhost:${port}`);
    if (lan) for (const a of Object.values(os.networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`Sur le Wi-Fi de la maison : http://${a.address}:${port}`);
  });
  if (!demo) app.school.refresh(10 * 60e3);
  // Arrêt propre : on laisse finir une synchronisation, sinon le nouveau jeton Pronote serait perdu.
  let stopping = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => {
    if (stopping) return; stopping = true;
    app.server.close();
    await Promise.race([app.school.idle(), new Promise((r) => setTimeout(r, 45000))]);
    app.close(); process.exit(0);
  });
}
