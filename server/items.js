import { KINDS, allFields } from '../public/js/schema.js';
import { addDays, nextAfter, today } from '../public/js/dates.js';
import { newId } from './crypto.js';

export class Refus extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

async function clean(store, field, v) {
  const bad = () => { throw new Refus(400, `« ${field.label || field.key} » n’est pas valide.`); };
  if (v === null || v === undefined || v === '') return undefined;
  switch (field.type) {
    case 'bool': return !!v;
    case 'number': { const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > (field.max ?? 1e7)) bad(); return n; }
    case 'money': if (!Number.isInteger(v) || v < 0 || v > 1e10) bad(); return v; // centimes
    case 'date': if (typeof v !== 'string' || !DATE.test(v)) bad(); return v;
    case 'time': if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) bad(); return v;
    case 'select': if (!field.options.some((o) => o[0] === v)) bad(); return v;
    case 'member': if (!(await store.get('SELECT 1 FROM members WHERE family=:fam AND id=?', String(v)))) bad(); return String(v);
    case 'members': if (!Array.isArray(v)) bad(); { const known = new Set((await store.all('SELECT id FROM members WHERE family=:fam')).map((m) => m.id)); return v.filter((m) => known.has(m)); }
    case 'file': if (!(await store.get('SELECT 1 FROM files WHERE family=:fam AND id=?', String(v)))) bad(); return String(v);
    default: { const s = String(v).trim(); if (s.length > (field.type === 'long' ? 10000 : 300)) bad(); return s || undefined; }
  }
}
export async function validate(store, kind, input, before = {}) {
  const out = {};
  for (const field of allFields(kind)) {
    const v = field.key in input ? await clean(store, field, input[field.key]) : before[field.key];
    if (field.required && (v === undefined || v === '')) throw new Refus(400, `« ${field.label || field.key} » est obligatoire.`);
    if (v !== undefined) out[field.key] = v;
  }
  if (out.end && out.date && out.end < out.date && kind !== 'bill') throw new Refus(400, 'La date de fin précède la date de début.');
  if (out.endTime && out.time && out.endTime < out.time && !out.end) throw new Refus(400, 'L’heure de fin précède l’heure de début.');
  return out;
}
const isParent = (me) => me.role === 'parent';
export const canRead = (me, kind, data) => {
  const r = KINDS[kind]?.read;
  if (data.private && !isParent(me)) return false;
  return r === 'all' || (r && isParent(me)) || (r === 'own' && data.member === me.id);
};
const canWrite = (me, kind) => KINDS[kind]?.write === 'all' || (KINDS[kind]?.write === 'parents' && isParent(me));
const view = (r) => ({ ...JSON.parse(r.data), id: r.id, kind: r.kind, author: r.author, created: r.created });
const mustWrite = (me, kind) => { if (!canWrite(me, kind)) throw new Refus(403, 'Seuls les parents peuvent modifier cette rubrique.'); };

