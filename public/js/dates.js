// Dates civiles « AAAA-MM-JJ », sans fuseau : partagé entre le serveur et le navigateur.
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const isoTime = (d) => `${iso(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
// `clock.now` est remplacé en ligne, où l'horloge du serveur n'est pas à l'heure de Paris.
export const clock = { now: () => new Date() };
export const today = () => iso(clock.now());
export const toDate = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const addMonths = (s, n) => {
  const d = toDate(s), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return iso(d);
};
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const monday = (s) => addDays(s, -((toDate(s).getDay() + 6) % 7));

const STEP = { daily: ['d', 1], weekly: ['d', 7], biweekly: ['d', 14], monthly: ['m', 1], quarterly: ['m', 3], yearly: ['m', 12] };
// n-ième occurrence calculée depuis l'origine : le 31 reste le 31 quand le mois le permet.
export const occurrence = (start, repeat, n) => {
  const s = STEP[repeat];
  if (!s) return start;
  return s[0] === 'd' ? addDays(start, s[1] * n) : addMonths(start, s[1] * n);
};
const firstIndex = (start, repeat, from) => {
  const [u, k] = STEP[repeat];
  const gap = u === 'd' ? diffDays(start, from) / k
    : ((+from.slice(0, 4) - +start.slice(0, 4)) * 12 + (+from.slice(5, 7) - +start.slice(5, 7))) / k;
  return Math.max(0, Math.floor(gap) - 1);
};
export function occurrencesBetween(start, repeat, from, to, until) {
  if (!STEP[repeat]) return start >= from && start <= to ? [start] : [];
  const out = [];
  for (let n = firstIndex(start, repeat, from); ; n++) {
    const d = occurrence(start, repeat, n);
    if (d > to || (until && d > until)) return out;
    if (d >= from) out.push(d);
  }
}
export function nextAfter(start, repeat, after) {
  if (!STEP[repeat]) return start;
  for (let n = firstIndex(start, repeat, after); ; n++) {
    const d = occurrence(start, repeat, n);
    if (d > after) return d;
  }
}
// Une occurrence peut durer plusieurs jours (vacances, stage…).
export function expandEvents(events, from, to) {
  const out = [];
  for (const e of events) {
    const span = e.end && e.end > e.date ? diffDays(e.date, e.end) : 0;
    for (const d of occurrencesBetween(e.date, e.repeat, addDays(from, -span), to, e.until))
      for (let i = 0; i <= span; i++) {
        const day = addDays(d, i);
        if (day >= from && day <= to) out.push({ ...e, day, first: i === 0, last: i === span, origin: d });
      }
  }
  return out;
}
export function holidays(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4,
    g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = `${year}-${p2(mo)}-${p2(da)}`;
  return {
    [`${year}-01-01`]: 'Jour de l’An', [addDays(easter, 1)]: 'Lundi de Pâques', [`${year}-05-01`]: 'Fête du Travail',
    [`${year}-05-08`]: 'Victoire 1945', [addDays(easter, 39)]: 'Ascension', [addDays(easter, 50)]: 'Lundi de Pentecôte',
    [`${year}-07-14`]: 'Fête nationale', [`${year}-08-15`]: 'Assomption', [`${year}-11-01`]: 'Toussaint',
    [`${year}-11-11`]: 'Armistice 1918', [`${year}-12-25`]: 'Noël',
  };
}
