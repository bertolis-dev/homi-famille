// Le serveur de HOMI, indépendant de l'endroit où il tourne : une demande entre, une réponse sort.
// server/index.js l'installe sur un ordinateur, server/supabase.js en ligne.
import { newId, same } from './crypto.js';
import * as auth from './auth.js';
import { Refus, listItems, createItem, updateItem, deleteItem, toggleTask, canRead } from './items.js';
import { schoolService } from './school/sync.js';
import { SchoolError } from './school/common.js';
import { writeBackup, restoreBackup } from './backup.js';

const FILE_TYPES = { 'application/pdf': 1, 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
const MAX_FILE = 10 * 1024 * 1024;

// `code` : exigé pour créer la famille. `online` : la session voyage dans un en-tête, pas dans un cookie.
// `poll` : secondes entre deux vérifications des écrans. `room` : octets réservés aux documents.
export function createApi(store, { providers, online = false, code, poll = 4, room = 0, defer } = {}) {
  if (online && !(code?.length >= 12)) throw new Error('HOMI_CODE (12 caractères minimum) est obligatoire en ligne : sans lui, un inconnu pourrait créer la famille avant vous.');
  const limiter = auth.limiter(store);
  // Chaque changement avance un compteur : les écrans le surveillent, puis relisent selon leurs droits.
  const notify = (what) => store.run('INSERT INTO rev VALUES(?,1) ON CONFLICT(what) DO UPDATE SET n=rev.n+1', what);
  const revs = async () => Object.fromEntries((await store.all('SELECT what, n FROM rev')).map((r) => [r.what, r.n]));
  const school = schoolService(store, notify, providers, defer);
  const members = async (me) => (await store.all('SELECT id, name, role, color, birth, login FROM members ORDER BY created')).map((m) => ({ ...m, login: me.role === 'parent' || m.id === me.id ? m.login : undefined, hasLogin: !!m.login }));

  async function body(req, max = 1e6) {
    const chunks = []; let n = 0;
    if (req.body) for await (const c of req.body) { n += c.length; if (n > max) throw new Refus(413, 'Ce fichier dépasse 10 Mo.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  const json = async (req) => { try { const v = JSON.parse((await body(req)).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (e) { if (e instanceof Refus) throw e; } throw new Refus(400, 'Demande illisible.'); };
  const str = (v, label, max = 80) => { const s = typeof v === 'string' ? v.trim() : ''; if (!s || s.length > max) throw new Refus(400, `« ${label} » est obligatoire.`); return s; };
  const password = (v) => { if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw new Refus(400, 'Le mot de passe doit contenir au moins 10 caractères.'); return v; };
  async function checkCode(ip, given) {
    if (!code) return;
    const k = `ip:${ip}`;
    if (await limiter.blocked(k)) throw new Refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
    if (!same(String(given ?? '').trim(), code)) { await limiter.fail(k); throw new Refus(403, 'Code d’installation incorrect.'); }
  }
  const isSetup = async () => !!(await store.get('SELECT 1 FROM family'));
  const enter = async (id) => { const token = await auth.startSession(store, id); return online ? { token } : Response.json({}, { headers: { 'Set-Cookie': auth.cookie(token) } }); };

  async function memberFields(b, old) {
    const m = { name: str(b.name, 'Prénom', 40), role: b.role === 'parent' ? 'parent' : 'enfant', color: Number.isInteger(b.color) && b.color >= 0 && b.color < 6 ? b.color : 0, birth: /^\d{4}-\d\d-\d\d$/.test(b.birth || '') ? b.birth : null, login: b.login ? str(b.login, 'Identifiant', 60).toLowerCase() : null, pass: old?.pass ?? null };
    if (b.password) m.pass = await auth.hashPassword(password(b.password));
    if (m.login && !m.pass) throw new Refus(400, 'Choisissez un mot de passe pour cet identifiant.');
    if (!m.login) m.pass = null;
    if (m.login && await store.get('SELECT 1 FROM members WHERE login=? AND id<>?', m.login, old?.id || '')) throw new Refus(400, 'Cet identifiant est déjà pris.');
    return m;
  }

  const open = {
    'GET /api/state': async (req) => {
      const rev = await revs(), me = await auth.sessionMember(store, req), setup = !(await isSetup());
      return { rev, poll, setup, code: !!code && setup, demo: !!providers?.demo, me: me && { id: me.id, name: me.name, role: me.role }, family: me && { ...await store.get('SELECT name, zone FROM family') }, members: me ? await members(me) : [] };
    },
    'POST /api/setup': async (req, ip) => {
      const b = await json(req);
      if (await isSetup()) throw new Refus(403, 'La famille existe déjà. Connectez-vous.');
      await checkCode(ip, b.code);
      const family = str(b.family, 'Nom de la famille', 60), name = str(b.name, 'Prénom', 40), login = str(b.login, 'Identifiant', 60).toLowerCase(), pass = await auth.hashPassword(password(b.password)), id = newId();
      await store.tx(async (t) => {
        if (await t.get('SELECT 1 FROM family')) throw new Refus(403, 'La famille existe déjà.');
        await t.run('INSERT INTO family VALUES(1,?,NULL)', family);
        await t.run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?)', id, name, 'parent', 0, null, login, pass, new Date().toISOString());
      });
      return enter(id);
    },
    'POST /api/restore': async (req, ip) => {
      if (await isSetup()) throw new Refus(403, 'La famille existe déjà. Connectez-vous.');
      const dec = (h) => { try { return decodeURIComponent(req.headers.get(h) || ''); } catch { return ''; } };
      await checkCode(ip, dec('x-code'));
      if (!req.body) throw new Refus(400, 'Choisissez un fichier de sauvegarde.');
      await restoreBackup(store, dec('x-mot-de-passe'), req.body, 800 * 1024 * 1024);
      const p = school.refresh(0).catch(() => {}); defer?.(p);
      return {};
    },
    'GET /api/sante': async () => { await store.get('SELECT 1'); return { ok: true }; },
    'POST /api/login': async (req, ip) => {
      const b = await json(req), login = str(b.login, 'Identifiant', 60).toLowerCase(), keys = [`ip:${ip}`, `id:${login}`];
      for (const k of keys) if (await limiter.blocked(k)) throw new Refus(429, 'Trop d’essais. Réessayez dans un quart d’heure.');
      const m = await store.get('SELECT * FROM members WHERE login=?', login);
      if (!(await auth.checkPassword(String(b.password || ''), m?.pass))) { for (const k of keys) await limiter.fail(k); throw new Refus(401, 'Identifiant ou mot de passe incorrect.'); }
      for (const k of keys) await limiter.clear(k);
      return enter(m.id);
    },
    'POST /api/logout': async (req) => { await auth.endSession(store, req); return online ? {} : Response.json({}, { headers: { 'Set-Cookie': auth.cookie('') } }); },
    // Appelé toutes les quinze minutes par la base Supabase.
    'POST /api/tick': async (req) => { if (!online || !same(req.headers.get('x-tick') || '', store.sign('tick'))) throw new Refus(403, 'Demande refusée.'); await sweep(); const p = school.tick().catch(() => {}); if (defer) defer(p); else await p; return {}; },
  };
  const parents = (me) => { if (me.role !== 'parent') throw new Refus(403, 'Cette action est réservée aux parents.'); };
  const findMember = async (id) => { const m = await store.get('SELECT * FROM members WHERE id=?', id); if (!m) throw new Refus(404, 'Membre introuvable.'); return m; };
  const oneParentLeft = async (id) => { if (!(await store.get(`SELECT 1 FROM members WHERE role='parent' AND login IS NOT NULL AND id<>?`, id))) throw new Refus(400, 'Il faut garder au moins un parent avec un identifiant.'); };

  const routes = [
    ['GET', /^\/api\/rev$/, () => revs()],
    ['GET', /^\/api\/items$/, (me) => listItems(store, me)],
    ['POST', /^\/api\/items\/(\w+)$/, async (me, req, [kind]) => { const r = await createItem(store, me, kind, await json(req)); await notify('items'); return r; }],
    ['PATCH', /^\/api\/items\/([\w-]+)$/, async (me, req, [id]) => { const r = await updateItem(store, me, id, await json(req)); await notify('items'); return r; }],
    ['DELETE', /^\/api\/items\/([\w-]+)$/, async (me, req, [id]) => { await deleteItem(store, me, id); await notify('items'); return {}; }],
    ['POST', /^\/api\/tasks\/([\w-]+)\/toggle$/, async (me, req, [id]) => { await toggleTask(store, me, id); await notify('items'); return {}; }],
    ['POST', /^\/api\/shopping\/clear$/, async () => { for (const i of await store.all(`SELECT id, data FROM items WHERE kind='shopping'`)) if (JSON.parse(i.data).done) await store.run('DELETE FROM items WHERE id=?', i.id); await notify('items'); return {}; }],
    ['POST', /^\/api\/members$/, async (me, req) => { parents(me); const m = await memberFields(await json(req)); await store.run('INSERT INTO members VALUES(?,?,?,?,?,?,?,?)', newId(), m.name, m.role, m.color, m.birth, m.login, m.pass, new Date().toISOString()); await notify('state'); return {}; }],
    ['PATCH', /^\/api\/members\/([\w-]+)$/, async (me, req, [id]) => {
      parents(me); const old = await findMember(id), m = await memberFields(await json(req), old);
      if (m.role !== 'parent' || !m.login) await oneParentLeft(id);
      await store.run('UPDATE members SET name=?, role=?, color=?, birth=?, login=?, pass=? WHERE id=?', m.name, m.role, m.color, m.birth, m.login, m.pass, id);
      if (m.pass !== old.pass && id !== me.id) await store.run('DELETE FROM sessions WHERE member=?', id);
      await notify('state'); return {};
    }],
    ['DELETE', /^\/api\/members\/([\w-]+)$/, async (me, req, [id]) => { parents(me); await findMember(id); await oneParentLeft(id); if (id === me.id) throw new Refus(400, 'Vous ne pouvez pas retirer votre propre compte.'); await store.run('DELETE FROM members WHERE id=?', id); await notify('state'); return {}; }],
    ['PATCH', /^\/api\/family$/, async (me, req) => { parents(me); const b = await json(req); await store.run('UPDATE family SET name=?, zone=?', str(b.name, 'Nom de la famille', 60), ['A', 'B', 'C'].includes(b.zone) ? b.zone : null); await notify('state'); return {}; }],
    ['POST', /^\/api\/backup$/, async (me, req) => { parents(me); const b = await json(req); return new Response(ReadableStream.from(writeBackup(store, password(b.password))), { headers: { 'Content-Type': 'application/octet-stream' } }); }],
    ['GET', /^\/api\/vacances$/, () => vacances()],
    ['POST', /^\/api\/files$/, async (me, req) => {
      const type = req.headers.get('content-type');
      if (!Object.hasOwn(FILE_TYPES, type)) throw new Refus(415, 'Formats acceptés : PDF, JPEG, PNG ou WebP.');
      const buf = await body(req, MAX_FILE), id = newId();
      if (room && Number((await store.get('SELECT COALESCE(SUM(size),0) AS n FROM files')).n) + buf.length > room) throw new Refus(413, 'L’espace gratuit réservé aux documents est plein. Supprimez-en ou réduisez leur taille.');
      let name = 'document'; try { name = decodeURIComponent(req.headers.get('x-nom') || name).replace(/[\r\n"\\/]/g, '').slice(0, 120); } catch {}
      await store.run('INSERT INTO files VALUES(?,?,?,?,?,?)', id, name, type, buf.length, me.id, Date.now());
      try { await store.putFile(id, buf); } catch (e) { await store.run('DELETE FROM files WHERE id=?', id); throw e; }
      return { id, name };
    }],
    // Le navigateur ouvre un document dans un onglet, sans pouvoir y joindre la session : adresse signée, valable une minute.
    ['POST', /^\/api\/files\/([\w-]+)$/, async (me, req, [id]) => {
      const f = await store.get('SELECT * FROM files WHERE id=?', id);
      const holder = f ? await store.all(`SELECT kind, data FROM items WHERE ${store.field('file')}=?`, id) : [];
      if (!f || !(holder.some((h) => canRead(me, h.kind, JSON.parse(h.data))) || f.author === me.id)) throw new Refus(404, 'Fichier introuvable.');
      const end = Date.now() + 60e3;
      return { url: `files/${id}?e=${end}&s=${store.sign(`${id}.${end}`)}` };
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
    ['DELETE', /^\/api\/school\/accounts\/([\w-]+)$/, async (me, req, [id]) => { parents(me); await store.run('DELETE FROM school_accounts WHERE id=?', id); await notify('school'); return {}; }],
    ['PATCH', /^\/api\/school\/students\/([\w-]+)$/, async (me, req, [id]) => { parents(me); const b = await json(req); if (b.member) await findMember(b.member); await store.run('UPDATE students SET member=? WHERE id=?', b.member || null, id); await notify('school'); return {}; }],
    ['POST', /^\/api\/school\/homework$/, async (me, req) => {
      const b = await json(req), s = await store.get('SELECT * FROM students WHERE id=?', String(b.student));
      if (!s || (me.role !== 'parent' && s.member !== me.id)) throw new Refus(404, 'Devoir introuvable.');
      await store.run('INSERT INTO homework_done VALUES(?,?,?) ON CONFLICT(student,hw) DO UPDATE SET done=excluded.done', s.id, String(b.id).slice(0, 80), b.done ? 1 : 0);
      await notify('school'); return {};
    }],
  ];

  // Vacances scolaires officielles (données ouvertes de l'Éducation nationale), gardées une semaine.
  async function vacances() {
    const zone = (await store.get('SELECT zone FROM family'))?.zone;
    if (!zone) return [];
    const key = `vacances:${zone}`, c = await store.get('SELECT * FROM cache WHERE key=?', key);
    if (c && Date.now() - c.at < 7 * 864e5) return JSON.parse(c.value);
    try {
      const where = `zones="Zone ${zone}" and end_date>"${new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)}" and population in ("-","Élèves")`;
      const r = await fetch(`https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records?limit=60&group_by=description,start_date,end_date&where=${encodeURIComponent(where)}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      // Les bornes sont données à minuit heure de Paris ; la fin est le matin de la reprise.
      const day = (s, shift = 0) => new Date(new Date(s).getTime() + shift).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
      const list = (await r.json()).results.map((x) => ({ title: x.description, start: day(x.start_date), end: x.end_date ? day(x.end_date, -36e5) : day(x.start_date) }))
        .map((v) => (v.end < v.start ? { ...v, end: v.start } : v));
      await store.run('INSERT INTO cache VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, at=excluded.at', key, JSON.stringify(list), Date.now());
      return list;
    } catch { return c ? JSON.parse(c.value) : []; }
  }

  async function download(id, q) {
    const end = Number(q.get('e'));
    const f = end > Date.now() && same(q.get('s') || '', store.sign(`${id}.${end}`)) && await store.get('SELECT * FROM files WHERE id=?', id), data = f && await store.getFile(id);
    if (!data) throw new Refus(404, 'Ce lien a expiré. Rouvrez le document depuis HOMI.');
    return new Response(data, { headers: { 'Content-Type': f.type, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}` } });
  }
  // Fichiers envoyés puis jamais rattachés, ou dont la fiche a été supprimée.
  async function sweep() {
    for (const f of await store.all(`SELECT id FROM files WHERE COALESCE(at,0)<? AND id NOT IN (SELECT ${store.field('file')} FROM items WHERE ${store.field('file')} IS NOT NULL)`, Date.now() - 864e5)) {
      await store.run('DELETE FROM files WHERE id=?', f.id); await store.delFile(f.id);
    }
  }
  // `path` commence par /api/ ; `ip` sert seulement à limiter les essais de connexion.
  async function handle(req, path, ip) {
    let r;
    try {
      const file = req.method === 'GET' && /^\/api\/files\/([\w-]+)$/.exec(path);
      // En-tête propre à l'application : un autre site ne peut pas l'ajouter sans autorisation.
      if (req.method !== 'GET' && req.headers.get('x-homi') !== '1') throw new Refus(403, 'Demande refusée.');
      const key = `${req.method} ${path}`;
      let out;
      if (file) out = await download(file[1], new URL(req.url).searchParams);
      else if (Object.hasOwn(open, key)) out = await open[key](req, ip);
      else {
        const me = await auth.sessionMember(store, req);
        if (!me) throw new Refus(401, 'Votre session a expiré. Reconnectez-vous.');
        for (const [m, re, fn] of routes) { const hit = m === req.method && re.exec(path); if (hit) { out = await fn(me, req, hit.slice(1)); break; } }
        if (out === undefined) throw new Refus(404, 'Introuvable.');
      }
      r = out instanceof Response ? out : Response.json(out);
    } catch (e) {
      const known = e instanceof Refus || e instanceof SchoolError;
      if (!known) console.error('[homi]', req.method, path, e);
      r = Response.json({ error: known ? e.message : 'Une erreur est survenue. Réessayez.' }, { status: e.status || (known ? 422 : 500) });
    }
    r.headers.set('Cache-Control', 'no-store'); r.headers.set('X-Content-Type-Options', 'nosniff'); r.headers.set('Referrer-Policy', 'no-referrer'); r.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return r;
  }
  return { handle, school, sweep };
}