export const listItems = async (store, me) => (await store.all('SELECT * FROM items WHERE family=:fam ORDER BY created')).map(view).filter((i) => canRead(me, i.kind, i));
// Une ligne prend la confidentialité de sa liste ; un enfant ne peut ni viser ni créer une liste réservée aux parents.
async function follow(store, me, kind, data) {
  if (kind === 'entry') { const l = await store.get(`SELECT data FROM items WHERE family=:fam AND kind='list' AND id=?`, data.list), d = l && JSON.parse(l.data); if (!d || (d.private && !isParent(me))) throw new Refus(404, 'Cette liste n’existe plus.'); if (d.private) data.private = true; else delete data.private; }
  if (kind === 'list' && !isParent(me)) delete data.private;
  if (LOGS[kind] && !(await store.get('SELECT 1 FROM items WHERE family=:fam AND kind=? AND id=?', LOGS[kind].of, data[LOGS[kind].of]))) throw new Refus(404, 'Cette fiche n’existe plus.');
  return data;
}
// Noter une ligne au carnet tient la fiche à jour : compteur et prochaine échéance.
const LOGS = {
  carlog: { of: 'vehicle', due: { 'Contrôle technique': 'inspection', Révision: 'service', Vidange: 'service', Assurance: 'insurance' } },
  petlog: { of: 'pet', due: { Vaccin: 'vaccine', Vermifuge: 'deworm', Antiparasitaire: 'parasite' } },
};
async function settle(store, kind, log, id) {
  const L = LOGS[kind]; if (!L) return;
  await store.tx(async (tx) => {
    const ref = log[L.of]; await tx.run('UPDATE items SET updated=? WHERE family=:fam AND id=?', Date.now(), ref);
    const r = await tx.get('SELECT data FROM items WHERE family=:fam AND id=?', ref); if (!r) return;
    const d = JSON.parse(r.data), key = L.due[log.type];
    if (log.km > (d.km || 0)) d.km = log.km;
    const others = key ? (await tx.all(`SELECT id, data FROM items WHERE family=:fam AND kind=? AND ${store.field(L.of)}=?`, kind, ref)).filter((o) => o.id !== id).map((o) => JSON.parse(o.data)) : [];
    // Une vieille facture ajoutée après coup ne doit pas effacer un rappel plus récent.
    if (key && !others.some((o) => L.due[o.type] === key && o.date > log.date)) {
      const fresh = log.date >= addDays(today(), -60);
      if (log.next && (fresh || !d[key] || log.next > d[key])) d[key] = log.next; else if (!log.next && fresh && d[key] <= addDays(log.date, 60)) delete d[key];
      if (key === 'service') { if (log.nextKm && (fresh || !d.serviceKm || log.nextKm > d.serviceKm)) d.serviceKm = log.nextKm; else if (!log.nextKm && fresh && log.km && d.serviceKm <= log.km + 3000) delete d.serviceKm; }
    }
    await tx.run('UPDATE items SET data=? WHERE family=:fam AND id=?', JSON.stringify(d), ref);
  });
}
export async function createItem(store, me, kind, input) {
  if (!Object.hasOwn(KINDS, kind)) throw new Refus(404, 'Rubrique inconnue.');
  mustWrite(me, kind);
  const data = await follow(store, me, kind, await validate(store, kind, input)), id = newId(), now = Date.now();
  await store.run('INSERT INTO items(family,id,kind,data,author,created,updated) VALUES(:fam,?,?,?,?,?,?)', id, kind, JSON.stringify(data), me.id, now, now);
  await settle(store, kind, data, id);
  return { ...data, id, kind };
}
const find = async (store, id) => { const r = await store.get('SELECT * FROM items WHERE family=:fam AND id=?', id); if (!r) throw new Refus(404, 'Cet élément a déjà été supprimé.'); return r; };
// On ne modifie que ce qu'on a le droit de voir.
const reach = async (store, me, id) => { const r = await find(store, id); mustWrite(me, r.kind); if (!canRead(me, r.kind, JSON.parse(r.data))) throw new Refus(404, 'Cet élément a déjà été supprimé.'); return r; };
export async function updateItem(store, me, id, input) {
  const r = await reach(store, me, id);
  const data = await follow(store, me, r.kind, await validate(store, r.kind, input, JSON.parse(r.data)));
  await store.run('UPDATE items SET data=?, updated=? WHERE family=:fam AND id=?', JSON.stringify(data), Date.now(), id);
  if (r.kind === 'list') for (const e of await store.all(`SELECT id, data FROM items WHERE family=:fam AND kind='entry' AND ${store.field('list')}=?`, id)) { const d = JSON.parse(e.data); if (!!d.private !== !!data.private) { d.private = !!data.private; await store.run('UPDATE items SET data=?, updated=? WHERE family=:fam AND id=?', JSON.stringify(d), Date.now(), e.id); } }
  await settle(store, r.kind, data, id);
  return { ...data, id, kind: r.kind };
}
export async function deleteItem(store, me, id) {
  const r = await reach(store, me, id);
  if (r.kind === 'note' && !isParent(me) && r.author !== me.id) throw new Refus(403, 'Ce mot a été écrit par quelqu’un d’autre.');
  await store.run('DELETE FROM items WHERE family=:fam AND id=?', id);
  if (r.kind === 'trip') await store.run(`DELETE FROM items WHERE family=:fam AND kind IN('pack','step') AND ${store.field('trip')}=?`, id);
  for (const [k, l] of Object.entries(LOGS)) if (r.kind === l.of) await store.run(`DELETE FROM items WHERE family=:fam AND kind=? AND ${store.field(l.of)}=?`, k, id);
  if (r.kind === 'list') await store.run(`DELETE FROM items WHERE family=:fam AND kind='entry' AND ${store.field('list')}=?`, id);
  if (r.kind === 'routine') await store.run(`DELETE FROM items WHERE family=:fam AND kind='check' AND ${store.field('routine')}=?`, id);
}
// Une tâche répétée passe à la prochaine date ; les points vont à la personne qui l'a faite.
export async function toggleTask(store, me, id) {
  const now = today();
  await store.tx(async (tx) => {
    // Cette écriture réserve la ligne : deux appuis simultanés ne comptent pas double.
    await tx.run('UPDATE items SET updated=? WHERE family=:fam AND id=?', Date.now(), id);
    const r = await find(tx, id); if (r.kind !== 'task') throw new Refus(400, 'Ce n’est pas une tâche.');
    const t = JSON.parse(r.data);
    if (t.done) {
      delete t.done; delete t.doneAt;
      const last = await tx.get(`SELECT id FROM items WHERE family=:fam AND kind='taskdone' AND ${store.field('task')}=? ORDER BY created DESC LIMIT 1`, id);
      if (last) await tx.run('DELETE FROM items WHERE family=:fam AND id=?', last.id);
    } else {
      const who = t.member || me.id;
      await tx.run('INSERT INTO items(family,id,kind,data,author,created,updated) VALUES(:fam,?,?,?,?,?,?)', newId(), 'taskdone', JSON.stringify({ task: id, member: who, points: t.points || 0, date: now, title: t.title }), me.id, Date.now(), Date.now());
      if (t.repeat && t.repeat !== 'none') { const base = t.due || now; t.due = nextAfter(base, t.repeat, base > now ? base : now); }
      else { t.done = true; t.doneAt = now; }
    }
    await tx.run('UPDATE items SET data=?, updated=? WHERE family=:fam AND id=?', JSON.stringify(t), Date.now(), id);
  });
}
