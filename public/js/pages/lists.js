// Listes libres : cadeaux, films à voir, travaux… Un parent peut en garder une pour les parents.
import { html, useState } from '../../vendor/preact.js';
import { S, of, act, api, isParent, quick } from '../store.js';
import { Head, Add, Empty, Panel, addItem, editItem } from '../ui.js';
const MODELS = [['Films à voir'], ['Idées de sorties'], ['Travaux à la maison'], ['Livres à emprunter'], ['Idées de cadeaux', true]];
function One({ l }) {
  const [txt, setTxt] = useState(''), all = of('entry').filter((e) => e.list === l.id), rows = [...all.filter((e) => !e.done), ...all.filter((e) => e.done)], done = all.filter((e) => e.done).length;
  const send = async (e) => { e.preventDefault(); if (txt.trim() && await act(() => api('POST', 'items/entry', { list: l.id, title: txt }))) setTxt(''); };
  return html`<${Panel} icon=${l.private ? 'lock' : 'list'} title=${l.title} action=${html`<button class="link" onClick=${() => editItem(l)}>Modifier</button>`}>
    ${l.private && html`<p class="small soft">Visible par les parents seulement</p>`}
    <ul class="list">${rows.map((e) => html`<li key=${e.id} class=${e.done ? 'done' : ''}><input type="checkbox" class="check" checked=${!!e.done} aria-label=${e.title} onChange=${() => quick(e, { done: !e.done }, () => api('PATCH', `items/${e.id}`, { done: !e.done }))} /><button class="open" onClick=${() => editItem(e)}><b>${e.title}</b>${e.note && html`<div class="small soft pre">${e.note}</div>`}</button></li>`)}</ul>
    <form class="quick" style="margin:8px 0 0" onSubmit=${send}><input value=${txt} onInput=${(e) => setTxt(e.target.value)} placeholder="Ajouter une ligne" aria-label=${`Ajouter à ${l.title}`} /><button class="btn">Ajouter</button></form>
    ${done > 0 && html`<button class="link small" onClick=${() => act(async () => { for (const e of all.filter((x) => x.done)) await api('DELETE', `items/${e.id}`); })}>Retirer ${done > 1 ? `les ${done} lignes cochées` : 'la ligne cochée'}</button>`}<//>`;
}
export function Lists() {
  const lists = of('list'), models = MODELS.filter(([t, p]) => (!p || isParent()) && !lists.some((l) => l.title === t));
  return html`<${Head} title="Listes"><${Add} onClick=${() => addItem('list')}>Nouvelle liste<//><//>
    ${lists.length ? html`<div class="aisles">${lists.map((l) => html`<${One} key=${l.id} l=${l} />`)}</div>` : html`<section class="panel"><${Empty} icon="list" title="Vos listes à partager">Films, sorties, travaux, cadeaux : tout ce qu’on oublie de noter ailleurs.<//></section>`}
    ${models.length > 0 && html`<div class="ideas"><h2>Commencer avec un modèle</h2><div class="chips">${models.map(([title, p]) => html`<button key=${title} onClick=${() => act(() => api('POST', 'items/list', { title, private: !!p }))}>+ ${title}</button>`)}</div></div>`}`;
}
