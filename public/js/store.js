import { useState, useEffect } from '../vendor/preact.js';
import { API } from './config.js';
import { today, addDays, diffDays, nextAfter } from './dates.js';
export const S = { ready: false, me: null, members: [], family: null, items: [], school: { students: [], news: [], accounts: [] }, vac: [], dialog: null, toast: null, offline: false };
const subs = new Set();
export const bump = () => subs.forEach((f) => f({}));
export const useStore = () => { const [, f] = useState(); useEffect(() => { subs.add(f); f({}); return () => subs.delete(f); }, []); return S; };
// En ligne, les pages (GitHub) et le serveur (Supabase) ont deux adresses : la session est gardée ici plutôt que dans un cookie.
const KEY = 'homi-session', session = (t) => { try { if (t === undefined) return localStorage.getItem(KEY); if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch {} };
export const link = (path) => `${API || 'api'}/${path}`;
export async function send(method, path, body, raw) {
  let r; const t = API && session();
  try { r = await fetch(link(path), { method, headers: { 'X-Homi': '1', ...(t && { 'X-Homi-Session': t }), ...(raw || (body ? { 'Content-Type': 'application/json' } : {})) }, body: raw ? body : body && JSON.stringify(body) }); }
  catch { throw new Error('HOMI est injoignable. Vérifiez votre connexion.'); }
  if (r.ok) return r;
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !['login', 'recover'].includes(path)) { session(null); if (S.me) { S.me = null; loadState(); } }
  throw Object.assign(new Error(j.error || 'Une erreur est survenue.'), { status: r.status });
}
export async function api(...a) {
  const j = await (await send(...a)).json().catch(() => ({}));
  if (API && j.token) session(j.token);
  if (a[0] !== 'GET' && S.me) check();
  return j;
}
// L'onglet s'ouvre tout de suite, sinon le navigateur le bloquerait pendant l'attente de l'adresse.
export const openFile = async (id) => {
  const w = window.open('', '_blank');
  try { const { url } = await api('POST', `files/${id}`); if (w) { w.opener = null; w.location = new URL(link(url), location.href).href; } else location.href = link(url); }
  catch (e) { w?.close(); toast(e.message); }
};
let timer;
// `undo` : une action proposée dans le message, par exemple « Annuler ».
export const toast = (t, undo) => { S.toast = t; S.undo = undo || null; bump(); clearTimeout(timer); timer = setTimeout(() => { S.toast = S.undo = null; bump(); }, undo ? 7000 : 3800); };
// Lance une action et signale l'échec ; le serveur prévient ensuite tous les écrans.
export const act = async (fn, ok) => { try { const r = await fn(); if (ok) toast(ok); return r ?? true; } catch (e) { toast(e.message); return false; } };
// `fn` reçoit la nouvelle valeur : l’objet, lui, est déjà modifié quand elle s’exécute.
// Montre le changement tout de suite, sans attendre le serveur ; s'il refuse, on revient en arrière.
export const quick = async (x, change, fn, ok) => { const old = Object.fromEntries(Object.keys(change).map((k) => [k, x[k]])); Object.assign(x, change); bump(); const r = await act(() => fn(change), ok); if (!r) { Object.assign(x, old); bump(); } return r; };
export const openDialog = (title, view) => { S.dialog = { title, view }; bump(); };
export const closeDialog = () => { S.dialog = null; bump(); };
export const loadItems = async () => { S.items = await api('GET', 'items'); bump(); keep(); };
export const loadSchool = async () => { S.school = await api('GET', 'school'); bump(); keep(); };
// Dernière copie connue, gardée sur l'appareil tant qu'on y est connecté : HOMI s'ouvre aussitôt, même sans réseau.
const COPY = 'homi-copie', PART = ['me', 'members', 'family', 'items', 'school', 'vac', 'many', 'demo', 'poll'];
const keep = () => { try { if (S.me) localStorage.setItem(COPY, JSON.stringify(Object.fromEntries(PART.map((k) => [k, S[k]])))); else localStorage.removeItem(COPY); } catch { try { localStorage.removeItem(COPY); } catch {} } };
export async function start() {
  try { const c = JSON.parse((!API || session()) && localStorage.getItem(COPY) || 'null'); if (c?.me) { Object.assign(S, c, { ready: true, stale: true }); bump(); } } catch {}
  await loadState();
}
let asked = 0, beat, checking = null;
const syncSoon = () => { if (S.me && Date.now() - asked > 6e5) { asked = Date.now(); api('POST', 'school/sync', {}).catch(() => {}); } };
export async function loadState() {
  try {
    const s = await api('GET', 'state');
    if (s.me) { const [items, school, vac] = await Promise.all([api('GET', 'items'), api('GET', 'school'), api('GET', 'vacances')]); Object.assign(S, { items, school, vac }); }
    Object.assign(S, s, { me: s.me || null, ready: true, failed: null, stale: false, offline: false }); keep();
    if (s.me) try { localStorage.setItem('homi-deja', '1'); } catch {}
    if (!s.me) asked = 0;
    plan();
    bump(); syncSoon();
  } catch (e) { S.failed = e.message; if (S.ready && S.me) { S.offline = true; plan(); } bump(); }
}
// Le serveur compte les changements : on ne relit que les rubriques dont le compteur a bougé.
function check() { return (checking ??= look().finally(() => { checking = null; plan(); })); }
async function look() {
  const load = { items: loadItems, school: loadSchool, state: loadState };
  try {
    const rev = await api('GET', 'rev'), old = S.rev || {};
    if (S.offline) { S.offline = false; bump(); }
    for (const k in load) if (rev[k] !== old[k]) { await load[k](); S.rev = { ...S.rev, [k]: rev[k] }; }
  } catch { if (S.me) { S.offline = true; bump(); } }
}
function plan() {
  clearTimeout(beat);
  // Pendant une mise à jour de l'école, on regarde plus souvent.
  if (S.me && !document.hidden) beat = setTimeout(check, S.school.accounts.some((a) => a.busy) ? 3000 : (S.poll || 4) * 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) loadState(); else plan(); });

