import { html, useState } from '../../vendor/preact.js';
import { S, of, kids, act, api, openDialog, closeDialog, bump } from '../store.js';
import { Seg, Head, Add, Empty, Panel, TaskRow, Icon, addItem, editItem, Who } from '../ui.js';
import { today, monday } from '../dates.js';
export function RoutineList({ kid, edit }) {
  const t = today(), checks = of('check').filter((c) => c.date === t), list = of('routine').filter((r) => r.member === kid);
  return html`${['Matin', 'Retour d’école', 'Soir'].filter((m) => list.some((r) => r.moment === m)).map((m) => html`<div key=${m}><h3 class="soft small" style="padding-top:8px">${m}</h3><ul class="list">${list.filter((r) => r.moment === m).map((r) => { const c = checks.find((x) => x.routine === r.id);
    return html`<li key=${r.id} class=${c ? 'done' : ''}><input type="checkbox" class="check" checked=${!!c} aria-label=${r.title} disabled=${c?.id === 'attente'} onChange=${async () => { if (c) S.items = S.items.filter((x) => x !== c); else S.items = [...S.items, { id: 'attente', kind: 'check', routine: r.id, date: t }]; bump(); if (!await act(() => (c ? api('DELETE', `items/${c.id}`) : api('POST', 'items/check', { routine: r.id, date: t })))) { S.items = c ? [...S.items, c] : S.items.filter((x) => x.id !== 'attente'); bump(); } }} />${edit ? html`<button class="open" onClick=${() => editItem(r)}><b>${r.title}</b></button>` : html`<b>${r.title}</b>`}</li>`; })}</ul></div>`)}`;
}
const left = (id) => of('taskdone').filter((x) => x.member === id).reduce((a, x) => a + (x.points || 0), 0) - of('spent').filter((x) => x.member === id).reduce((a, x) => a + x.points, 0);
const trade = (r) => openDialog(r.title, () => html`<div class="stack"><p>Qui échange ${r.points} points contre cette récompense ?</p><div class="choice">${kids().map((k) => { const n = left(k.id); return html`<button key=${k.id} disabled=${n < r.points} onClick=${async () => { if (await act(() => api('POST', 'items/spent', { member: k.id, title: r.title, points: r.points, date: today() }), `${r.title} : c’est pour ${k.name} !`)) closeDialog(); }}><b>${k.name}</b><span class="small soft">${n} points${n < r.points ? `, encore ${r.points - n} à gagner` : `, il en restera ${n - r.points}`}</span></button>`; })}</div></div>`);
function Rewards() {
  const list = of('reward').sort((a, b) => a.points - b.points), who = kids(), me = who.some((k) => k.id === S.me.id), last = of('spent').sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  if (!who.length) return null;
  return html`<${Panel} icon="gift" title="Récompenses" action=${html`<button class="link" onClick=${() => addItem('reward')}>Ajouter</button>`}>
    ${me && html`<p><b class="big num">${left(S.me.id)}</b> points à dépenser</p>`}
    ${list.length ? html`<ul class="list">${list.map((r) => { const best = me ? Math.max(0, left(S.me.id)) : 0; return html`<li key=${r.id}><button class="open" onClick=${() => editItem(r)}><b>${r.title}</b><div class="small soft">${r.points} points</div>${me && html`<div class="meter" style="margin-top:6px"><i style=${`width:${Math.min(100, (best / r.points) * 100)}%`} /></div>`}</button><button class="btn" onClick=${() => trade(r)}>${me ? 'Échanger' : 'Offrir'}</button></li>`; })}</ul>` : html`<${Empty}>Choisir le film, une sortie, un gâteau : les enfants l’échangent contre les points de leurs tâches.<//>`}
    ${last.length > 0 && html`<h3 class="soft small" style="padding-top:8px">Derniers échanges</h3><ul class="list">${last.map((x) => html`<li key=${x.id}><button class="open" onClick=${() => editItem(x)}><b>${x.title}</b></button><${Who} id=${x.member} /></li>`)}</ul>`}<//>`;
}
export function Tasks() {
  const [who, setWho] = useState(''), [old, setOld] = useState(false), wk = monday(today());
  const list = of('task').filter((t) => !who || t.member === who).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1)), todo = list.filter((t) => !t.done), done = list.filter((t) => t.done);
  const groups = [['En retard', todo.filter((t) => t.due && t.due < today())], ['Aujourd’hui', todo.filter((t) => t.due === today())], ['À venir', todo.filter((t) => t.due > today())], ['Sans date', todo.filter((t) => !t.due)]].filter((g) => g[1].length);
  const pts = S.members.map((m) => { const l = of('taskdone').filter((x) => x.member === m.id); return { m, week: l.filter((x) => x.date >= wk).reduce((a, x) => a + (x.points || 0), 0), n: l.filter((x) => x.date >= wk).length, total: left(m.id) }; });
  const mineKids = kids().sort((a, b) => (b.id === S.me.id) - (a.id === S.me.id));
  return html`<${Head} title="Tâches"><${Add} onClick=${() => addItem('task', { member: who || undefined, due: today() })} /><//>
    <div class="tools"><${Seg} label="Membre" value=${who} set=${setWho} options=${[['', 'Toutes'], ...S.members.map((m) => [m.id, m.name, `m${m.color}`])]} /></div>
    <div class="cols first"><div class="stack">${groups.length ? groups.map(([t, l]) => html`<${Panel} key=${t} title=${t}><ul class="list">${l.map((x) => html`<${TaskRow} key=${x.id} t=${x} />`)}</ul><//>`) : html`<section class="panel"><${Empty} icon="tasks" title="Tout est fait">Ajoutez une tâche et confiez-la à quelqu’un. Elle peut rapporter des points.<//></section>`}
      ${done.length > 0 && html`<${Panel} title=${`Terminées (${done.length})`} action=${html`<button class="link" onClick=${() => setOld(!old)}>${old ? 'Masquer' : 'Afficher'}</button>`}>${old && html`<ul class="list">${done.map((x) => html`<${TaskRow} key=${x.id} t=${x} />`)}</ul>`}<//>`}</div>
    <div class="stack"><${Panel} title="Cette semaine"><ul class="list">${pts.map((p) => html`<li key=${p.m.id}><span class="grow"><${Who} id=${p.m.id} /></span><span class="small soft">${p.n} faite${p.n > 1 ? 's' : ''}</span><b class="num">${p.week} pts</b></li>`)}</ul><p class="small soft" style="padding-top:8px">Points à dépenser : ${pts.filter((p) => p.total).map((p) => `${p.m.name} ${p.total}`).join(', ') || 'aucun point pour le moment'}.</p><//>
      <${Rewards} />
      ${mineKids.map((k) => html`<${Panel} key=${k.id} title=${`Routine de ${k.name}`} action=${html`<button class="link" onClick=${() => addItem('routine', { member: k.id })}>Ajouter une étape</button>`}>${of('routine').some((r) => r.member === k.id) ? html`<${RoutineList} kid=${k.id} edit />` : html`<${Empty}>Pas encore de routine. Elle se remet à zéro chaque jour.<//>`}<//>`)}</div></div>`;
}
