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
const NAV = [['', 'Accueil', 'home', Home], ['agenda', 'Agenda', 'agenda', Agenda], ['ecole', 'École', 'school', School], ['taches', 'Tâches', 'tasks', Tasks], ['courses', 'Courses', 'cart', Shopping], ['repas', 'Repas', 'meal', Meals], ['budget', 'Budget', 'money', Budget], ['maison', 'Maison', 'house', House], ['voyages', 'Voyages', 'trip', Trips], ['famille', 'Famille', 'family', Family]];
const label = (n) => (n[0] === 'budget' && !isParent() ? 'Argent de poche' : n[1]);
const route = () => location.hash.replace(/^#\/?/, '').split('/');
const Brand = () => html`<div class="brand"><img src="icone.svg" alt="" />HOMI</div>`;
const link = (n, cur) => html`<a key=${n[0]} href=${`#/${n[0]}`} aria-current=${cur === n[0] ? 'page' : undefined}><${Icon} n=${n[2]} />${label(n)}</a>`;
const WHERE = { event: 'Agenda', task: 'Tâches', shopping: 'Courses', recipe: 'Recettes', meal: 'Repas', paper: 'Documents', health: 'Santé', contact: 'Contacts', expense: 'Dépenses', bill: 'Dépenses régulières', vehicle: 'Véhicules', pet: 'Animaux', stock: 'Stocks', trip: 'Voyages', note: 'Mots' };
function Search() {
  const [q, setQ] = useState(''), flat = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), t = flat(q.trim());
  const hits = t.length < 2 ? [] : S.items.filter((i) => WHERE[i.kind] && [i.title, i.note, i.place, i.type, i.ingredients].some((x) => flat(x).includes(t))).slice(0, 30);
  return html`<input type="search" autofocus aria-label="Rechercher" placeholder="Un rendez-vous, un document, une recette" value=${q} onInput=${(e) => setQ(e.target.value)} />${t.length >= 2 && (hits.length ? html`<ul class="list" style="margin-top:10px">${hits.map((i) => html`<li key=${i.id}><button class="open" onClick=${() => { if (i.kind === 'trip') { closeDialog(); location.hash = `#/voyages/${i.id}`; } else editItem(i); }}><b>${i.title}</b></button><span class="small soft">${WHERE[i.kind]}</span></li>`)}</ul>` : html`<${Empty}>Rien trouvé pour « ${q} ».<//>`)}`;
}
const search = () => openDialog('Rechercher', Search);
function More() { return html`<nav class="choice" aria-label="Autres rubriques"><button onClick=${search}><b>Rechercher</b></button>${NAV.filter((n) => !['', 'agenda', 'ecole', 'courses'].includes(n[0])).map((n) => html`<button key=${n[0]} onClick=${() => { closeDialog(); location.hash = `#/${n[0]}`; }}><span class="row"><${Icon} n=${n[2]} /><b>${label(n)}</b></span></button>`)}</nav>`; }
function Gate() {
  const setup = S.setup, [resume, setResume] = useState(false), [file, setFile] = useState(null), [v, setV] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false), f = (k, l, p = {}) => html`<label class="f"><span>${l}</span><input required value=${v[k] || ''} onInput=${(e) => setV({ ...v, [k]: e.target.value })} ...${p} /></label>`;
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { if (resume) { await api('POST', 'restore', file, { 'Content-Type': 'application/octet-stream', 'X-Code': encodeURIComponent(v.code || ''), 'X-Mot-De-Passe': encodeURIComponent(v.password) }); setV({}); setResume(false); } else await api('POST', setup ? 'setup' : 'login', v); await loadState(); } catch (x) { setErr(x.message); } setBusy(false); };
  return html`<div class="gate"><aside><${Brand} /><div><h1>Qui fait quoi, quand, et avec qui.</h1><p>Agenda, école, courses, repas, budget et papiers de toute la famille, tenus à jour ensemble.</p></div><small>Vos données restent sur votre installation HOMI.</small></aside>
    <section><form class="form" onSubmit=${go}><div><h2>${resume ? 'Reprendre une sauvegarde' : setup ? 'Créer votre famille' : 'Se connecter'}</h2><p class="soft">${resume ? 'Toute la famille, les documents et les comptes scolaires seront repris.' : setup ? 'Vous ajouterez les autres membres ensuite.' : 'Avec l’identifiant choisi par un parent.'}</p></div>${S.code && f('code', 'Code d’installation (HOMI_CODE)', { type: 'password', autocomplete: 'off' })}${resume && html`<label class="f"><span>Fichier .homi</span><input type="file" required accept=".homi" onChange=${(e) => setFile(e.target.files[0])} /></label>`}${setup && !resume && f('family', 'Nom de la famille')}${setup && !resume && f('name', 'Votre prénom', { autocomplete: 'given-name' })}${!resume && f('login', 'Identifiant', { autocomplete: 'username', autocapitalize: 'none' })}${f('password', resume ? 'Mot de passe de la sauvegarde' : setup ? 'Mot de passe (10 caractères minimum)' : 'Mot de passe', { type: 'password', autocomplete: setup ? 'new-password' : 'current-password', minlength: setup ? 10 : undefined })}${err && html`<p class="bad" role="alert">${err}</p>`}<button class="btn main" disabled=${busy}>${resume ? (busy ? 'Reprise en cours…' : 'Reprendre') : setup ? 'Ouvrir la maison' : 'Se connecter'}</button>${setup && html`<button type="button" class="link" onClick=${() => { setResume(!resume); setErr(''); }}>${resume ? 'Créer plutôt une nouvelle famille' : 'J’ai déjà une sauvegarde HOMI'}</button>`}</form></section></div>`;
}
function App() {
  useStore(); const [r, setR] = useState(route());
  useEffect(() => { const f = () => { setR(route()); closeDialog(); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const n = NAV.find((x) => x[0] === r[0]) || NAV[0];
  useEffect(() => { document.title = S.me ? `${label(n)} · HOMI` : 'HOMI'; });
  if (!S.ready) return S.failed ? html`<main><p role="alert">${S.failed}</p><button class="btn" onClick=${loadState}>Réessayer</button></main>` : null;
  if (!S.me) return html`<${Gate} key=${S.setup} />`;
  const Page = n[3];
  return html`${S.demo && html`<div class="demo">Démonstration : la famille Martin et ses notes sont fictives.</div>`}<div class="shell"><nav class="rail" aria-label="Navigation principale"><${Brand} />${NAV.slice(0, 9).map((x) => link(x, n[0]))}<div class="sep" /><a href="#" onClick=${(e) => { e.preventDefault(); search(); }}><${Icon} n="search" />Rechercher</a><div class="foot">${link(NAV[9], n[0])}</div></nav>
    <main>${S.offline && html`<div class="alert" role="status">Connexion perdue. HOMI se remettra à jour dès son retour.</div>`}<${Page} key=${n[0]} id=${r[1]} /></main></div>
    <nav class="tabbar" aria-label="Navigation">${[0, 1, 2, 4].map((i) => link(NAV[i], n[0]))}<a href="#" aria-current=${[0, 1, 2, 4].includes(NAV.indexOf(n)) ? undefined : 'page'} onClick=${(e) => { e.preventDefault(); openDialog('Plus', More); }}><${Icon} n="more" />Plus</a></nav>
    <${Dialog} />${S.toast && html`<div class="toast" role="status">${S.toast}</div>`}`;
}
// GitHub Pages ne permet pas d'interdire l'affichage dans le cadre d'un autre site : on refuse ici.
if (API && window.top !== window) throw new Error('HOMI ne s’ouvre pas dans une autre page.');
render(html`<${App} />`, document.getElementById('app'));
loadState();
