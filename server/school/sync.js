import { EcoleDirecte } from './ecoledirecte.js';
import { Pronote } from './pronote.js';
import { SchoolError, SchoolChallenge } from './common.js';
import { newId } from '../crypto.js';
import { today, clock } from '../../public/js/dates.js';

const EVERY = 15 * 60e3, MAX_NEWS = 60, LEASE = 3 * 60e3;
// `defer` : garde le serveur éveillé jusqu'à la fin d'un travail lancé après la réponse.
export function schoolService(store, notify, extra = {}, defer = () => {}) {
  const providers = { ecoledirecte: (s) => new EcoleDirecte(s), pronote: (s) => new Pronote(s), ...extra };
  const busy = new Map(); let closing = false;
  const saveSecret = (id) => (s) => store.run('UPDATE school_accounts SET secret=? WHERE id=?', store.sealJson(s), id);

  async function register(provider, client, students, label, replace) {
    const id = replace || newId(), secret = store.sealJson(client.secret());
    await store.tx(async (t) => {
      if (replace) await t.run(`UPDATE school_accounts SET secret=?, status='ok', message=NULL, label=?, retry_at=NULL WHERE id=?`, secret, label, id);
      else await t.run(`INSERT INTO school_accounts(id,provider,label,secret,status) VALUES(?,?,?,?,'ok')`, id, provider, label, secret);
      for (const s of students) {
        const old = await t.get('SELECT id FROM students WHERE account=? AND (ext=? OR name=?)', id, s.ext, s.name);
        if (old) await t.run('UPDATE students SET ext=?, name=?, class=?, school=? WHERE id=?', s.ext, s.name, s.class, s.school, old.id);
        else {
          // Rattachement automatique si le prénom correspond à un membre de la famille.
          const flat = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
          const words = flat(s.name).split(/[\s-]+/);
          const hits = (await t.all('SELECT id, name FROM members')).filter((m) => words.includes(flat(m.name).split(/[\s-]+/)[0]));
          await t.run('INSERT INTO students VALUES(?,?,?,?,?,?,?,NULL)', newId(), id, s.ext, s.name, s.class, s.school, hits.length === 1 ? hits[0].id : null);
        }
      }
    });
    defer(sync(id).catch(() => {}));
    return { account: id };
  }
  async function guarded(owner, provider, client, label, replace, run) {
    try { await run(); }
    catch (e) {
      if (!(e instanceof SchoolChallenge)) throw e;
      const id = newId();
      await store.run('DELETE FROM flows WHERE until<?', Date.now());
      await store.run('INSERT INTO flows VALUES(?,?,?,?)', id, owner, store.sealJson({ provider, label, replace, secret: client.secret(), state: e.state }), Date.now() + 6e5);
      return { flow: id, challenge: e.challenge };
    }
    const students = provider === 'pronote' ? client.students() : client.secret().students;
    return register(provider, client, students, label, replace);
  }
  const connect = async (owner, provider, secret, label, replace) => {
    if (!Object.hasOwn(providers, provider)) throw new SchoolError('Service scolaire inconnu.');
    if (replace && !(await store.get('SELECT 1 FROM school_accounts WHERE id=? AND provider=?', replace, provider))) throw new SchoolError('Ce compte n’existe plus.');
    const client = providers[provider](secret);
    return guarded(owner, provider, client, label, replace, () => client.connect());
  };
  const answer = async (owner, flow, value) => {
    const [row] = await store.all('DELETE FROM flows WHERE id=? AND owner=? AND until>? RETURNING data', flow, owner, Date.now());
    if (!row) throw new SchoolError('Cette étape a expiré. Recommencez la connexion.');
    const f = store.openJson(row.data), client = providers[f.provider](f.secret);
    return guarded(owner, f.provider, client, f.label, f.replace, () => client.answer(f.state, value));
  };

  function sync(id) {
    if (closing && !busy.has(id)) return Promise.resolve();
    if (!busy.has(id)) busy.set(id, run(id).finally(() => busy.delete(id)));
    return busy.get(id);
  }
  async function run(id) {
    // Une seule synchronisation à la fois par compte, même avec plusieurs serveurs : un jeton Pronote ne sert qu'une fois.
    const [acc] = await store.all('UPDATE school_accounts SET busy_until=? WHERE id=? AND COALESCE(busy_until,0)<? RETURNING *', Date.now() + LEASE, id, Date.now());
    if (!acc) return;
    await notify('school');
    try {
      const client = providers[acc.provider](store.openJson(acc.secret)), save = saveSecret(id);
      const missing = new Set();
      for (const st of await store.all('SELECT * FROM students WHERE account=?', id)) {
        const old = st.data ? JSON.parse(st.data) : null;
        const data = await client.read(st.ext, old, save);
        data.missing?.forEach((m) => missing.add(m));
        await store.tx(async (t) => {
          if (!(await t.get('SELECT 1 FROM students WHERE id=?', st.id))) return; // compte retiré entre-temps
          await t.run('UPDATE students SET data=? WHERE id=?', JSON.stringify(data), st.id);
          if (old) for (const n of changes(old, data)) await t.run('INSERT INTO news(student,type,title,body,at) VALUES(?,?,?,?,?)', st.id, n.type, n.title, n.body, Date.now());
          await t.run('DELETE FROM news WHERE student=? AND id NOT IN (SELECT id FROM news WHERE student=? ORDER BY id DESC LIMIT ?)', st.id, st.id, MAX_NEWS);
        });
      }
      await save(client.secret());
      await store.run(`UPDATE school_accounts SET status='ok', message=?, last_sync=?, retry_at=NULL WHERE id=?`, missing.size ? `Non disponible cette fois : ${[...missing].join(', ')}.` : null, Date.now(), id);
    } catch (e) {
      const ask = e instanceof SchoolChallenge;
      if (!ask && !(e instanceof SchoolError)) console.error('[école]', acc.provider, e.name, e.message);
      await store.run('UPDATE school_accounts SET status=?, message=?, retry_at=? WHERE id=?', ask || e.reconnect ? 'reconnect' : 'error',
        ask ? 'École Directe demande de répondre à nouveau à la question de sécurité.' : e instanceof SchoolError ? e.message : 'Erreur inattendue. Nouvel essai bientôt.', e.wait ? Date.now() + e.wait : null, id);
    } finally {
      await store.run('UPDATE school_accounts SET busy_until=NULL WHERE id=?', id); await notify('school');
    }
  }
  // `age` : ne relance pas un compte synchronisé il y a moins longtemps que cela.
  const refresh = async (age) => Promise.all((await store.all(`SELECT * FROM school_accounts WHERE status<>'reconnect'`))
    .filter((a) => (a.retry_at || 0) < Date.now() && Date.now() - (a.last_sync || 0) >= age).map((a) => sync(a.id)));
  const tick = async () => { const h = clock.now().getHours(); if (h >= 6 && h < 23) await refresh(EVERY - 60e3); };

  async function snapshot(me) {
    const parent = me.role === 'parent', marks = await store.all('SELECT student, hw, done FROM homework_done');
    const students = (await store.all('SELECT * FROM students ORDER BY name')).filter((s) => parent || s.member === me.id).map((s) => {
      const done = Object.fromEntries(marks.filter((r) => r.student === s.id).map((r) => [r.hw, !!r.done]));
      const d = s.data ? JSON.parse(s.data) : null;
      d?.homework?.forEach((h) => { h.done = done[h.id] ?? h.done; });
      return { id: s.id, account: s.account, name: s.name, class: s.class, school: s.school, member: s.member, data: d };
    });
    const ids = new Set(students.map((s) => s.id)), accounts = await store.all('SELECT id, provider, label, status, message, last_sync, busy_until FROM school_accounts');
    return {
      students, news: (await store.all('SELECT * FROM news ORDER BY id DESC LIMIT 200')).filter((n) => ids.has(n.student)).slice(0, 40),
      accounts: parent ? accounts.map(({ busy_until: b, ...a }) => ({ ...a, busy: (b || 0) > Date.now() })) : [],
      lastSync: accounts.reduce((m, a) => Math.max(m, a.last_sync || 0), 0) || null,
    };
  }
  return { connect, answer, sync, refresh, tick, every: EVERY, snapshot, idle: () => { closing = true; return Promise.allSettled([...busy.values()]); } };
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
