import { html, render, useState, useEffect } from '../vendor/preact.js';
import { API } from './config.js';
import { S, useStore, api, loadState, openDialog, closeDialog, isParent } from './store.js';
import { Icon, Dialog, Empty, editItem } from './ui.js';
import { KINDS } from './schema.js';
import { Home } from './pages/home.js';
import { Agenda } from './pages/agenda.js';
import { Tasks } from './pages/tasks.js';
import { Shopping, Meals } from './pages/kitchen.js';
import { Budget } from './pages/budget.js';
import { House, Trips } from './pages/house.js';
import { School } from './pages/school.js';
import { Family } from './pages/family.js';
import { Settings } from './pages/settings.js';
import { Profile } from './profil.js';
import { Gate, Hello, Recovery, Brand } from './pages/entree.js';
import { Party, partyOnce } from './fete.js';
const NAV = [['', 'Accueil', 'home', Home], ['agenda', 'Agenda', 'agenda', Agenda], ['ecole', 'École', 'school', School], ['taches', 'Tâches', 'tasks', Tasks], ['courses', 'Courses', 'cart', Shopping], ['repas', 'Repas', 'meal', Meals], ['budget', 'Budget', 'money', Budget], ['maison', 'Maison', 'house', House], ['voyages', 'Voyages', 'trip', Trips], ['famille', 'Famille', 'family', Family], ['parametres', 'Paramètres', 'gear', Settings]];
const label = (n) => (n[0] === 'budget' && !isParent() ? 'Argent de poche' : n[1]);
const route = () => location.hash.replace(/^#\/?/, '').split('/');
const link = (n, cur) => html`<a key=${n[0]} href=${`#/${n[0]}`} aria-current=${cur === n[0] ? 'page' : undefined}><${Icon} n=${n[2]} /><span>${label(n)}</span></a>`;
const WHERE = { event: 'Agenda', task: 'Tâches', shopping: 'Courses', recipe: 'Recettes', meal: 'Repas', paper: 'Documents', health: 'Santé', contact: 'Contacts', expense: 'Dépenses', bill: 'Dépenses régulières', vehicle: 'Véhicules', pet: 'Animaux', stock: 'Stocks', trip: 'Voyages', note: 'Mots' };
function Search() {
  const [q, setQ] = useState(''), flat = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), t = flat(q.trim());
  const hits = t.length < 2 ? [] : S.items.filter((i) => WHERE[i.kind] && [i.title, i.note, i.place, i.type, i.ingredients].some((x) => flat(x).includes(t))).slice(0, 30);
  return html`<input type="search" autofocus aria-label="Rechercher" placeholder="Un rendez-vous, un document, une recette" value=${q} onInput=${(e) => setQ(e.target.value)} />${t.length >= 2 && (hits.length ? html`<ul class="list" style="margin-top:10px">${hits.map((i) => html`<li key=${i.id}><button class="open" onClick=${() => { if (i.kind === 'trip') { closeDialog(); location.hash = `#/voyages/${i.id}`; } else editItem(i); }}><b>${i.title}</b></button><span class="small soft">${WHERE[i.kind]}</span></li>`)}</ul>` : html`<${Empty}>Rien trouvé pour « ${q} ».<//>`)}`;
}
const search = () => openDialog('Rechercher', Search);
function More() { return html`<nav class="tiles" aria-label="Autres rubriques">${NAV.filter((n) => !['', 'agenda', 'ecole', 'courses'].includes(n[0])).map((n) => html`<button key=${n[0]} onClick=${() => { closeDialog(); location.hash = `#/${n[0]}`; }}><${Icon} n=${n[2]} />${label(n)}</button>`)}</nav>`; }
function App() {
  useStore(); const [r, setR] = useState(route()), [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 4000); return () => clearTimeout(t); }, []);
  useEffect(() => { const f = () => { setR(route()); closeDialog(); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const n = NAV.find((x) => x[0] === r[0]) || NAV[0];
  useEffect(() => { document.title = S.me ? `${label(n)} · HOMI` : 'HOMI'; });
  useEffect(() => { if (S.ready && S.me && !S.recovery && !S.hello && !S.dialog) partyOnce(); });
  if (!S.ready) return S.failed ? html`<main><p role="alert">${S.failed}</p><button class="btn" onClick=${loadState}>Réessayer</button></main>` : html`<div class="boot" role="status"><img src="icone.svg" width="56" height="56" alt="" /><b>HOMI</b><span class="soft">${late ? 'Encore un instant, HOMI se réveille.' : 'Ouverture…'}</span></div>`;
  const Toast = S.toast && html`<div class="toast" role="status">${S.toast}</div>`;
  if (!S.me) return html`<${Gate} />${Toast}`;
  if (S.recovery) return html`<${Recovery} />${Toast}`;
  if (S.hello) return html`<${Hello} />${Toast}`;
  const Page = n[3];
  return html`${S.demo && html`<div class="demo">Démonstration : famille et notes fictives.</div>`}<div class="shell"><nav class="rail" aria-label="Navigation principale"><${Brand} />${NAV.slice(0, 9).map((x) => link(x, n[0]))}<div class="foot">${link(NAV[9], n[0])}</div></nav>
    <main><div class="top"><${Brand} /><button class="find" onClick=${search}><${Icon} n="search" /><span>Rechercher</span></button><${Profile} /></div>${S.offline && html`<div class="alert" role="status">Connexion perdue. HOMI se remettra à jour dès son retour.</div>`}<${Page} key=${n[0]} id=${r[1]} /></main></div>
    <nav class="tabbar" aria-label="Navigation">${[0, 1, 2, 4].map((i) => link(NAV[i], n[0]))}<a href="#" aria-current=${[0, 1, 2, 4].includes(NAV.indexOf(n)) ? undefined : 'page'} onClick=${(e) => { e.preventDefault(); openDialog('Plus', More); }}><${Icon} n="more" />Plus</a></nav>
    <${Dialog} />${S.party && html`<${Party} />`}${Toast}`;
}
// GitHub Pages ne permet pas d'interdire l'affichage dans le cadre d'un autre site : on refuse ici.
if (API && window.top !== window) throw new Error('HOMI ne s’ouvre pas dans une autre page.');
render(html`<${App} />`, document.getElementById('app'));
loadState();
