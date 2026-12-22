import { KINDS, allFields } from '../public/js/schema.js';
import { nextAfter, today } from '../public/js/dates.js';
import { newId } from './db.js';

export class Refus extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function clean(store, field, v) {
  const bad = () => { throw new Refus(400, `« ${field.label || field.key} » n’est pas valide.`); };
  if (v === null || v === undefined || v === '') return undefined;
  switch (field.type) {
    case 'bool': return !!v;
    case 'number': { const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > (field.max ?? 1e7)) bad(); return n; }
    case 'money': if (!Number.isInteger(v) || v < 0 || v > 1e10) bad(); return v; // centimes
    case 'date': if (typeof v !== 'string' || !DATE.test(v)) bad(); return v;
    case 'time': if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) bad(); return v;
    case 'select': if (!field.options.some((o) => o[0] === v)) bad(); return v;
    case 'member': if (!store.get('SELECT 1 FROM members WHERE id=?', String(v))) bad(); return String(v);
    case 'members': if (!Array.isArray(v)) bad(); return v.filter((m) => store.get('SELECT 1 FROM members WHERE id=?', String(m)));
    case 'file': if (!store.get('SELECT 1 FROM files WHERE id=?', String(v))) bad(); return String(v);
    default: { const s = String(v).trim(); if (s.length > (field.type === 'long' ? 10000 : 300)) bad(); return s || undefined; }
  }
}
export function validate(store, kind, input, before = {}) {
  const out = {};
  for (const field of allFields(kind)) {
    const v = field.key in input ? clean(store, field, input[field.key]) : before[field.key];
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
  return r === 'all' || (r && isParent(me)) || (r === 'own' && data.member === me.id);
};
const canWrite = (me, kind) => KINDS[kind]?.write === 'all' || (KINDS[kind]?.write === 'parents' && isParent(me));
const view = (r) => ({ ...JSON.parse(r.data), id: r.id, kind: r.kind, author: r.author, created: r.created });
const mustWrite = (me, kind) => { if (!canWrite(me, kind)) throw new Refus(403, 'Seuls les parents peuvent modifier cette rubrique.'); };

export const listItems = (store, me) => store.all('SELECT * FROM items ORDER BY created').map(view).filter((i) => canRead(me, i.kind, i));
export function createItem(store, me, kind, input) {
  if (!Object.hasOwn(KINDS, kind)) throw new Refus(404, 'Rubrique inconnue.');
  mustWrite(me, kind);
  const data = validate(store, kind, input), id = newId(), now = Date.now();
  store.run('INSERT INTO items VALUES(?,?,?,?,?,?)', id, kind, JSON.stringify(data), me.id, now, now);
  return { ...data, id, kind };
}
const find = (store, id) => { const r = store.get('SELECT * FROM items WHERE id=?', id); if (!r) throw new Refus(404, 'Cet élément a déjà été supprimé.'); return r; };
export function updateItem(store, me, id, input) {
  const r = find(store, id); mustWrite(me, r.kind);
  const data = validate(store, r.kind, input, JSON.parse(r.data));
  store.run('UPDATE items SET data=?, updated=? WHERE id=?', JSON.stringify(data), Date.now(), id);
  return { ...data, id, kind: r.kind };
}
export function deleteItem(store, me, id) {
  const r = find(store, id); mustWrite(me, r.kind);
  if (r.kind === 'note' && !isParent(me) && r.author !== me.id) throw new Refus(403, 'Ce mot a été écrit par quelqu’un d’autre.');
  store.run('DELETE FROM items WHERE id=?', id);
  if (r.kind === 'trip') store.run(`DELETE FROM items WHERE kind IN('pack','step') AND json_extract(data,'$.trip')=?`, id);
  if (r.kind === 'routine') store.run(`DELETE FROM items WHERE kind='check' AND json_extract(data,'$.routine')=?`, id);
}
// Une tâche répétée passe à la prochaine date ; les points vont à la personne qui l'a faite.
export function toggleTask(store, me, id) {
  const r = find(store, id); if (r.kind !== 'task') throw new Refus(400, 'Ce n’est pas une tâche.');
  const t = JSON.parse(r.data), now = today();
  store.tx(() => {
    if (t.done) {
      delete t.done; delete t.doneAt;
      const last = store.get(`SELECT id FROM items WHERE kind='taskdone' AND json_extract(data,'$.task')=? ORDER BY created DESC LIMIT 1`, id);
      if (last) store.run('DELETE FROM items WHERE id=?', last.id);
    } else {
      const who = t.member || me.id;
      store.run('INSERT INTO items VALUES(?,?,?,?,?,?)', newId(), 'taskdone', JSON.stringify({ task: id, member: who, points: t.points || 0, date: now, title: t.title }), me.id, Date.now(), Date.now());
      if (t.repeat && t.repeat !== 'none') { const base = t.due || now; t.due = nextAfter(base, t.repeat, base > now ? base : now); }
      else { t.done = true; t.doneAt = now; }
    }
    store.run('UPDATE items SET data=?, updated=? WHERE id=?', JSON.stringify(t), Date.now(), id);
  });
}
