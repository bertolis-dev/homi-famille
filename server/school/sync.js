import { EcoleDirecte } from './ecoledirecte.js';
import { Pronote } from './pronote.js';
import { SchoolError, SchoolChallenge } from './common.js';
import { newId } from '../db.js';
import { today } from '../../public/js/dates.js';

const EVERY = 15 * 60e3, MAX_NEWS = 60;
export function schoolService(store, notify, extra = {}) {
  const providers = { ecoledirecte: (s) => new EcoleDirecte(s), pronote: (s) => new Pronote(s), ...extra };
  const flows = new Map(), busy = new Map(); let closing = false;
  const saveSecret = (id) => (s) => store.run('UPDATE school_accounts SET secret=? WHERE id=?', store.sealJson(s), id);

  function register(provider, client, students, label, replace) {
    const id = replace || newId();
    store.tx(() => {
      if (replace) store.run(`UPDATE school_accounts SET secret=?, status='ok', message=NULL, label=?, retry_at=NULL WHERE id=?`, store.sealJson(client.secret()), label, id);
      else store.run('INSERT INTO school_accounts VALUES(?,?,?,?,?,?,?,?)', id, provider, label, store.sealJson(client.secret()), 'ok', null, null, null);
      for (const s of students) {
        const old = store.get('SELECT id FROM students WHERE account=? AND (ext=? OR name=?)', id, s.ext, s.name);
        if (old) store.run('UPDATE students SET ext=?, name=?, class=?, school=? WHERE id=?', s.ext, s.name, s.class, s.school, old.id);
        else {
          // Rattachement automatique si le prénom correspond à un membre de la famille.
          const flat = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
          const words = flat(s.name).split(/[\s-]+/);
          const hits = store.all('SELECT id, name FROM members').filter((m) => words.includes(flat(m.name).split(/[\s-]+/)[0]));
          store.run('INSERT INTO students VALUES(?,?,?,?,?,?,?,NULL)', newId(), id, s.ext, s.name, s.class, s.school, hits.length === 1 ? hits[0].id : null);
        }
      }
    });
    sync(id).catch(() => {});
    return { account: id };
  }
  async function guarded(owner, provider, client, label, replace, run) {
    let id = null;
    try { await run(); }
    catch (e) {
      if (!(e instanceof SchoolChallenge)) throw e;
      id = newId();
      for (const [k, f] of flows) if (f.until < Date.now()) flows.delete(k);
      flows.set(id, { owner, provider, client, label, replace, resume: e.resume, until: Date.now() + 6e5 });
      return { flow: id, challenge: e.challenge };
    }
    const students = provider === 'pronote' ? client.students() : client.secret().students;
    return register(provider, client, students, label, replace);
  }
  const connect = (owner, provider, secret, label, replace) => {
    if (!providers[provider]) throw new SchoolError('Service scolaire inconnu.');
    if (replace && !store.get('SELECT 1 FROM school_accounts WHERE id=? AND provider=?', replace, provider)) throw new SchoolError('Ce compte n’existe plus.');
    const client = providers[provider](secret);
    return guarded(owner, provider, client, label, replace, () => client.connect());
  };
  const answer = (owner, flow, value) => {
    const f = flows.get(flow);
    if (!f || f.owner !== owner || f.until < Date.now()) throw new SchoolError('Cette étape a expiré. Recommencez la connexion.');
    flows.delete(flow);
    return guarded(owner, f.provider, f.client, f.label, f.replace, () => f.resume(value));
  };

  function sync(id) {
    if (closing && !busy.has(id)) return Promise.resolve();
    if (!busy.has(id)) busy.set(id, run(id).finally(() => { busy.delete(id); notify('school'); }));
    return busy.get(id);
  }
  async function run(id) {
    const acc = store.get('SELECT * FROM school_accounts WHERE id=?', id);
    if (!acc) return;
    notify('school');
    try {
      const client = providers[acc.provider](store.openJson(acc.secret)), save = saveSecret(id);
      const missing = new Set();
      for (const st of store.all('SELECT * FROM students WHERE account=?', id)) {
        const old = st.data ? JSON.parse(st.data) : null;
        const data = await client.read(st.ext, old, save);
        data.missing?.forEach((m) => missing.add(m));
        store.tx(() => {
          if (!store.get('SELECT 1 FROM students WHERE id=?', st.id)) return; // compte retiré entre-temps
          store.run('UPDATE students SET data=? WHERE id=?', JSON.stringify(data), st.id);
          if (old) for (const n of changes(old, data)) store.run('INSERT INTO news(student,type,title,body,at) VALUES(?,?,?,?,?)', st.id, n.type, n.title, n.body, Date.now());
          store.run('DELETE FROM news WHERE student=? AND id NOT IN (SELECT id FROM news WHERE student=? ORDER BY id DESC LIMIT ?)', st.id, st.id, MAX_NEWS);
        });
      }
      save(client.secret());
      store.run(`UPDATE school_accounts SET status='ok', message=?, last_sync=?, retry_at=NULL WHERE id=?`, missing.size ? `Non disponible cette fois : ${[...missing].join(', ')}.` : null, Date.now(), id);
    } catch (e) {
      const ask = e instanceof SchoolChallenge;
      if (!ask && !(e instanceof SchoolError)) console.error('[école]', acc.provider, e.name, e.message);
      store.run('UPDATE school_accounts SET status=?, message=?, retry_at=? WHERE id=?', ask || e.reconnect ? 'reconnect' : 'error',
        ask ? 'École Directe demande de répondre à nouveau à la question de sécurité.' : e instanceof SchoolError ? e.message : 'Erreur inattendue. Nouvel essai bientôt.', e.wait ? Date.now() + e.wait : null, id);
    }
  }
  // `age` : ne relance pas un compte synchronisé il y a moins longtemps que cela.
  const refresh = (age) => Promise.all(store.all(`SELECT * FROM school_accounts WHERE status<>'reconnect'`)
    .filter((a) => (a.retry_at || 0) < Date.now() && Date.now() - (a.last_sync || 0) >= age).map((a) => sync(a.id)));
  const timer = setInterval(() => { const h = new Date().getHours(); if (h >= 6 && h < 23) refresh(EVERY - 5e3); }, EVERY);
  timer.unref();

  function snapshot(me) {
    const parent = me.role === 'parent';
    const students = store.all('SELECT * FROM students ORDER BY name').filter((s) => parent || s.member === me.id).map((s) => {
      const done = Object.fromEntries(store.all('SELECT hw, done FROM homework_done WHERE student=?', s.id).map((r) => [r.hw, !!r.done]));
      const d = s.data ? JSON.parse(s.data) : null;
      d?.homework?.forEach((h) => { h.done = done[h.id] ?? h.done; });
      return { id: s.id, account: s.account, name: s.name, class: s.class, school: s.school, member: s.member, data: d };
    });
    const ids = new Set(students.map((s) => s.id));
    return {
      students, news: store.all('SELECT * FROM news ORDER BY id DESC LIMIT 200').filter((n) => ids.has(n.student)).slice(0, 40),
      accounts: parent ? store.all('SELECT id, provider, label, status, message, last_sync FROM school_accounts').map((a) => ({ ...a, busy: busy.has(a.id) })) : [],
      lastSync: store.get('SELECT MAX(last_sync) t FROM school_accounts').t,
    };
  }
  return { connect, answer, sync, refresh, snapshot, idle: () => { closing = true; return Promise.allSettled([...busy.values()]); }, stop: () => clearInterval(timer) };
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
