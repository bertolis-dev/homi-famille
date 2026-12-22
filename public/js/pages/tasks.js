import { html, useState } from '../../vendor/preact.js';
import { S, of, kids, member, isParent, act, api } from '../store.js';
import { Seg, Head, Add, Empty, Panel, TaskRow, Icon, addItem, editItem, Who } from '../ui.js';
import { today, monday } from '../dates.js';
export function RoutineList({ kid, edit }) {
  const t = today(), checks = of('check').filter((c) => c.date === t), list = of('routine').filter((r) => r.member === kid);
  return html`${['Matin', 'Retour d’école', 'Soir'].filter((m) => list.some((r) => r.moment === m)).map((m) => html`<div key=${m}><h3 class="soft small" style="padding-top:8px">${m}</h3><ul class="list">${list.filter((r) => r.moment === m).map((r) => { const c = checks.find((x) => x.routine === r.id);
    return html`<li key=${r.id} class=${c ? 'done' : ''}><input type="checkbox" class="check" checked=${!!c} aria-label=${r.title} onChange=${() => act(() => (c ? api('DELETE', `items/${c.id}`) : api('POST', 'items/check', { routine: r.id, date: t })))} />${edit ? html`<button class="open" onClick=${() => editItem(r)}><b>${r.title}</b></button>` : html`<b>${r.title}</b>`}</li>`; })}</ul></div>`)}`;
}
export function Tasks() {
  const [who, setWho] = useState(''), [old, setOld] = useState(false), wk = monday(today());
  const list = of('task').filter((t) => !who || t.member === who).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1)), todo = list.filter((t) => !t.done), done = list.filter((t) => t.done);
  const groups = [['En retard', todo.filter((t) => t.due && t.due < today())], ['Aujourd’hui', todo.filter((t) => t.due === today())], ['À venir', todo.filter((t) => t.due > today())], ['Sans date', todo.filter((t) => !t.due)]].filter((g) => g[1].length);
  const pts = S.members.map((m) => { const l = of('taskdone').filter((x) => x.member === m.id); return { m, week: l.filter((x) => x.date >= wk).reduce((a, x) => a + (x.points || 0), 0), n: l.filter((x) => x.date >= wk).length, total: l.reduce((a, x) => a + (x.points || 0), 0) }; });
  const mineKids = isParent() ? kids() : [member(S.me.id)];
  return html`<${Head} title="Tâches">${isParent() && html`<${Add} onClick=${() => addItem('task', { member: who || undefined, due: today() })} />`}<//>
    <div style="margin-bottom:14px"><${Seg} label="Membre" value=${who} set=${setWho} options=${[['', 'Toutes'], ...S.members.map((m) => [m.id, m.name, `m${m.color}`])]} /></div>
    <div class="cols first"><div class="stack">${groups.length ? groups.map(([t, l]) => html`<${Panel} key=${t} title=${t}><ul class="list">${l.map((x) => html`<${TaskRow} key=${x.id} t=${x} />`)}</ul><//>`) : html`<section class="panel"><${Empty}>Aucune tâche en attente.<//></section>`}
      ${done.length > 0 && html`<${Panel} title=${`Terminées (${done.length})`} action=${html`<button class="link" onClick=${() => setOld(!old)}>${old ? 'Masquer' : 'Afficher'}</button>`}>${old && html`<ul class="list">${done.map((x) => html`<${TaskRow} key=${x.id} t=${x} />`)}</ul>`}<//>`}</div>
    <div class="stack"><${Panel} title="Cette semaine"><ul class="list">${pts.map((p) => html`<li key=${p.m.id}><span class="grow"><${Who} id=${p.m.id} /></span><span class="small soft">${p.n} faite${p.n > 1 ? 's' : ''}</span><b class="num">${p.week} pts</b></li>`)}</ul><p class="small soft" style="padding-top:8px">Total depuis le début : ${pts.filter((p) => p.total).map((p) => `${p.m.name} ${p.total}`).join(', ') || 'aucun point pour le moment'}.</p><//>
      ${mineKids.map((k) => html`<${Panel} key=${k.id} title=${`Routine de ${k.name}`} action=${isParent() && html`<button class="link" onClick=${() => addItem('routine', { member: k.id })}>Ajouter une étape</button>`}>${of('routine').some((r) => r.member === k.id) ? html`<${RoutineList} kid=${k.id} edit=${isParent()} />` : html`<${Empty}>Pas encore de routine. Elle se remet à zéro chaque jour.<//>`}<//>`)}</div></div>`;
}
