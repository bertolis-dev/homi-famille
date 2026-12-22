// Premiers pas d'une nouvelle famille, installation sur le téléphone et agenda du téléphone.
import { html, useState } from '../vendor/preact.js';
import { API } from './config.js';
import { S, act, api, bump, isParent, kids, link, of, openDialog } from './store.js';
import { Icon, addItem } from './ui.js';
import { today } from './dates.js';
const get = (k) => { try { return localStorage.getItem(k); } catch {} }, put = (k) => { try { localStorage.setItem(k, '1'); } catch {} };
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let ask = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; });
export const install = () => {
  put('homi-installe'); bump();
  openDialog('Installer HOMI', () => html`<div class="stack">${installed() ? html`<p>HOMI est déjà installé sur cet appareil.</p>` : ask && html`<button class="btn main" onClick=${() => { ask.prompt(); ask = null; }}>Installer sur cet appareil</button>`}
    <div><h3>Sur iPhone ou iPad</h3><ol class="how"><li>Ouvrez HOMI dans Safari.</li><li>Touchez le bouton Partager.</li><li>Choisissez « Sur l’écran d’accueil ».</li></ol></div>
    <div><h3>Sur Android</h3><ol class="how"><li>Ouvrez HOMI dans Chrome.</li><li>Ouvrez le menu à trois points.</li><li>Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».</li></ol></div></div>`);
};
function Phone() {
  const [url, setUrl] = useState('');
  if (!url) return html`<div class="stack"><p>HOMI crée une adresse personnelle. Votre téléphone la relit régulièrement et affiche les rendez-vous de la famille, en lecture seule.</p><p class="small soft">Gardez cette adresse pour vous : elle permet de lire l’agenda. Changer votre mot de passe la désactive.</p><button class="btn main" onClick=${() => act(async () => { const { path } = await api('POST', 'calendrier'); setUrl(new URL(link(path), location.href).href); })}>Créer mon adresse</button></div>`;
  return html`<div class="stack">${API ? html`<a class="btn main" href=${url.replace(/^https?:/, 'webcal:')}>Ajouter à l’agenda de cet appareil</a>` : html`<p>HOMI tourne sur cet ordinateur : un téléphone ne peut pas lire cette adresse à distance. Vous pouvez télécharger l’agenda.</p><a class="btn main" href=${url} download="homi.ics">Télécharger l’agenda</a>`}
    <div><h3>Avec Google Agenda</h3><ol class="how"><li>Copiez l’adresse.</li><li>Sur un ordinateur, ouvrez Google Agenda.</li><li>« Autres agendas », puis « À partir de l’URL », et collez-la.</li></ol></div>
    <button class="btn" onClick=${() => act(() => navigator.clipboard.writeText(url), 'Adresse copiée.')}>Copier l’adresse</button><p class="small soft">Le téléphone choisit lui-même quand il relit l’agenda : un changement peut mettre quelques heures à y apparaître.</p></div>`;
}
export const phoneCalendar = () => openDialog('Agenda du téléphone', Phone);
export function Start() {
  if (!isParent() || S.stale || get(`homi-pret-${S.me.id}`)) return null;
  const go = (h) => () => { location.hash = `#/${h}`; }, steps = [
    ['Ajouter les membres de la famille', S.members.length > 1, go('famille')],
    ['Noter un premier rendez-vous', of('event').length > 0, () => addItem('event', { date: today() })],
    ['Relier École Directe ou Pronote', S.school.accounts.length > 0, go('ecole'), !kids().length],
    ['Choisir la zone de vacances scolaires', !!S.family.zone, go('parametres'), !kids().length],
    ['Commencer la liste de courses', of('shopping').length > 0 || of('usual').length > 0, go('courses')],
    ['Installer HOMI sur le téléphone', installed() || !!get('homi-installe'), install]].filter((s) => !s[3]);
  const done = steps.filter((s) => s[1]).length;
  if (S.demo || done === steps.length) return null;
  return html`<section class="panel start"><header><h2>Bien démarrer</h2><button class="link" onClick=${() => { put(`homi-pret-${S.me.id}`); bump(); }}>Masquer</button></header><div class="meter" role="img" aria-label=${`${done} étapes sur ${steps.length}`}><i style=${`width:${(done / steps.length) * 100}%`} /></div>
    <ul>${steps.map(([t, ok, run]) => html`<li key=${t}><button class=${ok ? 'ok' : ''} disabled=${ok} onClick=${run}><span class="tick">${ok && html`<${Icon} n="check" />`}</span>${t}</button></li>`)}</ul></section>`;
}
