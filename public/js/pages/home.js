import { html, useState, useEffect } from '../../vendor/preact.js';
import { S, of, mc, member, kids, isParent, fmt, cap, rel, deadlines, birthdays, schoolDay, api, quick, nextBirthday } from '../store.js';
import { Icon, Who, Face, Empty, Panel, Add, TaskRow, addItem, editItem } from '../ui.js';
import { today, addDays, expandEvents, holidays } from '../dates.js';
import { binColor, binName, binsOn, isBin, isOfficial } from '../poubelles.js';
import { QuickCalls } from './contacts.js';
import { RoutineList } from './tasks.js';
import { Ridge, phase } from '../scene.js';
import { PartyBanner } from '../fete.js';
import { command } from '../chercher.js';
import { Start } from '../depart.js';

const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
const plus1h = (t) => `${String(Math.min(23, +t.slice(0, 2) + 1)).padStart(2, '0')}:${t.slice(3)}`;
function dayBlocks(day) {
  const evs = expandEvents([...of('event'), ...birthdays()], day, day), timed = evs.filter((e) => e.time), whole = evs.filter((e) => !e.time);
  const lanes = S.members.map((m) => {
    const b = timed.filter((e) => e.members?.includes(m.id) || e.driver === m.id).map((e) => ({ key: e.id, item: e, title: e.members?.includes(m.id) ? e.title : `Trajet : ${e.title}`, a: e.time, z: e.endTime || plus1h(e.time), sub: e.place }));
    for (const s of S.school.students.filter((s) => s.member === m.id)) { const d = schoolDay(s, day); if (d) b.push({ key: s.id, title: 'Cours', a: d.start, z: d.end, sub: `${d.n} cours`, school: true }); }
    return { m, blocks: b.sort((x, y) => (x.a < y.a ? -1 : 1)) };
  });
  const all = timed.filter((e) => !e.members?.length).map((e) => ({ key: e.id, item: e, title: e.title, a: e.time, z: e.endTime || plus1h(e.time), sub: e.place }));
  if (all.length) lanes.push({ m: { id: '*', name: 'Tous' }, blocks: all });
  return { lanes, whole };
}
// Deux événements simultanés se partagent la hauteur de la ligne.
function rows(blocks) { const ends = []; return blocks.map((b) => { let r = ends.findIndex((e) => e <= b.a); if (r < 0) r = ends.length; ends[r] = b.z; return { ...b, r }; }).map((b) => ({ ...b, of: ends.length })); }
const openBlock = (b) => (b.item ? !b.item.birthday && editItem(S.items.find((i) => i.id === b.item.id)) : (location.hash = '#/ecole'));
function Day({ day }) {
  const { lanes, whole } = dayBlocks(day), [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  // La frise couvre 8 h à 20 h, et s'élargit si la journée commence plus tôt ou finit plus tard.
  const all = lanes.flatMap((l) => l.blocks), H0 = Math.min(8, ...all.map((b) => Math.floor(mins(b.a) / 60))), H1 = Math.min(24, Math.max(20, ...all.map((b) => Math.ceil(mins(b.z) / 60)))), SPAN = (H1 - H0) * 60;
  const pos = ((now.getHours() * 60 + now.getMinutes() - H0 * 60) / SPAN) * 100;
  const free = lanes.every((l) => !l.blocks.length);
  return html`${whole.length > 0 && html`<div class="row wrap" style="margin-bottom:12px">${whole.map((e) => html`<button key=${e.id} class="ev ${isBin(e) ? `bin ${binColor(e)}` : mc(e.members?.length === 1 ? e.members[0] : '')}" style="width:auto;padding:9px 13px" onClick=${() => openBlock({ item: e })}>${e.title}${e.last && !e.first ? ' (dernier jour)' : ''}${e.members?.length ? html`<small> · ${S.members.filter((m) => e.members.includes(m.id)).map((m) => m.name).join(', ')}</small>` : ''}</button>`)}</div>`}
    <div class="lanes" style=${`--n:${H1 - H0}`}><span /><div class="hours" aria-hidden="true">${Array.from({ length: H1 - H0 }, (_, i) => html`<span key=${i}>${H0 + i} h</span>`)}</div>
      ${lanes.map(({ m, blocks }) => { const rs = rows(blocks), n = rs[0]?.of || 1; return html`<div key=${m.id} class="lane-name">${m.id !== '*' && html`<${Face} m=${m} />`}<span>${m.name}</span></div><div key=${`${m.id}b`} class="lane ${mc(m.id)}" style=${`height:${n > 1 ? n * 38 + 6 : 48}px`}>${rs.map((b) => {
        const a = Math.max(0, Math.min(SPAN - 30, mins(b.a) - H0 * 60)), z = Math.max(a + 30, Math.min(SPAN, mins(b.z) - H0 * 60));
        // Un rendez-vous court peut déborder un peu vers la droite, tant que rien ne le suit.
        const next = rs.find((x) => x.r === b.r && x !== b && x.a >= b.z), room = (((next ? mins(next.a) - H0 * 60 : SPAN) - a) / SPAN) * 100;
        return html`<button key=${b.key} class=${z - a < 120 ? 'short' : ''} title=${`${b.title}, ${b.a} à ${b.z}`} style=${`left:${(a / SPAN) * 100}%;width:calc(${((z - a) / SPAN) * 100}% - 2px);min-width:min(96px,${room}% - 2px);${n > 1 ? `top:${b.r * 38 + 4}px;height:36px;bottom:auto` : ''}`} onClick=${() => openBlock(b)}><span>${b.title}</span><span>${b.a} – ${b.z}</span></button>`; })}</div>`; })}
      ${day === today() && pos > 0 && pos < 100 && html`<div class="now-wrap" aria-hidden="true"><div class="now" style=${`left:${pos}%`} /></div>`}</div>
    <ul class="list daylist">${lanes.flatMap((l) => l.blocks.map((b) => ({ ...b, m: l.m }))).sort((x, y) => (x.a < y.a ? -1 : 1)).map((b) => html`<li key=${b.m.id + b.key}><span class="num" style="width:3.1rem;font-weight:600">${b.a}</span><button class="open" onClick=${() => openBlock(b)}><b>${b.title}</b><div class="small soft">Jusqu’à ${b.z}${b.sub ? ` · ${b.sub}` : ''}</div></button>${b.m.id === '*' ? html`<span class="small soft">Tous</span>` : html`<${Who} id=${b.m.id} />`}</li>`)}</ul>
    ${free && !whole.length && html`<${Empty}>Rien de prévu. Profitez-en.<//>`}`;
}
// La veille d'une collecte, pour sortir le bac à temps.
function BinsTomorrow() {
  const d = addDays(today(), 1), l = binsOn(S.items, d), off = l.some((i) => !isOfficial(i)) && holidays(+d.slice(0, 4))[d], who = [...new Set(l.flatMap((i) => i.members || []))];
  return l.length ? html`<section class="panel" aria-label="Poubelles" style="margin-bottom:18px"><div class="row"><${Icon} n="trash" /><a class="grow" href="#/maison/poubelles" style="color:inherit;text-decoration:none"><b>Poubelles à sortir ce soir</b><div class="row wrap">${l.map((i) => html`<span key=${i.id} class="sort ${binColor(i)}">${binName(i)}</span>`)}</div><div class="small ${off ? 'bad' : 'soft'}">${off ? `Demain est férié (${off}) : vérifiez si la collecte est décalée.` : 'La collecte passe demain.'}</div></a>${who.map((m) => html`<${Who} key=${m} id=${m} />`)}</div></section>` : null;
}
export function Home() {
  const [shift, setShift] = useState(0), t = today(), day = addDays(t, shift);
  // À l'accueil, un enfant voit d'abord ce qui le concerne ; le reste est dans les rubriques.
  const own = !isParent() && S.school.students.filter((s) => s.member === S.me.id), pupils = own && own.length ? own : S.school.students;
  const mine = (x) => isParent() || !x.member || x.member === S.me.id;
  const tasks = of('task').filter((x) => !x.done && (!x.due || x.due <= t) && mine(x)).sort((a, b) => (b.priority || 0) - (a.priority || 0) || ((a.due || '9') < (b.due || '9') ? -1 : 1));
  const limit = addDays(t, 3);
  const hw = pupils.flatMap((s) => (s.data?.homework || []).filter((h) => !h.done && h.due >= t && h.due <= limit).map((h) => ({ ...h, s }))).sort((a, b) => (a.due < b.due ? -1 : 1));
  const meals = of('meal').filter((m) => m.date === t), shop = of('shopping').filter((i) => !i.done), dl = deadlines(45).slice(0, 6);
  const notes = of('note').sort((a, b) => (b.pinned || 0) - (a.pinned || 0) || b.created - a.created).slice(0, 5), news = S.school.news.filter((n) => pupils.some((s) => s.id === n.student)).slice(0, 5);
  const hol = holidays(+day.slice(0, 4))[day], vac = S.vac.find((v) => v.start <= day && v.end >= day);
  const routineKids = (isParent() ? kids() : [member(S.me.id)]).filter((k) => k && of('routine').some((r) => r.member === k.id));
  const now = phase(), many = (n, one, more) => `${n} ${n > 1 ? more : one}`, meets = expandEvents(of('event').filter((e) => !isBin(e)), day, day).length;
  const sum = [!shift && (tasks.length ? many(tasks.length, 'chose à faire', 'choses à faire')  : 'rien d’urgent'), meets > 0 && many(meets, 'rendez-vous', 'rendez-vous'), hw.length > 0 && many(hw.length, 'devoir à venir', 'devoirs à venir')].filter(Boolean).join(', ') || 'rien de prévu';
  const soon = S.members.filter((m) => m.birth).map((m) => ({ m, ...nextBirthday(m) })).filter((b) => b.days > 0 && b.days <= 30 && b.age > 0).sort((a, b) => a.days - b.days)[0];
  return html`<header class=${`hello ${now}`}><div><p>${cap(fmt.long(day))}</p><h1>${shift ? 'Demain' : `${now === 'soir' || now === 'nuit' ? 'Bonsoir' : 'Bonjour'} ${S.me.name}`}</h1><p>${cap(sum)}.${soon ? ` ${soon.m.id !== S.me.id ? `${soon.m.name} fête ses` : isParent() ? 'Vous fêtez vos' : 'Tu fêtes tes'} ${soon.age} an${soon.age > 1 ? 's' : ''} ${soon.days === 1 ? 'demain' : `dans ${soon.days} jours`}.` : ''}</p><div class="row wrap"><button class="btn" onClick=${() => setShift(shift ? 0 : 1)}>${shift ? 'Voir aujourd’hui' : 'Voir demain'}</button><${Add} onClick=${command} /></div></div><${Ridge} when=${now} /></header>
    <${PartyBanner} /><${Start} />${!shift && html`<${BinsTomorrow} />`}
    <section class="panel" aria-label="La journée">${(hol || vac) && html`<p class="small" style="margin-bottom:10px"><span class="tag sun">${hol || vac.title}</span></p>`}<${Day} day=${day} /></section>
    <div class="cols"><div class="stack">
      <${Panel} icon="tasks" title="À faire aujourd’hui" action=${html`<a class="link" href="#/taches">Tout voir</a>`}>${tasks.length ? html`<ul class="list">${tasks.slice(0, 8).map((x) => html`<${TaskRow} key=${x.id} t=${x} />`)}</ul>` : html`<${Empty}>Tout est fait pour aujourd’hui.<//>`}<//>
      ${routineKids.map((k) => html`<${Panel} key=${k.id} icon="check" title=${`Routine de ${k.name}`}><${RoutineList} kid=${k.id} /><//>`)}
      ${(S.school.students.length > 0) && html`<${Panel} icon="school" title="Devoirs à venir" action=${html`<a class="link" href="#/ecole">Ouvrir l’école</a>`}>${hw.length ? html`<ul class="list">${hw.slice(0, 8).map((h, i) => html`<${HwRow} key=${h.s.id + h.id + i} h=${h} s=${h.s} who />`)}</ul>` : html`<${Empty}>Aucun devoir dans les trois prochains jours.<//>`}<//>`}
    </div><div class="stack">
      <${QuickCalls} />
      <${Panel} icon="meal" title="Au menu" action=${html`<a class="link" href="#/repas">La semaine</a>`}>${meals.length ? html`<ul class="list">${meals.sort((a, b) => (a.slot < b.slot ? -1 : 1)).map((m) => html`<li key=${m.id}><span class="small soft" style="width:3rem">${m.slot}</span><b>${m.title}</b></li>`)}</ul>` : html`<${Empty}>Aucun repas prévu aujourd’hui.<//>`}
        <p class="small" style="padding-top:8px"><a href="#/courses">${shop.length ? `${shop.length} article${shop.length > 1 ? 's' : ''} à acheter` : 'La liste de courses est vide'}</a></p><//>
      ${news.length > 0 && html`<${Panel} icon="star" title="Du nouveau à l’école"><ul class="list">${news.map((n) => { const s = S.school.students.find((x) => x.id === n.student); return html`<li key=${n.id}><div class="grow"><b>${n.title}</b><div class="small soft">${n.body}</div></div>${s && (s.member ? html`<${Who} id=${s.member} />` : html`<span class="small soft">${s.name}</span>`)}</li>`; })}</ul><//>`}
      <${Panel} icon="bell" title="À ne pas oublier" action=${html`<a class="link" href="#/maison">Tout voir</a>`}>${dl.length ? html`<ul class="list">${dl.map((d, i) => html`<li key=${i}><button class="open" onClick=${() => editItem(d.item)}><b>${d.label}</b><div class="small ${d.date < t ? 'bad' : 'soft'}">${cap(rel(d.date))}</div></button></li>`)}</ul>` : html`<${Empty}>Aucune échéance dans les 45 jours.<//>`}<//>
      <${Panel} icon="note" title="Mots de la famille" action=${html`<button class="link" onClick=${() => addItem('note')}>Écrire</button>`}>${notes.length ? html`<ul class="list">${notes.map((n) => html`<li key=${n.id}><button class="open pre" onClick=${() => editItem(n)}>${n.title}</button><${Who} id=${n.author} /></li>`)}</ul>` : html`<${Empty}>Laissez un mot, comme sur le frigo.<//>`}<//>
    </div></div>`;
}
// L'accueil affiche des copies : on coche le devoir d'origine.
const HW = (s, h) => s.data.homework.find((x) => x.id === h.id);
export const HwRow = ({ h, s, who }) => html`<li class=${h.done ? 'done' : ''}><input type="checkbox" class="check" checked=${h.done} aria-label=${`Fait : ${h.subject}`} onChange=${() => quick(HW(s, h), { done: !h.done }, (v) => api('POST', 'school/homework', { student: s.id, id: h.id, ...v }))} /><div class="grow"><b>${h.subject}</b> ${h.test && html`<span class="tag sun">Contrôle</span>`}<div class="small soft pre">${h.text || 'Pas de détail fourni par l’école.'}</div></div>${who && html`<div style="text-align:right">${s.member ? html`<${Who} id=${s.member} />` : html`<span class="small soft">${s.name}</span>`}<div class="small soft">${cap(rel(h.due))}</div></div>`}</li>`;
