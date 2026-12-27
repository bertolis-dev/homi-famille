// Rappel des poubelles : la veille au soir, sur chaque appareil qui l'a demandé.
// L'inscription d'un appareil suit sa session : se déconnecter ou changer de mot de passe l'arrête.
import { sha, newId } from './crypto.js';
import { tokenOf } from './auth.js';
import { Refus, listItems } from './items.js';
import { device, pusher } from './push.js';
import { scoped } from './scope.js';
import { addDays, clock, iso } from '../public/js/dates.js';
import { binName, binsOn } from '../public/js/poubelles.js';
const FROM = 19, TO = 22, MAX = 10;
export function alertService(base, call) {
  const push = pusher(base, call), drop = (id) => base.run('DELETE FROM alerts WHERE id=?', id);
  async function add(store, me, req, b) {
    const d = device(b), s = sha(tokenOf(req));
    if (!d) throw new Refus(400, 'Cet appareil ne permet pas les notifications.');
    // Un appareil n'est inscrit qu'une fois, pour la dernière personne connectée ; le rappel du soir n'est pas renvoyé.
    const old = await base.get('SELECT member, sent FROM alerts WHERE endpoint=?', d.endpoint);
    await base.run('DELETE FROM alerts WHERE endpoint=?', d.endpoint);
    if (Number((await store.get('SELECT COUNT(*) AS n FROM alerts WHERE family=:fam AND member=?', me.id)).n) >= MAX) throw new Refus(400, `Pas plus de ${MAX} appareils par personne.`);
    await store.run('INSERT INTO alerts(family,id,member,session,endpoint,p256dh,auth,sent) VALUES(:fam,?,?,?,?,?,?,?)', newId(), me.id, s, d.endpoint, d.p256dh, d.auth, old?.member === me.id ? old.sent : null);
    return {};
  }
  const remove = async (store, me, b) => { await store.run('DELETE FROM alerts WHERE family=:fam AND member=? AND endpoint=?', me.id, String(b.endpoint || '')); return {}; };
  async function trial(store, me, b) {
    const a = await store.get('SELECT * FROM alerts WHERE family=:fam AND member=? AND endpoint=?', me.id, String(b.endpoint || ''));
    if (!a) throw new Refus(404, 'Activez d’abord le rappel sur cet appareil.');
    const r = await push.send(a, { title: 'HOMI', body: 'Le rappel des poubelles fonctionne sur cet appareil.', url: '#/maison/poubelles', tag: 'essai' }, 300);
    if (r === 'parti') await drop(a.id);
    if (r !== 'ok') throw new Refus(502, 'La notification n’est pas partie. Désactivez puis réactivez le rappel.');
    return {};
  }
  // Appelé tous les quarts d'heure. Chaque envoi est d'abord réservé : deux passages en même temps n'en font qu'un.
  async function tick() {
    const now = clock.now(); if (now.getHours() < FROM || now.getHours() >= TO) return;
    const day = addDays(iso(now), 1), all = await base.all('SELECT a.*, m.role FROM alerts a JOIN members m ON m.id=a.member JOIN sessions s ON s.hash=a.session WHERE s.expires>? AND (a.sent IS NULL OR a.sent<>?)', Date.now(), day), by = Map.groupBy(all, (a) => a.family);
    const jobs = [];
    for (const [family, list] of by) {
      const store = scoped(base, family), seen = {};
      for (const a of list) {
        const bins = (seen[a.role] ??= binsOn(await listItems(store, { role: a.role }), day)).filter((i) => !i.members?.length || i.members.includes(a.member));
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
  return { key: push.key, add, remove, trial, tick };
}
