// L'agenda de la famille au format iCalendar, pour s'y abonner depuis un téléphone.
import { addDays } from '../public/js/dates.js';
const RULE = { daily: 'DAILY', weekly: 'WEEKLY', biweekly: 'WEEKLY;INTERVAL=2', monthly: 'MONTHLY', quarterly: 'MONTHLY;INTERVAL=3', yearly: 'YEARLY' };
const ZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Paris', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
const esc = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// Une ligne ne dépasse pas 75 octets ; la suite commence par une espace.
const fold = (l) => { let out = '', n = 0; for (const c of l) { const b = Buffer.byteLength(c); if (n + b > 73) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
const d8 = (d) => d.replace(/-/g, ''), at = (d, t) => `${d8(d)}T${t.replace(':', '')}00`;
export function calendar(name, items, members) {
  const who = (ids) => members.filter((m) => ids?.includes(m.id)).map((m) => m.name).join(', '), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const list = [
    ...items.filter((i) => i.kind === 'event').map((e) => ({ ...e, title: who(e.members) && !members.every((m) => e.members.includes(m.id)) ? `${e.title} (${who(e.members)})` : e.title })),
    ...items.filter((i) => i.kind === 'trip').map((t) => ({ ...t, title: `Voyage : ${t.title}` })),
    ...members.filter((m) => m.birth).map((m) => ({ id: `n${m.id}`, title: `Anniversaire de ${m.name}`, date: m.birth, repeat: 'yearly' }))];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HOMI//Agenda//FR', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(`HOMI ${name}`)}`, 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...ZONE];
  for (const e of list) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@homi`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(e.title)}`);
    if (e.time) {
      const h = +e.time.slice(0, 2), last = e.end || e.date;
      const [ed, et] = e.endTime ? [last, e.endTime] : h < 23 ? [last, `${String(h + 1).padStart(2, '0')}${e.time.slice(2)}`] : [last, '23:59'];
      lines.push(`DTSTART;TZID=Europe/Paris:${at(e.date, e.time)}`, `DTEND;TZID=Europe/Paris:${at(ed, et)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM');
    } else lines.push(`DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(addDays(e.end || e.date, 1))}`);
    if (RULE[e.repeat]) lines.push(`RRULE:FREQ=${RULE[e.repeat]}${e.until ? `;UNTIL=${d8(e.until)}${e.time ? 'T235959Z' : ''}` : ''}`);
    if (e.place) lines.push(`LOCATION:${esc(e.place)}`);
    if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
