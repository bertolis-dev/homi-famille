// Le serveur de HOMI, indépendant de l'endroit où il tourne : une demande entre, une réponse sort.
// server/index.js l'installe sur un ordinateur, server/supabase.js en ligne.
import { newId, same } from './crypto.js';
import * as auth from './auth.js';
import { Refus, listItems, createItem, updateItem, deleteItem, toggleTask, canRead } from './items.js';
import { schoolService } from './school/sync.js';
import { SchoolError } from './school/common.js';
import { writeBackup, restoreBackup, FILE_TYPES } from './backup.js';
import { scoped } from './scope.js';
import { alertService } from './alerts.js';
import { calendar } from './ics.js';
import { iso, toDate, today } from '../public/js/dates.js';

const MAX_FILE = 10 * 1024 * 1024;

const DAY = 864e5, MAX_MEMBERS = 20, MAX_ITEMS = 20000;

// `base` voit toutes les familles : il ne sert qu'à l'entrée (session, inscription). Une fois la personne reconnue,
// tout passe par `store`, la vue de sa seule famille (scope.js).
// `online` : la session voyage dans un en-tête, pas dans un cookie. `many` : plusieurs familles sur cette installation.
// `poll` : secondes entre deux vérifications des écrans. `room` : octets de documents par famille, `total` : pour toutes, `places` : nombre de familles.
export function createApi(base, { providers, online = false, many = online, poll = 4, room = 0, total = 0, places = 0, defer, push } = {}) {
  const limiter = auth.limiter(base);
  // Chaque changement avance un compteur : les écrans de la famille le surveillent, puis relisent selon leurs droits.
  const notify = (family, what) => base.run('INSERT INTO rev(family,what,n) VALUES(?,?,1) ON CONFLICT(family,what) DO UPDATE SET n=rev.n+1', family, what);
  const revs = async (store) => Object.fromEntries((await store.all('SELECT what, n FROM rev WHERE family=:fam')).map((r) => [r.what, r.n]));
  const school = schoolService(base, notify, providers, defer);
  const alerts = alertService(base, push);
  const members = async (store, me) => (await store.all('SELECT id, name, role, color, birth, login FROM members WHERE family=:fam ORDER BY created')).map((m) => ({ ...m, login: me.role === 'parent' || m.id === me.id ? m.login : undefined, hasLogin: !!m.login }));

  async function body(req, max = 1e6) {
    const chunks = []; let n = 0;
    if (req.body) for await (const c of req.body) { n += c.length; if (n > max) throw new Refus(413, 'Ce fichier dépasse 10 Mo.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  const json = async (req, max) => { try { const v = JSON.parse((await body(req, max)).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (e) { if (e instanceof Refus) throw e; } throw new Refus(400, 'Demande illisible.'); };
  const str = (v, label, max = 80) => { const s = typeof v === 'string' ? v.trim() : ''; if (!s || s.length > max) throw new Refus(400, `« ${label} » est obligatoire.`); return s; };
  const password = (v) => { if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw new Refus(400, 'Le mot de passe doit contenir au moins 10 caractères.'); return v; };
  // La date de naissance donne l'âge et l'anniversaire.
  const birthday = (v) => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v) || iso(toDate(v)) !== v || v < '1900-01-01' || v > today()) throw new Refus(400, 'Indiquez une date de naissance valide.'); return v; };
  const adult = (v) => { const b = birthday(v), t = today(); if (`${+b.slice(0, 4) + 18}${b.slice(4)}` > t) throw new Refus(400, 'Un adulte doit créer la famille. Il pourra ensuite ouvrir un accès aux enfants.'); return b; };
  const BUSY = 'Trop d’essais. Réessayez dans un quart d’heure.', TAKEN = 'Cet identifiant est déjà pris.';
  const canJoin = async () => many || !(await base.get('SELECT 1 FROM families'));
  // Inscription ouverte à tous : quelques familles par jour et par adresse, et un nombre total adapté à l'hébergement.
  async function checkJoin(ip) {
    if (!(await canJoin())) throw new Refus(403, 'La famille existe déjà. Connectez-vous.');
    if (!many) return;
    if (await limiter.over(`new:${ip}`, 5)) throw new Refus(429, 'Trop de familles créées depuis cette connexion. Réessayez demain.');
    if (places && Number((await base.get('SELECT COUNT(*) AS n FROM families')).n) >= places) throw new Refus(503, 'HOMI est complet pour le moment. De nouvelles places ouvriront bientôt.');
  }
  const enter = async (id, more) => { const token = await auth.startSession(base, id); return online ? { token, ...more } : Response.json({ ...more }, { headers: { 'Set-Cookie': auth.cookie(token) } }); };

  async function memberFields(b, old) {
    if (!['parent', 'enfant'].includes(b.role)) throw new Refus(400, 'Choisissez un rôle : parent ou enfant.');
    const m = { name: str(b.name, 'Prénom', 40), role: b.role, color: Number.isInteger(b.color) && b.color >= 0 && b.color < 6 ? b.color : 0, birth: birthday(b.birth), login: b.login ? str(b.login, 'Identifiant', 60).toLowerCase() : null, pass: old?.pass ?? null };
    if (b.password) m.pass = await auth.hashPassword(password(b.password));
    if (m.login && !m.pass) throw new Refus(400, 'Choisissez un mot de passe pour cet identifiant.');
    if (!m.login) m.pass = null;
    if (m.login && await base.get('SELECT 1 FROM members WHERE login=? AND id<>?', m.login, old?.id || '')) throw new Refus(400, TAKEN);
    return m;
  }

  const guard = async (keys) => { for (const k of keys) if (await limiter.over(k, k.startsWith('ip:') ? 10 : 60)) throw new Refus(429, BUSY); };
  const used = async (db) => Number((await (db === base ? base.get('SELECT COALESCE(SUM(size),0) AS n FROM files') : db.get('SELECT COALESCE(SUM(size),0) AS n FROM files WHERE family=:fam'))).n);
  const open = {
    'GET /api/state': async (req) => {
      const me = await auth.sessionMember(base, req), out = { poll, many, setup: await canJoin(), demo: !!providers?.demo, rev: {}, me: null, family: null, members: [] };
      if (!me) return out;
      const store = scoped(base, me.family), f = await store.get('SELECT name, zone, seen FROM families WHERE id=:fam');
      if (Date.now() - (f.seen || 0) > DAY) await store.run('UPDATE families SET seen=? WHERE id=:fam', Date.now());
      return { ...out, rev: await revs(store), me: { id: me.id, name: me.name, role: me.role, recovery: !!me.recovery }, family: { name: f.name, zone: f.zone }, members: await members(store, me) };
    },
    'POST /api/setup': async (req, ip) => {
      const b = await json(req);
      await checkJoin(ip);
      const name = str(b.family, 'Nom de la famille', 60), first = str(b.name, 'Prénom', 40), birth = adult(b.birth), login = str(b.login, 'Identifiant', 60).toLowerCase(), clear = password(b.password), id = newId(), recovery = auth.newRecovery(), store = scoped(base, newId());
      if (await base.get('SELECT 1 FROM members WHERE login=?', login)) throw new Refus(400, TAKEN);
      if (many) await limiter.count(`new:${ip}`, DAY);
      const pass = await auth.hashPassword(clear);
      await store.tx(async (t) => {
        if (!many && await t.raw.get('SELECT 1 FROM families')) throw new Refus(403, 'La famille existe déjà.');
        if (await t.raw.get('SELECT 1 FROM members WHERE login=?', login)) throw new Refus(400, TAKEN);
        await t.run('INSERT INTO families(id,name,created,seen) VALUES(:fam,?,?,?)', name, Date.now(), Date.now());
        await t.run(`INSERT INTO members(family,id,name,role,color,birth,login,pass,created,recovery) VALUES(:fam,?,?,'parent',0,?,?,?,?,?)`, id, first, birth, login, pass, new Date().toISOString(), auth.recoveryHash(recovery));
      });
      return enter(id, { recovery });
    },
    'POST /api/restore': async (req, ip) => {
      await checkJoin(ip);
      if (!req.body) throw new Refus(400, 'Choisissez un fichier de sauvegarde.');
      if (many) await limiter.count(`new:${ip}`, DAY);
      let pass = ''; try { pass = decodeURIComponent(req.headers.get('x-mot-de-passe') || ''); } catch {}
      const left = total ? Math.max(1, total - await used(base)) : 0;
      const store = await restoreBackup(base, pass, req.body, { max: room ? room + 30e6 : 800e6, room: room && left ? Math.min(room, left) : room, alone: !many });
      const p = school.refresh(store, 0).catch(() => {}); defer?.(p);
      return {};
    },
    // Mot de passe oublié : le code de secours en fixe un nouveau, puis il est remplacé.
    'POST /api/recover': async (req, ip) => {
      const b = await json(req), login = str(b.login, 'Identifiant', 60).toLowerCase(), clear = password(b.password), keys = [`ip:${ip}`, `id:${login}`];
      await guard(keys);
      const m = await base.get('SELECT id, family, recovery FROM members WHERE login=?', login);
      if (!same(auth.recoveryHash(b.code), m?.recovery || '-')) { for (const k of keys) await limiter.count(k); throw new Refus(401, 'Identifiant ou code de secours incorrect.'); }
      const recovery = auth.newRecovery(), pass = await auth.hashPassword(clear);
      const [won] = await base.all('UPDATE members SET pass=?, recovery=? WHERE id=? AND recovery=? RETURNING id', pass, auth.recoveryHash(recovery), m.id, m.recovery);
      if (!won) throw new Refus(401, 'Ce code de secours a déjà servi.');
      await base.run('DELETE FROM sessions WHERE member=?', m.id);
      for (const k of keys) await limiter.clear(k);
      return enter(m.id, { recovery });
    },
    'GET /api/sante': async () => { await base.get('SELECT 1'); return { ok: true }; },
    'POST /api/login': async (req, ip) => {
      const b = await json(req), login = str(b.login, 'Identifiant', 60).toLowerCase(), keys = [`ip:${ip}`, `id:${login}`];
      await guard(keys);
      const m = await base.get('SELECT id, pass FROM members WHERE login=?', login);
      if (!(await auth.checkPassword(String(b.password || ''), m?.pass))) { for (const k of keys) await limiter.count(k); throw new Refus(401, 'Identifiant ou mot de passe incorrect.'); }
      for (const k of keys) await limiter.clear(k);
      return enter(m.id);
    },
    'POST /api/logout': async (req) => { await auth.endSession(base, req); return online ? {} : Response.json({}, { headers: { 'Set-Cookie': auth.cookie('') } }); },
    // Relais de la maison : relié une fois par un code, puis reconnu par sa clé.
    'POST /api/relais/lier': async (req, ip) => { const k = `ip:${ip}`; await guard([k]); const r = await school.claim((await json(req)).code); if (!r) { await limiter.count(k); throw new Refus(400, 'Ce code n’est pas valable ou a expiré. Créez-en un nouveau dans HOMI.'); } return r; },
    'POST /api/relais/envoi': async (req) => { const r = await school.relay(req.headers.get('x-relais')); if (!r) throw new Refus(401, 'Ce relais n’est plus relié à HOMI.'); return school.receive(r, await json(req, 4e6)); },
    'POST /api/relais/oublier': async (req) => { const r = await school.relay(req.headers.get('x-relais')); return r ? school.unpair(r) : {}; },
    // Appelé toutes les quinze minutes par la base Supabase.
    'POST /api/tick': async (req) => { if (!online || !same(req.headers.get('x-tick') || '', base.sign('tick'))) throw new Refus(403, 'Demande refusée.'); await sweep(); const p = Promise.all([school.tick().catch(() => {}), alerts.tick().catch((e) => console.error('[rappels]', e.message))]); if (defer) defer(p); else await p; return {}; },
  };
  // Les enfants font tout comme les parents, sauf ce qui peut bloquer quelqu'un ou tout effacer :
  // rôle et accès des membres, retrait d'un membre, sauvegarde, suppression de la famille.
  const parents = (me) => { if (me.role !== 'parent') throw new Refus(403, 'Cette action est réservée aux parents.'); };
  const findMember = async (store, id) => { const m = await store.get('SELECT * FROM members WHERE family=:fam AND id=?', id); if (!m) throw new Refus(404, 'Membre introuvable.'); return m; };
  const oneParentLeft = async (store, id) => { if (!(await store.get(`SELECT 1 FROM members WHERE family=:fam AND role='parent' AND login IS NOT NULL AND id<>?`, id))) throw new Refus(400, 'Il faut garder au moins un parent avec un identifiant.'); };

  // Opérations graves : on redemande le mot de passe, au cas où l'appareil serait resté ouvert.
  const confirmed = async (me, given) => { const k = `id:${me.login}`; if (await limiter.over(k, 60)) throw new Refus(429, BUSY); if (!(await auth.checkPassword(String(given || ''), me.pass))) { await limiter.count(k); throw new Refus(403, 'Mot de passe incorrect.'); } };

  // Chaque route reçoit la personne, la vue de sa famille et de quoi prévenir les autres écrans.
  const routes = [
    ['GET', /^\/api\/rappels$/, () => ({ key: alerts.key })],
    ['POST', /^\/api\/rappels$/, async ({ me, store }, req) => alerts.add(store, me, req, await json(req))],
    ['POST', /^\/api\/rappels\/retirer$/, async ({ me, store }, req) => alerts.remove(store, me, await json(req))],
    ['POST', /^\/api\/rappels\/essai$/, async ({ me, store }, req) => { const k = `essai:${me.id}`; if (await limiter.over(k, 10)) throw new Refus(429, BUSY); await limiter.count(k); return alerts.trial(store, me, await json(req)); }],
    ['GET', /^\/api\/rev$/, ({ store }) => revs(store)],
    ['GET', /^\/api\/items$/, ({ me, store }) => listItems(store, me)],
    ['POST', /^\/api\/items\/(\w+)$/, async ({ me, store, notify }, req, [kind]) => { if (Number((await store.get('SELECT COUNT(*) AS n FROM items WHERE family=:fam')).n) >= MAX_ITEMS) throw new Refus(413, 'Cette famille a atteint le nombre maximal de fiches. Supprimez-en quelques-unes.'); const r = await createItem(store, me, kind, await json(req)); await notify('items'); return r; }],
    ['PATCH', /^\/api\/items\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => { const r = await updateItem(store, me, id, await json(req)); await notify('items'); return r; }],
    ['DELETE', /^\/api\/items\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => { await deleteItem(store, me, id); await notify('items'); return {}; }],
    ['POST', /^\/api\/tasks\/([\w-]+)\/toggle$/, async ({ me, store, notify }, req, [id]) => { await toggleTask(store, me, id); await notify('items'); return {}; }],
    ['POST', /^\/api\/shopping\/clear$/, async ({ store, notify }) => { for (const i of await store.all(`SELECT id, data FROM items WHERE family=:fam AND kind='shopping'`)) if (JSON.parse(i.data).done) await store.run('DELETE FROM items WHERE family=:fam AND id=?', i.id); await notify('items'); return {}; }],
    ['POST', /^\/api\/members$/, async ({ me, store, notify }, req) => { const b = await json(req); if (me.role !== 'parent') b.role = 'enfant'; const m = await memberFields(b); if (Number((await store.get('SELECT COUNT(*) AS n FROM members WHERE family=:fam')).n) >= MAX_MEMBERS) throw new Refus(400, 'Une famille compte 20 membres au plus.'); await store.run('INSERT INTO members(family,id,name,role,color,birth,login,pass,created) VALUES(:fam,?,?,?,?,?,?,?,?)', newId(), m.name, m.role, m.color, m.birth, m.login, m.pass, new Date().toISOString()); await notify('state'); return {}; }],
    ['PATCH', /^\/api\/members\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => {
      const old = await findMember(store, id), b = await json(req); if (me.role !== 'parent') Object.assign(b, { role: old.role, login: old.login, password: undefined });
      const m = await memberFields(b, old);
      if (m.role !== 'parent' || !m.login) await oneParentLeft(store, id);
      await store.run('UPDATE members SET name=?, role=?, color=?, birth=?, login=?, pass=? WHERE family=:fam AND id=?', m.name, m.role, m.color, m.birth, m.login, m.pass, id);
      if (m.pass !== old.pass && id !== me.id) await base.run('DELETE FROM sessions WHERE member=?', id);
      await notify('state'); return {};
    }],
    ['DELETE', /^\/api\/members\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => { parents(me); await findMember(store, id); await oneParentLeft(store, id); if (id === me.id) throw new Refus(400, 'Vous ne pouvez pas retirer votre propre compte.'); await store.run('DELETE FROM members WHERE family=:fam AND id=?', id); await notify('state'); return {}; }],
    ['PATCH', /^\/api\/family$/, async ({ me, store, notify }, req) => { const b = await json(req); await store.run('UPDATE families SET name=?, zone=? WHERE id=:fam', str(b.name, 'Nom de la famille', 60), ['A', 'B', 'C'].includes(b.zone) ? b.zone : null); await notify('state'); return {}; }],
    // Chacun, enfant compris, règle sa couleur et son mot de passe ; rôle et accès reviennent aux parents.
    ['PATCH', /^\/api\/me$/, async ({ me, store, notify }, req) => {
      const b = await json(req);
      if (b.color !== undefined) { if (!Number.isInteger(b.color) || b.color < 0 || b.color > 5) throw new Refus(400, 'Couleur inconnue.'); await store.run('UPDATE members SET color=? WHERE family=:fam AND id=?', b.color, me.id); }
      if (b.password !== undefined) { const next = password(b.password); await confirmed(me, b.current); await store.run('UPDATE members SET pass=? WHERE family=:fam AND id=?', await auth.hashPassword(next), me.id); await auth.endOthers(base, req, me.id); }
      await notify('state'); return {};
    }],
    // Nouveau code de secours pour soi ; l'ancien cesse de fonctionner.
    ['POST', /^\/api\/recovery$/, async ({ me, store, notify }, req) => { const b = await json(req); await confirmed(me, b.password); const recovery = auth.newRecovery(); await store.run('UPDATE members SET recovery=? WHERE family=:fam AND id=?', auth.recoveryHash(recovery), me.id); await notify('state'); return { recovery }; }],
    // Suppression définitive de la famille : la base efface en cascade tout ce qui lui appartient.
    ['POST', /^\/api\/family\/delete$/, async ({ me, store }, req) => {
      parents(me); const b = await json(req); await confirmed(me, b.password);
      const files = await store.all('SELECT id FROM files WHERE family=:fam');
      await store.run('DELETE FROM families WHERE id=:fam');
      for (const f of files) await store.delFile(f.id);
      return online ? {} : Response.json({}, { headers: { 'Set-Cookie': auth.cookie('') } });
    }],
    ['POST', /^\/api\/backup$/, async ({ me, store, notify }, req) => { parents(me); const b = await json(req); return new Response(ReadableStream.from(writeBackup(store, password(b.password))), { headers: { 'Content-Type': 'application/octet-stream' } }); }],
    ['GET', /^\/api\/vacances$/, ({ store }) => vacances(store)],
    ['POST', /^\/api\/files$/, async ({ me, store, notify }, req) => {
      const type = req.headers.get('content-type');
      if (!FILE_TYPES.includes(type)) throw new Refus(415, 'Formats acceptés : PDF, JPEG, PNG ou WebP.');
      const buf = await body(req, MAX_FILE), id = newId();
      if ((room && await used(store) + buf.length > room) || (total && await used(base) + buf.length > total)) throw new Refus(413, 'L’espace gratuit réservé aux documents est plein. Supprimez-en ou réduisez leur taille.');
      let name = 'document'; try { name = decodeURIComponent(req.headers.get('x-nom') || name).replace(/[\r\n"\\/]/g, '').slice(0, 120); } catch {}
      await store.run('INSERT INTO files(family,id,name,type,size,author,at) VALUES(:fam,?,?,?,?,?,?)', id, name, type, buf.length, me.id, Date.now());
      try { await store.putFile(id, buf); } catch (e) { await store.run('DELETE FROM files WHERE family=:fam AND id=?', id); throw e; }
      return { id, name };
    }],
    // Le navigateur ouvre un document dans un onglet, sans pouvoir y joindre la session : adresse signée, valable une minute.
    ['POST', /^\/api\/files\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => {
      const f = await store.get('SELECT * FROM files WHERE family=:fam AND id=?', id);
      const holder = f ? await store.all(`SELECT kind, data FROM items WHERE family=:fam AND ${store.field('file')}=?`, id) : [];
      if (!f || !(holder.some((h) => canRead(me, h.kind, JSON.parse(h.data))) || f.author === me.id)) throw new Refus(404, 'Fichier introuvable.');
      const end = Date.now() + 60e3;
      return { url: `files/${id}?e=${end}&s=${store.sign(`${id}.${end}`)}` };
    }],
    // Adresse personnelle de l'agenda, à donner au téléphone. Elle change avec le mot de passe, ce qui coupe l'ancienne.
    ['POST', /^\/api\/calendrier$/, ({ me }) => ({ path: `calendrier/${me.id}/${calKey(me)}.ics` })],
    ['GET', /^\/api\/school$/, ({ store }) => school.snapshot(store)],
    ['POST', /^\/api\/school\/connect$/, async ({ me, store, notify }, req) => {
      const b = await json(req); let secret, label;
      if (b.provider === 'ecoledirecte') { secret = { username: str(b.username, 'Identifiant', 120), password: str(b.password, 'Mot de passe', 200) }; label = 'École Directe'; }
      else if (b.provider === 'pronote' && b.qr) {
        let qr; try { qr = JSON.parse(b.qr); } catch {}
        if (!qr || ![qr.url, qr.login, qr.jeton].every((x) => typeof x === 'string')) throw new Refus(400, 'Cette image ne contient pas un QR code Pronote.');
        if (!/^\d{4}$/.test(b.pin || '')) throw new Refus(400, 'Le code choisi sur Pronote comporte 4 chiffres.');
        secret = { qr: { url: qr.url, login: qr.login, jeton: qr.jeton }, pin: b.pin }; label = 'Pronote';
      } else if (b.provider === 'pronote') { secret = { url: str(b.url, 'Adresse Pronote', 300), kind: b.as === 'eleve' ? 6 : 7, username: str(b.username, 'Identifiant', 120), password: str(b.password, 'Mot de passe', 200) }; label = 'Pronote'; }
      else if (b.provider === 'demo') { secret = {}; label = 'École de démonstration'; }
      else throw new Refus(400, 'Service scolaire inconnu.');
      return school.connect(store, me.id, b.provider, secret, label, b.account || undefined);
    }],
    ['POST', /^\/api\/school\/relais$/, ({ me, store }) => school.pair(store, me.id)],
    ['POST', /^\/api\/school\/answer$/, async ({ me, store, notify }, req) => { const b = await json(req); return school.answer(store, me.id, String(b.flow), b.answer); }],
    ['POST', /^\/api\/school\/sync$/, async ({ me, store, notify }, req) => { const b = await json(req); await school.refresh(store, b.force ? 60e3 : 10 * 60e3); return {}; }],
    ['DELETE', /^\/api\/school\/accounts\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => { await store.run('DELETE FROM school_accounts WHERE family=:fam AND id=?', id); await notify('school'); return {}; }],
    ['PATCH', /^\/api\/school\/students\/([\w-]+)$/, async ({ me, store, notify }, req, [id]) => { const b = await json(req); if (b.member) await findMember(store, b.member); await store.run('UPDATE students SET member=? WHERE family=:fam AND id=?', b.member || null, id); await notify('school'); return {}; }],
    ['POST', /^\/api\/school\/homework$/, async ({ me, store, notify }, req) => {
      const b = await json(req), s = await store.get('SELECT * FROM students WHERE family=:fam AND id=?', String(b.student));
      if (!s) throw new Refus(404, 'Devoir introuvable.');
      await store.run('INSERT INTO homework_done(family,student,hw,done) VALUES(:fam,?,?,?) ON CONFLICT(student,hw) DO UPDATE SET done=excluded.done', s.id, String(b.id).slice(0, 80), b.done ? 1 : 0);
      await notify('school'); return {};
    }],
  ];

  // Vacances scolaires officielles (données ouvertes de l'Éducation nationale), gardées une semaine.
  async function vacances(store) {
    const zone = (await store.get('SELECT zone FROM families WHERE id=:fam'))?.zone;
    if (!zone) return [];
    const key = `vacances:${zone}`, c = await base.get('SELECT * FROM cache WHERE key=?', key);
    if (c && Date.now() - c.at < 7 * 864e5) return JSON.parse(c.value);
    try {
      const where = `zones="Zone ${zone}" and end_date>"${new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)}" and population in ("-","Élèves")`;
      const r = await fetch(`https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records?limit=60&group_by=description,start_date,end_date&where=${encodeURIComponent(where)}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      // Les bornes sont données à minuit heure de Paris ; la fin est le matin de la reprise.
      const day = (s, shift = 0) => new Date(new Date(s).getTime() + shift).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
      const list = (await r.json()).results.map((x) => ({ title: x.description, start: day(x.start_date), end: x.end_date ? day(x.end_date, -36e5) : day(x.start_date) }))
        .map((v) => (v.end < v.start ? { ...v, end: v.start } : v));
      await base.run('INSERT INTO cache(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, at=excluded.at', key, JSON.stringify(list), Date.now());
      return list;
    } catch { return c ? JSON.parse(c.value) : []; }
  }

  const calKey = (m) => base.sign(`agenda.${m.id}.${m.pass}`);
  async function phoneCalendar(id, key) {
    const m = await base.get('SELECT * FROM members WHERE id=?', id);
    if (!m?.pass || !same(key, calKey(m))) throw new Refus(404, 'Cette adresse d’agenda n’est plus valable.');
    const store = scoped(base, m.family), f = await store.get('SELECT name FROM families WHERE id=:fam');
    return new Response(calendar(f.name, await listItems(store, m), await store.all('SELECT id, name, birth FROM members WHERE family=:fam')), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="homi.ics"' } });
  }
  async function download(id, q) {
    const end = Number(q.get('e'));
    const f = end > Date.now() && same(q.get('s') || '', base.sign(`${id}.${end}`)) && await base.get('SELECT * FROM files WHERE id=?', id), data = f && await base.getFile(id);
    if (!data) throw new Refus(404, 'Ce lien a expiré. Rouvrez le document depuis HOMI.');
    return new Response(data, { headers: { 'Content-Type': f.type, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}` } });
  }
  // Fichiers envoyés puis jamais rattachés, ou dont la fiche a été supprimée.
  async function sweep() {
    for (const f of await base.all(`SELECT id FROM files WHERE COALESCE(at,0)<? AND id NOT IN (SELECT ${base.field('file')} FROM items WHERE ${base.field('file')} IS NOT NULL)`, Date.now() - 864e5)) {
      await base.run('DELETE FROM files WHERE id=?', f.id); await base.delFile(f.id);
    }
  }
  // `path` commence par /api/ ; `ip` sert seulement à limiter les essais de connexion.
  async function handle(req, path, ip) {
    let r;
    try {
      const file = req.method === 'GET' && /^\/api\/files\/([\w-]+)$/.exec(path);
      const cal = req.method === 'GET' && /^\/api\/calendrier\/([\w-]+)\/([\w-]+)\.ics$/.exec(path);
      // En-tête propre à l'application : un autre site ne peut pas l'ajouter sans autorisation.
      if (req.method !== 'GET' && req.headers.get('x-homi') !== '1') throw new Refus(403, 'Demande refusée.');
      const key = `${req.method} ${path}`;
      let out;
      if (file) out = await download(file[1], new URL(req.url).searchParams);
      else if (cal) out = await phoneCalendar(cal[1], cal[2]);
      else if (Object.hasOwn(open, key)) out = await open[key](req, ip);
      else {
        const me = await auth.sessionMember(base, req);
        if (!me) throw new Refus(401, 'Votre session a expiré. Reconnectez-vous.');
        const ctx = { me, store: scoped(base, me.family), notify: (what) => notify(me.family, what) };
        for (const [m, re, fn] of routes) { const hit = m === req.method && re.exec(path); if (hit) { out = await fn(ctx, req, hit.slice(1)); break; } }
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
  return { handle, school, alerts, sweep };
}
