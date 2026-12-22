import { EcoleDirecte } from './ecoledirecte.js';
import { Pronote } from './pronote.js';
import { SchoolError, SchoolChallenge } from './common.js';
import { randomBytes, randomInt } from 'node:crypto';
import { newId, same } from '../crypto.js';
import { scoped } from '../scope.js';
import { today, clock } from '../../public/js/dates.js';

const EVERY = 15 * 60e3, MAX_NEWS = 60, LEASE = 3 * 60e3, ACTIVE = 30 * 864e5;
// `defer` : garde le serveur éveillé jusqu'à la fin d'un travail lancé après la réponse.
// `base` voit toutes les familles : il ne sert qu'à choisir les comptes à relever. Tout le reste passe par la vue d'une famille.
export function schoolService(base, notify, extra = {}, defer = () => {}) {
  const providers = { ecoledirecte: (s) => new EcoleDirecte(s), pronote: (s) => new Pronote(s), ...extra };
  const busy = new Map(); let closing = false;
  const saveSecret = (store, id) => (s) => store.run('UPDATE school_accounts SET secret=? WHERE family=:fam AND id=?', store.sealJson(s), id);

  async function register(store, provider, client, students, label, replace) {
    const id = replace || newId(), secret = store.sealJson(client.secret());
    await store.tx(async (t) => {
      if (replace) await t.run(`UPDATE school_accounts SET secret=?, status='ok', message=NULL, label=?, retry_at=NULL WHERE family=:fam AND id=?`, secret, label, id);
      else await t.run(`INSERT INTO school_accounts(family,id,provider,label,secret,status) VALUES(:fam,?,?,?,?,'ok')`, id, provider, label, secret);
      await enroll(t, id, students);
    });
    defer(sync(id).catch(() => {}));
    return { account: id };
  }
  // Retrouve ou ajoute les élèves d'un compte.
  async function enroll(t, id, students) {
      for (const s of students) {
        const old = await t.get('SELECT id FROM students WHERE family=:fam AND account=? AND (ext=? OR name=?)', id, s.ext, s.name);
        if (old) await t.run('UPDATE students SET ext=?, name=?, class=?, school=? WHERE family=:fam AND id=?', s.ext, s.name, s.class, s.school, old.id);
        else {
          // Rattachement automatique si le prénom correspond à un membre de la famille.
          const flat = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
          const words = flat(s.name).split(/[\s-]+/);
          const hits = (await t.all('SELECT id, name FROM members WHERE family=:fam')).filter((m) => words.includes(flat(m.name).split(/[\s-]+/)[0]));
          await t.run('INSERT INTO students(family,id,account,ext,name,class,school,member) VALUES(:fam,?,?,?,?,?,?,?)', newId(), id, s.ext, s.name, s.class, s.school, hits.length === 1 ? hits[0].id : null);
        }
      }
  }
  async function guarded(store, owner, provider, client, label, replace, run) {
    try { await run(); }
    catch (e) {
      if (!(e instanceof SchoolChallenge)) throw e;
      const id = newId();
      await store.run('DELETE FROM flows WHERE family=:fam AND until<?', Date.now());
      await store.run('INSERT INTO flows(family,id,owner,data,until) VALUES(:fam,?,?,?,?)', id, owner, store.sealJson({ provider, label, replace, secret: client.secret(), state: e.state }), Date.now() + 6e5);
      return { flow: id, challenge: e.challenge };
    }
    const students = provider === 'pronote' ? client.students() : client.secret().students;
    return register(store, provider, client, students, label, replace);
  }
  const connect = async (store, owner, provider, secret, label, replace) => {
    if (!Object.hasOwn(providers, provider)) throw new SchoolError('Service scolaire inconnu.');
    if (replace && !(await store.get('SELECT 1 FROM school_accounts WHERE family=:fam AND id=? AND provider=?', replace, provider))) throw new SchoolError('Ce compte n’existe plus.');
    const client = providers[provider](secret);
    return guarded(store, owner, provider, client, label, replace, () => client.connect());
  };
  const answer = async (store, owner, flow, value) => {
    const [row] = await store.all('DELETE FROM flows WHERE family=:fam AND id=? AND owner=? AND until>? RETURNING data', flow, owner, Date.now());
    if (!row) throw new SchoolError('Cette étape a expiré. Recommencez la connexion.');
    const f = store.openJson(row.data), client = providers[f.provider](f.secret);
    return guarded(store, owner, f.provider, client, f.label, f.replace, () => client.answer(f.state, value));
  };

  function sync(id) {
    if (closing && !busy.has(id)) return Promise.resolve();
    if (!busy.has(id)) busy.set(id, run(id).finally(() => busy.delete(id)));
    return busy.get(id);
  }
  async function record(t, id, old, data) {
    if (!(await t.get('SELECT 1 FROM students WHERE family=:fam AND id=?', id))) return; // compte retiré entre-temps
    await t.run('UPDATE students SET data=? WHERE family=:fam AND id=?', JSON.stringify(data), id);
    if (old) for (const n of changes(old, data)) await t.run('INSERT INTO news(family,student,type,title,body,at) VALUES(:fam,?,?,?,?,?)', id, n.type, n.title, n.body, Date.now());
    await t.run('DELETE FROM news WHERE family=:fam AND student=? AND id NOT IN (SELECT id FROM news WHERE student=? ORDER BY id DESC LIMIT ?)', id, id, MAX_NEWS);
  }
  async function run(id) {
    // Une seule synchronisation à la fois par compte, même avec plusieurs serveurs : un jeton Pronote ne sert qu'une fois.
    const [acc] = await base.all('UPDATE school_accounts SET busy_until=? WHERE id=? AND COALESCE(busy_until,0)<? RETURNING *', Date.now() + LEASE, id, Date.now());
    if (!acc) return;
    const store = scoped(base, acc.family);
    await notify(acc.family, 'school');
    try {
      if (!Object.hasOwn(providers, acc.provider)) throw new SchoolError('Service scolaire inconnu.', { reconnect: true });
      const client = providers[acc.provider](store.openJson(acc.secret)), save = saveSecret(store, id);
      const missing = new Set();
      for (const st of await store.all('SELECT * FROM students WHERE family=:fam AND account=?', id)) {
        const old = st.data ? JSON.parse(st.data) : null;
        const data = await client.read(st.ext, old, save);
        data.missing?.forEach((m) => missing.add(m));
        await store.tx((t) => record(t, st.id, old, data));
      }
      await save(client.secret());
      await store.run(`UPDATE school_accounts SET status='ok', message=?, last_sync=?, retry_at=NULL WHERE family=:fam AND id=?`, missing.size ? `Non disponible cette fois : ${[...missing].join(', ')}.` : null, Date.now(), id);
    } catch (e) {
      const ask = e instanceof SchoolChallenge;
      if (!ask && !(e instanceof SchoolError)) console.error('[école]', acc.provider, e.name, e.message);
      await store.run('UPDATE school_accounts SET status=?, message=?, retry_at=? WHERE family=:fam AND id=?', ask || e.reconnect ? 'reconnect' : 'error',
        ask ? 'École Directe demande de répondre à nouveau à la question de sécurité.' : e instanceof SchoolError ? e.message : 'Erreur inattendue. Nouvel essai bientôt.', Date.now() + (e.wait || 5 * 60e3), id);
    } finally {
      await store.run('UPDATE school_accounts SET busy_until=NULL WHERE family=:fam AND id=?', id); await notify(acc.family, 'school');
    }
  }
  // `age` : ne relance pas un compte synchronisé il y a moins longtemps que cela.
  const refresh = async (store, age) => Promise.all((await store.all(`SELECT * FROM school_accounts WHERE family=:fam AND status<>'reconnect' AND provider<>'relais'`))
    .filter((a) => (a.retry_at || 0) < Date.now() && Date.now() - (a.last_sync || 0) >= age).map((a) => sync(a.id)));
  // Relevé automatique : les comptes les plus en retard d'abord, par petits lots, pour les familles venues depuis un mois.
  const tick = async (max = 12) => {
    const h = clock.now().getHours(), now = Date.now(); if (h < 6 || h >= 23) return;
    const due = await base.all(`SELECT a.id FROM school_accounts a JOIN families f ON f.id=a.family WHERE a.status<>'reconnect' AND a.provider<>'relais' AND COALESCE(a.retry_at,0)<? AND COALESCE(a.last_sync,0)<=? AND COALESCE(a.busy_until,0)<? AND f.seen>? ORDER BY COALESCE(a.last_sync,0) LIMIT ?`, now, now - EVERY + 60e3, now, now - ACTIVE, max);
    const next = async () => { for (let a; (a = due.shift());) await sync(a.id); };
    await Promise.all([next(), next(), next(), next()]);
  };

  // Relais de la maison (dossier relais/) : École Directe refuse les serveurs hébergés, un ordinateur de la famille lit et envoie.
  // Le code affiché dans HOMI sert une fois, un quart d'heure ; il donne au relais une clé limitée à cet envoi.
  const spot = (code) => `relais:${base.sign(`relais:${code}`)}`;
  async function pair(store, owner) {
    const code = Array.from({ length: 10 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('');
    await store.run('DELETE FROM flows WHERE family=:fam AND until<?', Date.now());
    await store.run('INSERT INTO flows(family,id,owner,data,until) VALUES(:fam,?,?,?,?)', spot(code), owner, store.sealJson({}), Date.now() + 9e5);
    return { code: `${code.slice(0, 5)}-${code.slice(5)}` };
  }
  async function claim(code) {
    const [row] = await base.all('DELETE FROM flows WHERE id=? AND until>? RETURNING family', spot(String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')), Date.now());
    if (!row) return null;
    const store = scoped(base, row.family), id = newId(), key = randomBytes(32).toString('base64url');
    await store.run("DELETE FROM school_accounts WHERE family=:fam AND provider='relais' AND id NOT IN (SELECT account FROM students WHERE family=:fam)");
    await store.run("INSERT INTO school_accounts(family,id,provider,label,secret,status,message) VALUES(:fam,?,'relais','École Directe',?,'ok','En attente du premier envoi de l’ordinateur')", id, store.sealJson({ key }));
    await notify(row.family, 'school');
    return { token: `${id}.${key}`, family: (await base.get('SELECT name FROM families WHERE id=?', row.family)).name };
  }
  async function relay(token) {
    const [id, key] = String(token || '').split('.'), acc = id && key && await base.get("SELECT * FROM school_accounts WHERE id=? AND provider='relais'", id);
    if (!acc) return null; const store = scoped(base, acc.family);
    return same(key, store.openJson(acc.secret).key) ? { id, store, family: acc.family } : null;
  }
  async function receive({ id, store, family }, b) {
    const students = (Array.isArray(b.students) ? b.students : []).slice(0, 12).filter((s) => s && typeof s === 'object' && s.ext && s.name).map((s) => ({ ext: text(s.ext, 40), name: text(s.name, 80), class: text(s.class, 80), school: text(s.school, 120), data: tidy(s.data) }));
    await store.tx(async (t) => {
      await enroll(t, id, students);
      for (const s of students) { const st = await t.get('SELECT id, data FROM students WHERE family=:fam AND account=? AND ext=?', id, s.ext), old = st.data ? JSON.parse(st.data) : null; await record(t, st.id, old, { ...old, ...s.data }); }
      const status = ['ok', 'error', 'reconnect'].includes(b.status) ? b.status : 'ok';
      await t.run('UPDATE school_accounts SET status=?, message=?, last_sync=COALESCE(?,last_sync) WHERE family=:fam AND id=?', status, status === 'ok' ? null : text(b.message, 300), status === 'ok' ? Date.now() : null, id);
    });
    await notify(family, 'school'); return {};
  }
  const unpair = async ({ id, store, family }) => { await store.run('DELETE FROM school_accounts WHERE family=:fam AND id=?', id); await notify(family, 'school'); return {}; };

  async function snapshot(store) {
    const marks = await store.all('SELECT student, hw, done FROM homework_done WHERE family=:fam');
    const students = (await store.all('SELECT * FROM students WHERE family=:fam ORDER BY name')).map((s) => {
      const done = Object.fromEntries(marks.filter((r) => r.student === s.id).map((r) => [r.hw, !!r.done]));
      const d = s.data ? JSON.parse(s.data) : null;
      d?.homework?.forEach((h) => { h.done = done[h.id] ?? h.done; });
      return { id: s.id, account: s.account, name: s.name, class: s.class, school: s.school, member: s.member, data: d };
    });
    const accounts = await store.all('SELECT id, provider, label, status, message, last_sync, busy_until FROM school_accounts WHERE family=:fam');
    return {
      students, news: (await store.all('SELECT * FROM news WHERE family=:fam ORDER BY id DESC LIMIT 200')).slice(0, 40),
      accounts: accounts.map(({ busy_until: b, ...a }) => ({ ...a, busy: (b || 0) > Date.now() })),
      lastSync: accounts.reduce((m, a) => Math.max(m, a.last_sync || 0), 0) || null,
    };
  }
  return { pair, claim, relay, receive, unpair, connect, answer, sync, refresh, tick, every: EVERY, snapshot, idle: () => { closing = true; return Promise.allSettled([...busy.values()]); } };
}

const text = (v, max) => (v == null ? '' : String(v).slice(0, max));
// Ce qu'envoie le relais est vérifié : seulement les rubriques connues, et des valeurs simples.
const NEED = { grades: ['date'], homework: ['due'], lessons: ['start', 'end'], absences: ['date'], periods: ['id'], averages: ['subject'], overall: ['period'] };
export function tidy(d) {
  const out = {}; if (!d || typeof d !== 'object') return out;
  for (const [k, need] of Object.entries(NEED)) if (Array.isArray(d[k])) out[k] = d[k].slice(0, 2000).filter((x) => x && typeof x === 'object' && need.every((n) => typeof x[n] === 'string')).map((x) => Object.fromEntries(Object.entries(x).slice(0, 30).filter(([, v]) => v === null || ['string', 'boolean'].includes(typeof v) || Number.isFinite(v)).map(([n, v]) => [n, typeof v === 'string' ? v.slice(0, 5000) : v])));
  if (typeof d.current === 'string') out.current = d.current.slice(0, 40);
  if (Array.isArray(d.missing)) out.missing = d.missing.slice(0, 8).map((x) => text(x, 40));
  return out;
}
export function changes(old, now) {
  const out = [], fresh = (k) => { if (!old[k]) return []; const seen = new Set(old[k].map((x) => x.id)); return (now[k] || []).filter((x) => !seen.has(x.id)); };
  for (const g of fresh('grades')) out.push({ type: 'grade', title: `${g.text}${g.value !== null ? `/${g.out}` : ''} en ${g.subject}`, body: g.title });
  for (const h of fresh('homework')) if (h.due >= today()) out.push({ type: 'homework', title: `${h.test ? 'Contrôle' : 'Nouveau devoir'} en ${h.subject}`, body: `Pour le ${h.due.slice(8)}/${h.due.slice(5, 7)}` });
  for (const a of fresh('absences')) out.push({ type: 'absence', title: a.type, body: [a.label, a.reason].filter(Boolean).join(' · ') });
  if (old.lessons) {
    const was = new Set(old.lessons.filter((l) => l.cancelled).map((l) => l.id));
    for (const l of now.lessons || []) if (l.cancelled && !was.has(l.id) && l.start.slice(0, 10) >= today())
      out.push({ type: 'cancelled', title: `${l.subject} annulé`, body: `Le ${l.start.slice(8, 10)}/${l.start.slice(5, 7)} à ${l.start.slice(11)}` });
  }
  return out;
}
