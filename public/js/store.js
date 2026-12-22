import { useState, useEffect } from '/vendor/preact.js';
import { today, addDays, diffDays, nextAfter } from './dates.js';
export const S = { ready: false, me: null, members: [], family: null, items: [], school: { students: [], news: [], accounts: [] }, vac: [], dialog: null, toast: null, offline: false };
const subs = new Set();
export const bump = () => subs.forEach((f) => f({}));
export const useStore = () => { const [, f] = useState(); useEffect(() => { subs.add(f); f({}); return () => subs.delete(f); }, []); return S; };
export async function api(method, path, body, raw) {
  let r;
  try { r = await fetch(`/api/${path}`, { method, headers: { 'X-Homi': '1', ...(raw || (body ? { 'Content-Type': 'application/json' } : {})) }, body: raw ? body : body && JSON.stringify(body) }); }
  catch { throw new Error('HOMI est injoignable. Vérifiez votre connexion.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && S.me) { S.me = null; loadState(); } throw new Error(j.error || 'Une erreur est survenue.'); }
  return j;
}
let timer;
export const toast = (t) => { S.toast = t; bump(); clearTimeout(timer); timer = setTimeout(() => { S.toast = null; bump(); }, 3800); };
// Lance une action et signale l'échec ; le serveur prévient ensuite tous les écrans.
export const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message); return false; } };
export const openDialog = (title, view) => { S.dialog = { title, view }; bump(); };
export const closeDialog = () => { S.dialog = null; bump(); };
export const loadItems = async () => { S.items = await api('GET', 'items'); bump(); };
export const loadSchool = async () => { S.school = await api('GET', 'school'); bump(); };
let es, asked = 0;
const syncSoon = () => { if (S.me && Date.now() - asked > 6e5) { asked = Date.now(); api('POST', 'school/sync', {}).catch(() => {}); } };
export async function loadState() {
  try {
    const s = await api('GET', 'state');
    if (s.me) { const [items, school, vac] = await Promise.all([api('GET', 'items'), api('GET', 'school'), api('GET', 'vacances')]); Object.assign(S, { items, school, vac }); }
    Object.assign(S, s, { me: s.me || null, ready: true, failed: null });
    if (s.me && !es) listen();
    if (!s.me && es) { es.close(); es = null; asked = 0; }
    bump(); syncSoon();
  } catch (e) { S.failed = e.message; bump(); }
}
function listen() {
  const load = { items: loadItems, school: loadSchool, state: loadState };
  es = new EventSource('/api/events');
  es.onmessage = (e) => load[e.data]?.().catch(() => {});
  es.onopen = () => { if (S.offline) { S.offline = false; loadState(); } };
  es.onerror = () => { S.offline = true; bump(); };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) loadState(); });

export const of = (kind) => S.items.filter((i) => i.kind === kind);
export const member = (id) => S.members.find((m) => m.id === id);
export const isParent = () => S.me?.role === 'parent';
export const kids = () => S.members.filter((m) => m.role === 'enfant');
export const mc = (id) => { const m = member(id); return m ? `m${m.color}` : 'mx'; };
const D = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (s) => f.format(new Date(`${s}T12:00`)); };
export const fmt = { long: D({ weekday: 'long', day: 'numeric', month: 'long' }), short: D({ weekday: 'short', day: 'numeric', month: 'short' }), full: D({ day: 'numeric', month: 'long', year: 'numeric' }), month: D({ month: 'long', year: 'numeric' }), dow: D({ weekday: 'short' }), wd: D({ weekday: 'long' }) };
export const cap = (s) => s && s[0].toUpperCase() + s.slice(1);
export const rel = (d) => { const n = diffDays(today(), d); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n < 0 ? `en retard de ${-n} jours` : n < 7 ? fmt.wd(d) : n < 60 ? `dans ${n} jours` : fmt.full(d); };
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const money = (c) => eur.format((c || 0) / 100);
export const dec = (n) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }));

// Toutes les dates limites de la maison, réunies en une seule liste.
export function deadlines(days = 60) {
  const out = [], lim = addDays(today(), days), old = addDays(today(), -60);
  const add = (i, date, label) => { if (date && date <= lim && date >= old) out.push({ item: i, date, label }); };
  for (const i of S.items) {
    if (i.kind === 'paper') add(i, i.expires, `${i.title} expire`);
    if (i.kind === 'health') add(i, i.next, `${i.title}${member(i.member) ? ` (${member(i.member).name})` : ''}`);
    if (i.kind === 'vehicle') { add(i, i.inspection, `Contrôle technique ${i.title}`); add(i, i.insurance, `Assurance ${i.title}`); add(i, i.service, `Révision ${i.title}`); }
    if (i.kind === 'pet') { add(i, i.vaccine, `Vaccin de ${i.title}`); add(i, i.parasite, `Antiparasitaire de ${i.title}`); }
    if (i.kind === 'stock') add(i, i.expires, `${i.title} à consommer`);
    if (i.kind === 'bill') { add(i, i.end, `Fin d’engagement ${i.title}`); if (i.repeat !== 'monthly') add(i, nextAfter(i.date, i.repeat, addDays(today(), -1)), `${i.title}, ${money(i.amount)}`); }
    if (i.kind === 'trip') add(i, i.date >= today() ? i.date : null, `Départ pour ${i.title}`);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
export const birthdays = () => S.members.filter((m) => m.birth).map((m) => ({ id: `n${m.id}`, title: `Anniversaire de ${m.name}`, date: m.birth, repeat: 'yearly', type: 'Anniversaire', members: [m.id], birthday: true }));
export const lessonsOn = (day) => S.school.students.filter((s) => s.data?.lessons).flatMap((s) => s.data.lessons.filter((l) => l.start.startsWith(day)).map((l) => ({ ...l, student: s })));
// Une journée de cours résumée : premier et dernier cours maintenus.
export const schoolDay = (s, day) => { const l = (s.data?.lessons || []).filter((x) => x.start.startsWith(day) && !x.cancelled); return l.length ? { start: l.map((x) => x.start).sort()[0].slice(11), end: l.map((x) => x.end).sort().at(-1).slice(11), n: l.length } : null; };
