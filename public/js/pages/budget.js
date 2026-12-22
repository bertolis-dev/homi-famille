import { html, useState } from '../../vendor/preact.js';
import { S, of, spendings, money, fmt, cap, kids, isParent, member } from '../store.js';
import { Head, Add, Empty, Panel, Who, addItem, editItem } from '../ui.js';
import { SPEND, optionLabel } from '../schema.js';
import { Bars } from '../charts.js';
import { today, addMonths, addDays, occurrencesBetween } from '../dates.js';
const PER = { monthly: 1, quarterly: 3, yearly: 12 };
function Pocket({ k }) {
  const l = of('pocket').filter((p) => p.member === k.id).sort((a, b) => (a.date < b.date ? 1 : -1)), sum = l.reduce((a, p) => a + (p.way === 'out' ? -p.amount : p.amount), 0);
  return html`<${Panel} title=${`Argent de poche de ${k.name}`} action=${isParent() && html`<button class="link" onClick=${() => addItem('pocket', { member: k.id, date: today() })}>Ajouter</button>`}><p class="big num">${money(sum)}</p>${l.length > 0 && html`<ul class="list" style="margin-top:10px">${l.slice(0, 6).map((p) => html`<li key=${p.id}><button class="open" onClick=${() => editItem(p)}><b>${p.title}</b><div class="small soft">${fmt.short(p.date)}</div></button><span class="num">${p.way === 'out' ? '−' : '+'} ${money(p.amount)}</span></li>`)}</ul>`}<//>`;
}
export function Budget() {
  const [m, setM] = useState(`${today().slice(0, 8)}01`), end = addDays(addMonths(m, 1), -1);
  if (!isParent()) return html`<${Head} title="Argent de poche" /><${Pocket} k=${member(S.me.id)} />`;
  const bills = of('bill').flatMap((b) => occurrencesBetween(b.date, b.repeat, m, end, b.end).map((d) => ({ ...b, on: d }))).sort((a, b) => (a.on < b.on ? -1 : 1));
  const exp = spendings().filter((e) => e.date >= m && e.date <= end).sort((a, b) => (a.date < b.date ? 1 : -1)), sum = (l) => l.reduce((a, x) => a + x.amount, 0);
  const cats = SPEND.map((c) => ({ c, spent: sum([...exp, ...bills].filter((e) => e.category === c)), b: of('budget').find((b) => b.category === c) })).filter((x) => x.spent || x.b);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(m, i - 5)).map((k) => { const z = addDays(addMonths(k, 1), -1); return { key: k, label: fmt.mon(k), full: cap(fmt.month(k)), on: k === m, go: () => setM(k), value: sum(spendings().filter((e) => e.date >= k && e.date <= z)) + sum(of('bill').flatMap((b) => occurrencesBetween(b.date, b.repeat, k, z, b.end).map(() => b))) }; });
  const yearly = of('bill').filter((b) => !b.end || b.end >= today()).reduce((a, b) => a + (b.amount * 12) / PER[b.repeat], 0);
  return html`<${Head} title=${cap(fmt.month(m))} step=${(n) => setM(addMonths(m, n))} unit="Mois"><${Add} onClick=${() => addItem('expense', { date: today() >= m && today() <= end ? today() : m, by: S.me.id })}>Dépense<//><//>
    <div class="cols first"><div class="stack">
      <section class="panel"><p class="soft">Total du mois</p><p class="big num">${money(sum(exp) + sum(bills))}</p><p class="small soft" style="margin-top:8px">${money(sum(exp))} de dépenses courantes et ${money(sum(bills))} de dépenses régulières.</p><${Bars} data=${months} format=${money} /></section>
      <${Panel} title="Par catégorie" action=${html`<button class="link" onClick=${() => addItem('budget')}>Fixer un budget</button>`}>${cats.length ? html`<ul class="list">${cats.map((x) => html`<li key=${x.c} style="display:block;padding:11px 0"><div class="row between"><b>${x.c}</b><span class="num ${x.b && x.spent > x.b.amount ? 'bad' : ''}">${money(x.spent)}${x.b ? html` <button class="link small" style="padding:9px 0;margin:-9px 0" onClick=${() => editItem(x.b)}>sur ${money(x.b.amount)}</button>` : ''}</span></div>${x.b && html`<div class="meter ${x.spent > x.b.amount ? 'over' : ''}" style="margin-top:7px" title=${`${Math.round((x.spent / x.b.amount) * 100)} % du budget`}><i style=${`width:${Math.min(100, (x.spent / x.b.amount) * 100)}%`} /></div>`}</li>`)}</ul>` : html`<${Empty}>Aucune dépense ce mois-ci.<//>`}<//>
      <${Panel} title="Dépenses">${exp.length ? html`<ul class="list">${exp.map((e) => html`<li key=${e.id}><button class="open" onClick=${() => editItem(S.items.find((i) => i.id === e.id))}><b>${e.title}</b><div class="row wrap small soft">${fmt.short(e.date)} · ${e.category} <${Who} id=${e.by} /></div></button><span class="num">${money(e.amount)}</span></li>`)}</ul>` : html`<${Empty}>Notez la première dépense du mois.<//>`}<//></div>
    <div class="stack"><${Panel} title="Dépenses régulières" action=${html`<button class="link" onClick=${() => addItem('bill', { date: today() })}>Ajouter</button>`}>${of('bill').length ? html`<ul class="list">${of('bill').sort((a, b) => (a.date.slice(8) < b.date.slice(8) ? -1 : 1)).map((b) => { const on = bills.find((x) => x.id === b.id); return html`<li key=${b.id}><button class="open" onClick=${() => editItem(b)}><b>${b.title}</b><div class="small soft">${optionLabel('bill', 'repeat', b.repeat)}${on ? `, le ${+on.on.slice(8)} de ce mois` : ''}</div></button><span class="num">${money(b.amount)}</span></li>`; })}</ul><p class="small soft" style="padding-top:8px">Soit ${money(yearly)} par an.</p>` : html`<${Empty}>Loyer, énergie, abonnements : HOMI les compte chaque mois et vous rappelle les échéances.<//>`}<//>
      ${kids().map((k) => html`<${Pocket} key=${k.id} k=${k} />`)}</div></div>`;
}