export const of = (kind) => S.items.filter((i) => i.kind === kind);
export const member = (id) => S.members.find((m) => m.id === id);
export const isParent = () => S.me?.role === 'parent';
export const kids = () => S.members.filter((m) => m.role === 'enfant');
export const mc = (id) => { const m = member(id); return m ? `m${m.color}` : 'mx'; };
const D = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (s) => f.format(new Date(`${s}T12:00`)); };
export const fmt = { long: D({ weekday: 'long', day: 'numeric', month: 'long' }), short: D({ weekday: 'short', day: 'numeric', month: 'short' }), full: D({ day: 'numeric', month: 'long', year: 'numeric' }), month: D({ month: 'long', year: 'numeric' }), mon: D({ month: 'short' }), dow: D({ weekday: 'short' }), wd: D({ weekday: 'long' }) };
export const cap = (s) => s && s[0].toUpperCase() + s.slice(1);
export const rel = (d) => { const n = diffDays(today(), d); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n < 0 ? `en retard de ${-n} jours` : n < 7 ? fmt.wd(d) : n < 60 ? `dans ${n} jours` : fmt.full(d); };
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const money = (c) => eur.format((c || 0) / 100).replace(/\u202f/g, '\u00a0').replace(/,00(?=\D)/, '');
export const dec = (n) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }));

