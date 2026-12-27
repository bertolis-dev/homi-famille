// Entrée dans HOMI : inscription, connexion, code de secours, puis présentation de la famille.
import { html, useState } from '../../vendor/preact.js';
import { S, api, loadState, bump, ageOf, act } from '../store.js';
import { Icon, Face, Panel, Logo } from '../ui.js';
import { Ridge } from '../scene.js';
import { today } from '../dates.js';
import { VERSION } from '../version.js';
import { MemberForm, roleName } from './family.js';
export const Brand = () => html`<div class="brand"><${Logo} /><span>HOMI</span><small aria-label=${`Version ${VERSION}`}>v${VERSION}</small></div>`;
const TEXT = {
  new: ['Créer votre famille', 'Une minute suffit. Vous ajouterez les autres ensuite.', 'Ouvrir la maison'],
  login: ['Bon retour à la maison', 'Avec votre identifiant, ou celui choisi par un parent.', 'Se connecter'],
  lost: ['Mot de passe oublié', 'Le code de secours vous a été donné à l’inscription. Un enfant peut demander à un parent de changer son mot de passe.', 'Changer le mot de passe'],
  backup: ['Reprendre une sauvegarde', 'Toute la famille, les documents et les comptes scolaires seront repris.', 'Reprendre'],
};
let known; try { known = localStorage.getItem('homi-deja'); } catch {}
export function Gate() {
  const [mode, setMode] = useState(S.setup && !known ? 'new' : 'login'), [file, setFile] = useState(null), [v, setV] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const f = (k, l, p = {}) => html`<label key=${k} class=${`f ${p.half ? 'half' : ''}`}><span>${l}</span><input required value=${v[k] || ''} onInput=${(e) => { const x = e.target.value; setV((o) => ({ ...o, [k]: x })); }} ...${{ ...p, half: undefined }} /></label>`;
  const swap = (m, t) => html`<button type="button" class="link" onClick=${() => { setMode(m); setErr(''); setV({ login: v.login }); }}>${t}</button>`;
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (mode === 'backup') { await api('POST', 'restore', file, { 'Content-Type': 'application/octet-stream', 'X-Mot-De-Passe': encodeURIComponent(v.password) }); setV({}); setMode('login'); S.toast = 'Sauvegarde reprise. Connectez-vous avec votre identifiant habituel.'; bump(); }
      else { const r = await api('POST', { new: 'setup', login: 'login', lost: 'recover' }[mode], v); S.recovery = r.recovery || null; S.hello = mode === 'new'; await loadState(); }
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const [title, sub, ok] = TEXT[mode], fresh = mode === 'new' || mode === 'lost';
  return html`<div class="gate"><aside><${Brand} /><div><h1>Qui fait quoi, quand, et avec qui.</h1><p>Agenda, école, courses, repas, budget et papiers de toute la famille, tenus à jour ensemble.</p></div><${Ridge} /></aside>
    <section><form class="form" key=${mode} onSubmit=${go}><div><h2>${title}</h2><p class="soft">${sub}</p></div>
      ${mode === 'new' && [f('name', 'Votre prénom', { autocomplete: 'given-name', half: true }), f('family', 'Nom de la famille', { autocomplete: 'family-name', half: true }), f('birth', 'Votre date de naissance', { type: 'date', min: '1900-01-01', max: today(), autocomplete: 'bday' })]}
      ${mode === 'backup' && html`<label class="f"><span>Fichier .homi</span><input type="file" required accept=".homi" onChange=${(e) => setFile(e.target.files[0])} /></label>`}
      ${mode !== 'backup' && f('login', mode === 'new' ? 'Identifiant (un pseudo ou votre e-mail)' : 'Identifiant', { autocomplete: 'username', autocapitalize: 'none', spellcheck: false })}${mode === 'lost' && f('code', 'Code de secours', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX' })}
      ${f('password', { new: 'Mot de passe (10 caractères minimum)', login: 'Mot de passe', lost: 'Nouveau mot de passe (10 caractères minimum)', backup: 'Mot de passe de la sauvegarde' }[mode], { type: 'password', autocomplete: fresh ? 'new-password' : 'current-password', minlength: fresh ? 10 : undefined })}
      ${mode === 'new' && html`<p class="small soft">Vous serez <b>parent</b> : vous gérez la famille et les accès des enfants.</p>`}
      ${err && html`<p class="bad" role="alert">${err}</p>`}<button class="btn main tall" disabled=${busy}>${busy ? 'Un instant…' : ok}</button>
      <div class="links">${mode !== 'login' && swap('login', mode === 'new' ? 'J’ai déjà un compte' : 'Revenir à la connexion')}${mode === 'login' && swap('lost', 'Mot de passe oublié')}${mode === 'login' && S.setup && swap('new', 'Créer une famille')}${(mode === 'new' || (mode === 'login' && !S.many && S.setup)) && swap('backup', 'J’ai une sauvegarde HOMI')}</div></form></section></div>`;
}
export function CodeCard({ code, done, label = 'Continuer' }) {
  const [ok, setOk] = useState(false);
  return html`<div class="form"><p>Ce code remplace votre mot de passe si vous l’oubliez. HOMI ne pourra pas vous le redonner : recopiez-le sur papier ou dans un gestionnaire de mots de passe.</p>
    <p class="code">${code}</p><div class="row wrap"><button type="button" class="btn" onClick=${() => act(() => navigator.clipboard.writeText(code), 'Code copié.')}>Copier</button></div>
    <label class="bool"><input type="checkbox" class="check" checked=${ok} onChange=${(e) => setOk(e.target.checked)} />Je l’ai gardé en lieu sûr</label><div class="acts"><button type="button" class="btn main" disabled=${!ok} onClick=${done}>${label}</button></div></div>`;
}
export const Recovery = () => html`<div class="steps"><${Brand} /><${Panel} title="Votre code de secours"><${CodeCard} code=${S.recovery} done=${() => { S.recovery = null; bump(); }} /><//></div>`;
export function Hello() {
  const [n, setN] = useState(0), end = () => { S.hello = false; bump(); };
  return html`<div class="steps wide"><${Brand} /><div class="sky"><${Ridge} /></div><h1>Qui vit à la maison ?</h1><p class="soft">Chaque personne a sa couleur et ses droits. Vous pourrez tout changer dans Famille.</p>
    <ul class="people">${S.members.map((m) => html`<li key=${m.id}><${Face} m=${m} /><span><b>${m.name}</b><small>${roleName(m)}${m.birth ? `, ${ageOf(m.birth)}` : ''}</small></span></li>`)}</ul>
    <${Panel} title=${n ? 'Ajouter une autre personne' : 'Ajouter une personne'}><${MemberForm} key=${n} ok="Ajouter" done=${async () => { await loadState(); setN(n + 1); }} /><//>
    <button class="btn tall" onClick=${end}><${Icon} n="home" />${S.members.length > 1 ? 'Entrer dans la maison' : 'Plus tard, entrer dans la maison'}</button></div>`;
}
