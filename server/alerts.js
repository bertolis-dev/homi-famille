// Rappels sur chaque appareil qui les a demandés : les poubelles la veille au soir ; les rendez-vous dans l'heure qui
// précède, ou la veille au soir s'ils n'ont pas d'heure.
// L'inscription d'un appareil suit sa session : se déconnecter ou changer de mot de passe l'arrête.
import { sha, newId } from './crypto.js';
import { tokenOf } from './auth.js';
import { Refus, listItems } from './items.js';
import { device, pusher } from './push.js';
import { scoped } from './scope.js';
import { addDays, clock, iso, occurrencesBetween, toDate } from '../public/js/dates.js';
import { binName, binsOn, isBin } from '../public/js/poubelles.js';
const FROM = 19, TO = 22, MAX = 10, HOUR = 36e5;
const mine = (a) => (i) => !i.members?.length || i.members.includes(a.member), flag = (v, old, first) => (typeof v === 'boolean' ? +v : old ?? first);
const clockText = (t) => `${+t.slice(0, 2)} h${t.slice(3) === '00' ? '' : ` ${t.slice(3)}`}`;
// Chaque passage a sa clé, heure comprise : un rendez-vous déplacé est rappelé de nouveau.
const keyOf = (e, day) => `${day}|${e.id}|${e.time || ''}`, starts = (e, day) => occurrencesBetween(e.date, e.repeat, day, day, e.until).length > 0;
// Les rendez-vous à rappeler maintenant, à un quart d'heure près.
export function due(events, now) {
  const t = iso(now), next = addDays(t, 1), evening = now.getHours() >= FROM && now.getHours() < TO, out = [];
  for (const e of events) for (const day of [t, next]) {
    if (!starts(e, day)) continue;
    if (!e.time) { if (evening && day === next) out.push({ e, day }); continue; }
    const at = toDate(day); at.setHours(+e.time.slice(0, 2), +e.time.slice(3, 5));
    if (at > now && at - now <= HOUR) out.push({ e, day });
  }
  return out;
}
export function alertService(base, call) {
  const push = pusher(base, call), drop = (id) => base.run('DELETE FROM alerts WHERE id=?', id);
  async function add(store, me, req, b) {
    const d = device(b), s = sha(tokenOf(req));
    if (!d) throw new Refus(400, 'Cet appareil ne permet pas les notifications.');
    // Un appareil n'est inscrit qu'une fois, pour la dernière personne connectée ; le rappel du soir n'est pas renvoyé.
    const old = await base.get('SELECT member, sent, bins, agenda, done FROM alerts WHERE endpoint=?', d.endpoint);
    const o = old?.member === me.id ? old : {};
    await base.run('DELETE FROM alerts WHERE endpoint=?', d.endpoint);
    if (Number((await store.get('SELECT COUNT(*) AS n FROM alerts WHERE family=:fam AND member=?', me.id)).n) >= MAX) throw new Refus(400, `Pas plus de ${MAX} appareils par personne.`);
    await store.run('INSERT INTO alerts(family,id,member,session,endpoint,p256dh,auth,sent,bins,agenda,done) VALUES(:fam,?,?,?,?,?,?,?,?,?,?)', newId(), me.id, s, d.endpoint, d.p256dh, d.auth, o.sent, flag(b.bins, o.bins, 1), flag(b.agenda, o.agenda, 0), o.done);
    return {};
  }
  const remove = async (store, me, b) => { await store.run('DELETE FROM alerts WHERE family=:fam AND member=? AND endpoint=?', me.id, String(b.endpoint || '')); return {}; };
  async function trial(store, me, b) {
    const a = await store.get('SELECT * FROM alerts WHERE family=:fam AND member=? AND endpoint=?', me.id, String(b.endpoint || ''));
    if (!a) throw new Refus(404, 'Activez d’abord un rappel sur cet appareil.');
    const r = await push.send(a, { title: 'HOMI', body: 'Les rappels fonctionnent sur cet appareil.', url: '#/agenda', tag: 'essai' }, 300);
    if (r === 'parti') await drop(a.id);
    if (r !== 'ok') throw new Refus(502, 'La notification n’est pas partie. Désactivez puis réactivez le rappel.');
    return {};
  }
  // Appelé tous les quarts d'heure. Chaque envoi est d'abord réservé : deux passages en même temps n'en font qu'un.
  async function binTick() {
    const now = clock.now(); if (now.getHours() < FROM || now.getHours() >= TO) return;
    const day = addDays(iso(now), 1), all = await base.all('SELECT a.*, m.role FROM alerts a JOIN members m ON m.id=a.member JOIN sessions s ON s.hash=a.session WHERE a.bins=1 AND s.expires>? AND (a.sent IS NULL OR a.sent<>?)', Date.now(), day), by = Map.groupBy(all, (a) => a.family);
    const jobs = [];
    for (const [family, list] of by) {
      const store = scoped(base, family), seen = {};
      for (const a of list) {
        const bins = (seen[a.role] ??= binsOn(await listItems(store, { role: a.role }, 'event'), day)).filter(mine(a));
        if (bins.length) jobs.push({ a, body: `Demain : ${[...new Set(bins.map(binName))].join(', ')}.` });
      }
    }
    const one = async ({ a, body }) => {
      if (!(await base.all('UPDATE alerts SET sent=? WHERE id=? AND (sent IS NULL OR sent<>?) RETURNING id', day, a.id, day)).length) return;
      const r = await push.send(a, { title: 'Poubelles à sortir', body, url: '#/maison/poubelles', tag: `poubelles-${day}` });
      if (r === 'parti') await drop(a.id); else if (r === 'erreur') await base.run('UPDATE alerts SET sent=NULL WHERE id=?', a.id);
    };
    while (jobs.length) await Promise.all(jobs.splice(0, 10).map(one));
  }
  async function agendaTick() {
    const now = clock.now(), t = iso(now), all = await base.all('SELECT a.*, m.role FROM alerts a JOIN members m ON m.id=a.member JOIN sessions s ON s.hash=a.session WHERE a.agenda=1 AND s.expires>?', Date.now()), jobs = [];
    for (const [family, list] of Map.groupBy(all, (a) => a.family)) {
      const store = scoped(base, family), seen = {};
      for (const a of list) {
        const done = JSON.parse(a.done || '[]'), l = (seen[a.role] ??= due((await listItems(store, { role: a.role }, 'event')).filter((e) => !isBin(e)), now)).filter(({ e, day }) => mine(a)(e) && !done.includes(keyOf(e, day)));
        if (l.length) jobs.push({ a, l, done: done.filter((k) => k.slice(0, 10) >= t) });
      }
    }
    const one = async ({ a, l, done }) => {
      const save = (from, to) => base.all(`UPDATE alerts SET done=? WHERE id=? AND COALESCE(done,'')=? RETURNING id`, to, a.id, from), all = JSON.stringify([...done, ...l.map(({ e, day }) => keyOf(e, day))]);
      if (!(await save(a.done || '', all)).length) return;
      const eve = l.filter(({ e }) => !e.time), failed = [], out = l.filter(({ e }) => e.time).map((x) => ({ keys: [x], m: { title: x.e.title, body: [`${x.day === t ? 'Aujourd’hui' : 'Demain'} à ${clockText(x.e.time)}`, x.e.place].filter(Boolean).join(', '), url: '#/agenda', tag: keyOf(x.e, x.day) } }));
      if (eve.length) out.push({ keys: eve, m: { title: 'À l’agenda demain', body: eve.map(({ e }) => e.title).join(', ').slice(0, 300), url: '#/agenda', tag: `veille-${eve[0].day}` } });
      for (const { keys, m } of out) { const r = await push.send(a, m, 2700); if (r === 'parti') return drop(a.id); if (r === 'erreur') failed.push(...keys.map(({ e, day }) => keyOf(e, day))); }
      if (failed.length) await save(all, JSON.stringify(JSON.parse(all).filter((k) => !failed.includes(k))));
    };
    while (jobs.length) await Promise.all(jobs.splice(0, 10).map(one));
  }
  const tick = async () => { const r = await Promise.allSettled([binTick(), agendaTick()]), bad = r.find((x) => x.status === 'rejected'); if (bad) throw bad.reason; };
  return { key: push.key, add, remove, trial, tick };
}
