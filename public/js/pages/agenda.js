import { html, useState } from '../../vendor/preact.js';
import { S, of, mc, fmt, cap, birthdays, schoolDay } from '../store.js';
import { Seg, Head, Add, Who, Empty, Panel, addBin, addItem, editItem, useTab } from '../ui.js';
import { today, addDays, addMonths, monday, expandEvents, holidays } from '../dates.js';
import { binColor, binName, isBin } from '../poubelles.js';
const BINS = 'poubelles'; // filtre à côté des personnes
export function Agenda() {
  const [view, setView] = useTab('agenda', 'mois'), [cur, setCur] = useState(today()), [who, setWho] = useState('');
  const month = view === 'mois', from = monday(month ? `${cur.slice(0, 8)}01` : cur);
  const lastDay = addDays(addMonths(`${cur.slice(0, 8)}01`, 1), -1), to = month ? addDays(monday(lastDay), 6) : addDays(from, 6);
  const keep = (m) => !who || !m?.length || m.includes(who);
  const evs = expandEvents([...of('event'), ...birthdays(), ...of('trip').map((t) => ({ ...t, title: `Voyage : ${t.title}` }))], from, to).filter((e) => (who === BINS ? isBin(e) : keep(e.members)));
  const hol = { ...holidays(+from.slice(0, 4)), ...holidays(+to.slice(0, 4)) };
  const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const on = (d) => [...evs.filter((e) => e.day === d), ...S.school.students.filter((s) => !who || s.member === who).flatMap((s) => { const x = schoolDay(s, d); return x ? [{ id: s.id, title: `Cours ${s.member ? '' : s.name}`, time: x.start, endTime: x.end, place: `${x.n} cours`, members: [s.member], school: true }] : []; })].sort((a, b) => ((a.time || '') < (b.time || '') ? -1 : 1));
  const open = (e) => e.school ? (location.hash = '#/ecole') : e.birthday ? (location.hash = '#/famille') : e.kind === 'trip' ? (location.hash = `#/voyages/${e.id}`) : editItem(S.items.find((i) => i.id === e.id));
  const color = (e) => (isBin(e) ? `bin ${binColor(e)}` : e.members?.length === 1 ? mc(e.members[0]) : 'mx');
  const names = (e) => e.members?.length ? S.members.filter((m) => e.members.includes(m.id)).map((m) => m.name).join(', ') : '';
  const Cell = ({ d }) => { const all = on(d), list = month ? all.filter((e) => !e.school) : all, cls = month ? all.filter((e) => e.school) : [], max = month ? 3 : 99, v = S.vac.find((x) => x.start <= d && x.end >= d); return html`<div class="day ${month && d.slice(0, 7) !== cur.slice(0, 7) ? 'off' : ''} ${d === today() ? 'today' : ''} ${hol[d] || v ? 'vac' : ''} ${month && d === cur ? 'pick' : ''}">
    <button class="dn" aria-label=${fmt.long(d)} onClick=${() => setCur(d)}>${month ? +d.slice(8) : cap(fmt.short(d))}</button>${cls.length > 0 && html`<span class="cls" title=${`Cours : ${cls.map(names).filter(Boolean).join(', ')}`}>${cls.map((e, i) => html`<i key=${i} class=${color(e)} />`)}</span>`}${hol[d] && html`<span class="hol">${hol[d]}</span>`}
    ${list.slice(0, max).map((e, i) => html`<button key=${i} class="ev ${color(e)} ${e.school ? 'school' : ''}" title=${`${e.title} ${names(e)}`} onClick=${() => open(e)}>${e.time ? html`<span class="num">${e.time}</span> ` : ''}${isBin(e) ? binName(e) : e.title}${!month && names(e) ? html`<small>${names(e)}${e.place ? ` · ${e.place}` : ''}</small>` : ''}</button>`)}${list.length > max && html`<button class="link small more" onClick=${() => setCur(d)}>${list.length - max} de plus</button>`}</div>`; };
  const move = (n) => setCur(month ? addMonths(cur, n) : addDays(cur, 7 * n)), sel = on(cur);
  return html`<${Head} title=${month ? cap(fmt.month(cur)) : `Semaine du ${fmt.long(from).replace('lundi ', '')}`} step=${move} unit=${month ? 'Mois' : 'Semaine'}><${Add} onClick=${() => who === BINS ? addBin() : addItem('event', { date: cur, members: who ? [who] : undefined })} /><//>
    <div class="tools"><${Seg} label="Membre" value=${who} set=${setWho} options=${[['', 'Tout le monde'], [BINS, 'Poubelles'], ...S.members.map((m) => [m.id, m.name, `m${m.color}`])]} /><div class="row"><button class="btn" disabled=${cur === today()} onClick=${() => setCur(today())}>Aujourd’hui</button><${Seg} label="Vue" value=${view} set=${setView} options=${[['semaine', 'Semaine'], ['mois', 'Mois']]} /></div></div>
    ${month ? html`<div class="month">${days.slice(0, 7).map((d) => html`<div class="dow" key=${d}>${cap(fmt.dow(d))}</div>`)}${days.map((d) => html`<${Cell} key=${d} d=${d} />`)}</div>
      <div style="margin-top:18px"><${Panel} title=${cap(fmt.long(cur))}>${sel.length ? html`<ul class="list">${sel.map((e, i) => html`<li key=${i}><span class="num at">${e.time ? html`${e.time}${e.endTime && html`<small>${e.endTime}</small>`}` : 'Journée'}</span><button class="open" onClick=${() => open(e)}><b class=${isBin(e) ? `sort ${binColor(e)}` : ''}>${e.title}</b>${e.place && html`<div class="small soft">${e.place}</div>`}</button><span class="row wrap">${(e.members || []).map((m) => html`<${Who} key=${m} id=${m} />`)}</span></li>`)}</ul>` : html`<${Empty}>${who === BINS ? 'Pas de collecte ce jour-là.' : 'Rien de prévu ce jour-là.'}<//>`}<//></div>`
      : html`<div class="week">${days.map((d) => html`<${Cell} key=${d} d=${d} />`)}</div>`}`;
}