// Toutes les dates limites de la maison, réunies en une seule liste.
export function deadlines(days = 60) {
  const out = [], lim = addDays(today(), days), old = addDays(today(), -60);
  const add = (i, date, label) => { if (date && date <= lim && date >= old) out.push({ item: i, date, label }); };
  for (const i of S.items) {
    if (i.kind === 'paper') add(i, i.expires, `${i.title} expire`);
    if (i.kind === 'health') add(i, i.next, `${i.title}${member(i.member) ? ` (${member(i.member).name})` : ''}`);
    if (i.kind === 'vehicle') { add(i, i.inspection, `Contrôle technique ${i.title}`); add(i, i.insurance, `Assurance ${i.title}`); add(i, i.service, `Révision ${i.title}`); }
    if (i.kind === 'pet') { add(i, i.vaccine, `Vaccin de ${i.title}`); add(i, i.deworm, `Vermifuge de ${i.title}`); add(i, i.parasite, `Antiparasitaire de ${i.title}`); }
    if (i.kind === 'stock') add(i, i.expires, `${i.title} à consommer`);
    if (i.kind === 'bill') { add(i, i.end, `Fin d’engagement ${i.title}`); if (i.repeat !== 'monthly') add(i, nextAfter(i.date, i.repeat, addDays(today(), -1)), `${i.title}, ${money(i.amount)}`); }
    if (i.kind === 'trip') add(i, i.date >= today() ? i.date : null, `Départ pour ${i.title}`);
  }
  // Carnets : seule la dernière ligne de chaque type rappelle ; les autres rappels sont déjà sur la fiche.
  const last = {};
  for (const l of S.items) { const ref = l[LOG[l.kind]]; if (ref && !ONFILE.includes(l.type)) { const k = `${ref} ${l.type}`; if (!last[k] || l.date >= last[k].date) last[k] = l; } }
  for (const l of Object.values(last)) add(l, l.next, `${l.title || l.type}, ${logOwner(l)}`);
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
const LOG = { carlog: 'vehicle', petlog: 'pet' }, ONFILE = ['Contrôle technique', 'Révision', 'Vidange', 'Assurance', 'Vaccin', 'Vermifuge', 'Antiparasitaire'];
const logOwner = (l) => S.items.find((i) => i.id === l[LOG[l.kind]])?.title || '';
// Dépenses du budget : celles qu'on note, et les frais des carnets cochés « dans le budget ».
export const spendings = () => S.items.filter((i) => i.kind === 'expense' || (LOG[i.kind] && i.budget && i.amount)).map((i) => (i.kind === 'expense' ? i : { ...i, title: `${i.title || i.type}, ${logOwner(i)}`, category: i.kind === 'carlog' ? 'Transport' : 'Animaux' }));
// Prochain anniversaire : sa date, dans combien de jours, et l'âge fêté.
export const nextBirthday = (m) => { const date = nextAfter(m.birth, 'yearly', addDays(today(), -1)); return { date, days: diffDays(today(), date), age: +date.slice(0, 4) - +m.birth.slice(0, 4) }; };
export const ageOf = (birth) => { if (birth > today()) return ''; const n = nextBirthday({ birth }), a = n.days ? n.age - 1 : n.age; if (a >= 2) return `${a} ans`; const m = Math.max(0, (+today().slice(0, 4) - +birth.slice(0, 4)) * 12 + +today().slice(5, 7) - +birth.slice(5, 7) - (today().slice(8) < birth.slice(8) ? 1 : 0)); return `${m} mois`; };
export const birthdays = () => S.members.filter((m) => m.birth).map((m) => ({ id: `n${m.id}`, title: `Anniversaire de ${m.name}`, date: m.birth, repeat: 'yearly', type: 'Anniversaire', members: [m.id], birthday: true }));
export const lessonsOn = (day) => S.school.students.filter((s) => s.data?.lessons).flatMap((s) => s.data.lessons.filter((l) => l.start.startsWith(day)).map((l) => ({ ...l, student: s })));
// Une journée de cours résumée : premier et dernier cours maintenus.
export const schoolDay = (s, day) => { const l = (s.data?.lessons || []).filter((x) => x.start.startsWith(day) && !x.cancelled); return l.length ? { start: l.map((x) => x.start).sort()[0].slice(11), end: l.map((x) => x.end).sort().pop().slice(11), n: l.length } : null; };
