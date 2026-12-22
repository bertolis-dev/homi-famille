// Comprend une phrase : « Dentiste Jules mardi 14h30 », « 12,50 € boulangerie », « acheter lait et œufs ».
import { addDays, monday, iso, toDate } from './dates.js';
import { aisleOf, parseItem } from './courses.js';
const plain = (s) => [...s].map((c) => { const p = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); return p.length === 1 ? p : c === '’' ? "'" : c.length === 1 ? c.toLowerCase().slice(0, 1) : ' '.repeat(c.length); }).join('').replace(/’/g, "'");
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const p2 = (n) => String(n).padStart(2, '0');
const NOUN = /^(diner|dejeuner|gouter|souper|atelier|loisir|hier|janvier|fevrier|premier|dernier|cahier|papier|panier|soir|avoir|anniversaire|dentaire|horaire|kine|scolaire|veterinaire|notaire|theatre|concert|centre|rencontre|foire|chantier|quartier|escalier|osier|luminaire|hiver|mer|cancer|poker|boxer|soccer|bowling|spectacle)$/;
export function parsePhrase(text, members, now) {
  let left = text.trim(), low = plain(left); const d = {};
  const cut = (m) => { left = left.slice(0, m.index) + ' ' + left.slice(m.index + m[0].length); low = low.slice(0, m.index) + ' ' + low.slice(m.index + m[0].length); return m; };
  const take = (re) => { const m = re.exec(low); return m && cut(m); };
  let m, kind = null;
  if ((m = take(/^(?:il faut )?(?:acheter|achat|courses?|prendre au magasin) ?:? /))) kind = 'shopping';
  else if ((m = take(/^(?:tache|a faire|penser a|ne pas oublier (?:de |d'))\s*:?\s*/))) kind = 'task';
  else if ((m = take(/^(?:mot|note|message) ?: ?/))) kind = 'note';
  if (!kind && (m = take(/(?:^|\s)(\d{1,6}(?:[.,]\d{1,2})?) ?(?:€|euros?)(?=\s|$)/))) { d.amount = Math.round(+m[1].replace(',', '.') * 100); kind = 'expense'; }
  // Répétition et date
  const next = (n, strict) => { let x = (n - toDate(now).getDay() + 7) % 7; if (!x && strict) x = 7; return addDays(now, x); };
  if ((m = take(/(?:^|\s)(?:tous les|chaque|toutes les) (dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)s?(?=\s|$)/))) { d.repeat = 'weekly'; d.date = next(DAYS.indexOf(m[1])); }
  else if ((m = take(/(?:^|\s)(?:tous les jours|chaque jour)(?=\s|$)/))) { d.repeat = 'daily'; d.date = now; }
  else if ((m = take(/(?:^|\s)(?:toutes les semaines|chaque semaine)(?=\s|$)/))) d.repeat = 'weekly';
  else if ((m = take(/(?:^|\s)(?:tous les mois|chaque mois)(?=\s|$)/))) d.repeat = 'monthly';
  if (!d.date) {
    if ((m = take(/(?:^|\s)apres[- ]demain(?=\s|$)/))) d.date = addDays(now, 2);
    else if ((m = take(/(?:^|\s)demain(?: (?:matin|midi|soir|apres-midi))?(?=\s|$)/))) d.date = addDays(now, 1);
    else if ((m = take(/(?:^|\s)hier(?=\s|$)/))) d.date = addDays(now, -1);
    else if ((m = take(/(?:^|\s)(?:aujourd'hui|ce (?:matin|midi|soir)|cet apres-midi)(?=\s|$)/))) d.date = now;
    else if ((m = take(/(?:^|\s)dans (\d{1,3}) (jours?|semaines?)(?=\s|$)/))) d.date = addDays(now, +m[1] * (m[2][0] === 's' ? 7 : 1));
    else if ((m = take(new RegExp(`(?:^|\\s)(?:(?:le |du )?(?:${DAYS.join('|')}) )?(?:le |du )?(\\d{1,2})(?:er)? (${MONTHS.join('|')})(?: (\\d{4}))?(?=\\s|$)`))) || (m = take(/(?:^|\s)(?:le )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?=\s|$)/))) {
      const mo = MONTHS.indexOf(m[2]) + 1 || +m[2], make = (y) => `${y}-${p2(mo)}-${p2(+m[1])}`, y = +now.slice(0, 4), ok = (x) => iso(toDate(x)) === x;
      if (m[3]) { if (ok(make(m[3]))) d.date = make(m[3]); } else { const x = ok(make(y)) && make(y) >= now ? make(y) : make(y + 1); if (ok(x)) d.date = x; }
    } else if ((m = take(new RegExp(`(?:^|\\s)(?:le |ce )?(${DAYS.join('|')})( prochain)?(?=\\s|$)`)))) d.date = next(DAYS.indexOf(m[1]), true);
    else if ((m = take(/(?:^|\s)(?:la )?semaine prochaine(?=\s|$)/))) d.date = addDays(monday(now), 7);
  }
  // Heure
  const H = '([01]?\\d|2[0-3])(?: ?h ?([0-5]\\d)?|:([0-5]\\d))', t = (h, a, b) => `${p2(+h)}:${a || b || '00'}`;
  if ((m = take(new RegExp(`(?:^|\\s)(?:de |entre )?${H} ?(?:a|-|et|–) ?${H}(?=\\s|$)`)))) { d.time = t(m[1], m[2], m[3]); d.endTime = t(m[4], m[5], m[6]); if (d.endTime < d.time) delete d.endTime; }
  else if ((m = take(new RegExp(`(?:^|\\s)(?:a |vers |des )?${H}(?=\\s|$)`)))) d.time = t(m[1], m[2], m[3]);
  else if ((m = take(/(?:^|\s)a midi(?=\s|$)/))) d.time = '12:00';
  // Personnes : leur nom reste dans le titre s'il en fait partie (« Anniversaire de Lucie »).
  const who = [];
  for (const p of members) {
    const n = plain(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), hit = new RegExp(`(^|\\s)(?:(?:et|pour|avec) )?${n}(?=\\s|,|$)`).exec(low);
    if (!hit) continue; who.push(p.id);
    if (!/(?:^|\s)(?:de|d'|chez|a)$/.test(low.slice(0, hit.index).trimEnd())) cut(hit);
  }
  left = left.replace(/\s+([,;])/g, '$1').replace(/\s+/g, ' ').trim();
  for (let old; old !== left;) { old = left; left = left.replace(/^(?:et|,|:|-|chez le|le|à)\s+/i, '').replace(/[\s,;:]+(?:à|le|pour|avec|de|du|et|chez|dès|vers)?$/i, '').trim(); }
  const title = left && left[0].toUpperCase() + left.slice(1), first = plain(left).split(/[ ']/)[0];
  if (!kind) kind = d.time ? 'event' : /^[a-z]{3,}(er|ir|re|oir)$/.test(first) && !NOUN.test(first) ? 'task' : d.date ? 'event' : aisleOf(left) !== 'Autre' ? 'shopping' : 'event';
  return { kind, title, who, ...d };
}
// Transforme la phrase comprise en fiches prêtes à enregistrer.
export function toItems(p, kind, me, now) {
  if (!p.title) return [];
  if (kind === 'shopping') return p.title.split(/[,;]| et /).filter((x) => x.trim()).map((x) => parseItem(x));
  if (kind === 'event') return [{ title: p.title, date: p.date || now, time: p.time, endTime: p.endTime, repeat: p.repeat || 'none', members: p.who, type: 'Rendez-vous' }];
  if (kind === 'task') return [{ title: p.title, due: p.date, member: p.who[0], repeat: p.repeat || 'none', room: 'Maison' }];
  if (kind === 'expense') return p.amount ? [{ title: p.title, amount: p.amount, date: p.date && p.date <= now ? p.date : now, by: p.who[0] || me, category: 'Autre' }] : [];
  return [{ title: p.title }];
}
