import { keepReminders } from './rappels.js';
import { html, render, Component, useState, useEffect } from '../vendor/preact.js';
import { API } from './config.js';
import { S, useStore, api, loadState, start, openDialog, closeDialog } from './store.js';
import { command } from './chercher.js';
import { Icon, Dialog, Logo } from './ui.js';
import { Home } from './pages/home.js';
import { Agenda } from './pages/agenda.js';
import { Tasks } from './pages/tasks.js';
import { Shopping, Meals } from './pages/kitchen.js';
import { Budget } from './pages/budget.js';
import { House, Trips } from './pages/house.js';
import { Contacts } from './pages/contacts.js';
import { Cars, Pets } from './pages/suivi.js';
import { School } from './pages/school.js';
import { Lists } from './pages/lists.js';
import { Family } from './pages/family.js';
import { Settings } from './pages/settings.js';
import { Profile } from './profil.js';
import { Gate, Hello, Recovery, Brand } from './pages/entree.js';
import { Party, partyOnce } from './fete.js';
const NAV = [['', 'Accueil', 'home', Home], ['agenda', 'Agenda', 'agenda', Agenda], ['ecole', 'École', 'school', School], ['taches', 'Tâches', 'tasks', Tasks], ['courses', 'Courses', 'cart', Shopping], ['repas', 'Repas', 'meal', Meals], ['listes', 'Listes', 'list', Lists], ['budget', 'Budget', 'money', Budget], ['maison', 'Maison', 'house', House], ['contacts', 'Contacts', 'contacts', Contacts], ['voiture', 'Voiture', 'car', Cars], ['animaux', 'Animaux', 'paw', Pets], ['voyages', 'Voyages', 'trip', Trips], ['famille', 'Famille', 'family', Family], ['parametres', 'Paramètres', 'gear', Settings]];
const route = () => location.hash.replace(/^#\/?/, '').split('/');
const link = (n, cur) => html`<a key=${n[0]} href=${`#/${n[0]}`} aria-current=${cur === n[0] ? 'page' : undefined}><${Icon} n=${n[2]} /><span>${n[1]}</span></a>`;
function More() { return html`<nav class="tiles" aria-label="Autres rubriques">${NAV.filter((n) => !['', 'agenda', 'ecole', 'courses'].includes(n[0])).map((n) => html`<button key=${n[0]} onClick=${() => { closeDialog(); location.hash = `#/${n[0]}`; }}><${Icon} n=${n[2]} />${n[1]}</button>`)}</nav>`; }
addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
  if (S.me && !S.dialog && !S.recovery && !S.hello && ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing))) { e.preventDefault(); command(); }
});
// Si une page échoue, le reste de HOMI continue : les boutons du bas restent utilisables.
class Safe extends Component {
  componentDidCatch(e) { console.error(e); this.setState({ bad: true }); }
  render({ children }, { bad }) { return bad ? html`<div class="panel oops"><h2>Cette page ne s’affiche pas</h2><p class="soft">Vos données ne sont pas perdues. Rouvrez la page, ou allez dans une autre rubrique.</p><button class="btn main" style="margin-top:12px" onClick=${() => location.reload()}>Rouvrir</button></div>` : children; }
}
// Rouvre la page là où l'on est : données relues, et dernière version de HOMI si une nouvelle a été publiée.
const refresh = (e) => { e.currentTarget.classList.add('busy'); location.reload(); };
function App() {
  useStore(); const [r, setR] = useState(route()), [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 4000); return () => clearTimeout(t); }, []);
  useEffect(() => { const f = () => { setR(route()); closeDialog(); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const n = NAV.find((x) => x[0] === r[0]) || NAV[0];
  const mine = S.me && S.members?.find((m) => m.id === S.me.id)?.color;
  useEffect(() => { if (Number.isInteger(mine)) window.homiTheme?.tint(mine); }, [mine]);
  useEffect(() => { if (S.me) keepReminders(); }, [S.me?.id]);
  useEffect(() => { document.title = S.me ? `${n[1]} · HOMI` : 'HOMI'; });
  useEffect(() => { if (S.ready && S.me && !S.recovery && !S.hello && !S.dialog) partyOnce(); });
  if (!S.ready) return S.failed ? html`<main><p role="alert">${S.failed}</p><button class="btn" onClick=${loadState}>Réessayer</button></main>` : html`<div class="boot" role="status"><${Logo} size=${56} /><b>HOMI</b><span class="soft">${late ? 'Encore un instant, HOMI se réveille.' : 'Ouverture…'}</span></div>`;
  const Toast = S.toast && !S.dialog && html`<div class="toast" role="status">${S.toast}${S.undo && html`<button onClick=${() => { const { run } = S.undo; S.toast = S.undo = null; run(); }}>${S.undo.label}</button>`}</div>`;
  if (!S.me) return html`<${Gate} />${Toast}`;
  if (S.recovery) return html`<${Recovery} />${Toast}`;
  if (S.hello) return html`<${Hello} />${Toast}`;
  const Page = n[3];
  return html`${S.demo && html`<div class="demo">Démonstration : famille et notes fictives.</div>`}<div class="shell"><nav class="rail" aria-label="Navigation principale"><${Brand} />${NAV.slice(0, 13).map((x) => link(x, n[0]))}<div class="foot">${link(NAV[13], n[0])}</div></nav>
    <main><div class="top"><${Brand} /><button class="find" aria-keyshortcuts="Control+K" onClick=${command}><${Icon} n="search" /><span>Rechercher ou ajouter</span></button><button class="icon refresh" aria-label="Actualiser HOMI" title="Actualiser HOMI" onClick=${refresh}><${Icon} n="sync" /></button><${Profile} /></div>${S.offline && html`<div class="alert" role="status">Pas de connexion. Voici la dernière version connue ; les changements reprendront au retour du réseau.</div>`}<${Safe} key=${r.join('/')}><${Page} key=${n[0] === 'maison' ? r.join('/') : n[0]} id=${r[1]} /><//></main></div>
    <nav class="tabbar" aria-label="Navigation">${[0, 1, 2, 4].map((i) => link(NAV[i], n[0]))}<a href="#" aria-current=${[0, 1, 2, 4].includes(NAV.indexOf(n)) ? undefined : 'page'} onClick=${(e) => { e.preventDefault(); openDialog('Plus', More); }}><${Icon} n="more" />Plus</a></nav>
    <${Dialog} />${S.party && html`<${Party} />`}${Toast}`;
}
// GitHub Pages ne permet pas d'interdire l'affichage dans le cadre d'un autre site : on refuse ici.
if (API && window.top !== window) throw new Error('HOMI ne s’ouvre pas dans une autre page.');
render(html`<${App} />`, document.getElementById('app'));
window.homiReady?.();
start();
// Une nouvelle version publiée s'installe d'elle-même, mais jamais pendant une saisie.
let fresh = false, typed = false;
const renew = () => { if (fresh && !typed && !S.dialog && !S.recovery && !S.hello) { fresh = false; location.reload(); } };
addEventListener('input', () => { typed = true; });
addEventListener('hashchange', () => { typed = false; renew(); });
const sw = navigator.serviceWorker;
if (sw) {
  const mine = new URL(import.meta.url).searchParams.get('v');
  sw.addEventListener('message', (e) => { if (mine && e.data?.version && e.data.version !== mine) { fresh = true; renew(); } });
  sw.startMessages();
  sw.register('sw.js').then((r) => { const look = () => { if (!document.hidden) { renew(); r.update().catch(() => {}); } }; document.addEventListener('visibilitychange', look); setInterval(look, 18e5); }).catch(() => {});
}
