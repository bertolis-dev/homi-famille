// Paramètres : son profil et la famille pour chacun ; la sauvegarde et la suppression pour les parents.
import { html, useState } from '../../vendor/preact.js';
import { S, act, quick, api, send, member, isParent, ageOf, openDialog, closeDialog, loadState, bump } from '../store.js';
import { Head, Panel, Face, Seg, Swatches } from '../ui.js';
import { today } from '../dates.js';
import { edit, roleName } from './family.js';
import { install, phoneCalendar } from '../depart.js';
import { Reminders, stopReminders } from '../rappels.js';
export const logout = () => act(async () => { await stopReminders(); await api('POST', 'logout'); }).then(loadState);
function Backup() {
  const [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try {
    const r = await send('POST', 'backup', { password: p });
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `homi-${today()}.homi`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); closeDialog();
  } catch (x) { setErr(x.message); setBusy(false); } };
  return html`<form class="form" onSubmit=${go}><p>Le fichier contient toute la famille, les documents et les accès scolaires. Il est protégé par le mot de passe choisi ici : sans lui, la sauvegarde est inutilisable.</p><label class="f"><span>Mot de passe de la sauvegarde (10 caractères minimum)</span><input type="password" required minlength="10" autocomplete="new-password" value=${p} onInput=${(e) => setP(e.target.value)} /></label>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class="btn main" disabled=${busy}>${busy ? 'Préparation…' : 'Télécharger'}</button></div></form>`;
}
function Confirm({ text, label, danger, run }) {
  const [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return html`<form class="form" onSubmit=${async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { await run(p); } catch (x) { setErr(x.message); setBusy(false); } }}><p>${text}</p><label class="f"><span>Votre mot de passe</span><input type="password" required autocomplete="current-password" value=${p} onInput=${(e) => setP(e.target.value)} /></label>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class=${`btn ${danger ? 'danger' : 'main'}`} disabled=${busy}>${label}</button></div></form>`;
}
const newCode = () => openDialog('Nouveau code de secours', () => html`<${Confirm} text="L’ancien code cessera de fonctionner." label="Créer le code" run=${async (password) => { const { recovery } = await api('POST', 'recovery', { password }); closeDialog(); S.recovery = recovery; bump(); }} />`);
const drop = () => openDialog('Supprimer la famille', () => html`<${Confirm} danger text=${`Les ${S.members.length} membres, l’agenda, les documents, le budget et les comptes scolaires de la famille ${S.family.name} seront effacés pour tout le monde. C’est définitif : téléchargez une sauvegarde avant si vous avez un doute.`} label="Supprimer définitivement" run=${async (password) => { await api('POST', 'family/delete', { password }); closeDialog(); await loadState(); }} />`);
function Password() {
  const [v, setV] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const f = (k, l, p) => html`<label class="f"><span>${l}</span><input type="password" required value=${v[k] || ''} onInput=${(e) => { const x = e.target.value; setV((o) => ({ ...o, [k]: x })); }} ...${p} /></label>`;
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { await api('PATCH', 'me', v); closeDialog(); act(async () => {}, 'Mot de passe changé.'); } catch (x) { setErr(x.message); setBusy(false); } };
  return html`<form class="form" onSubmit=${go}>${f('current', 'Mot de passe actuel', { autocomplete: 'current-password' })}${f('password', 'Nouveau mot de passe (10 caractères minimum)', { autocomplete: 'new-password', minlength: 10 })}<p class="small soft">Vos autres appareils devront se reconnecter.</p>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class="btn main" disabled=${busy}>Changer</button></div></form>`;
}
const Line = ({ title, text, children }) => html`<li><div class="grow"><b>${title}</b><p class="small soft">${text}</p></div>${children}</li>`;
export function Settings() {
  const [theme, setTheme] = useState(window.homiTheme?.get()), [name, setName] = useState(S.family.name), [zone, setZone] = useState(S.family.zone || ''), m = member(S.me.id), parent = isParent();
  return html`<${Head} title="Paramètres" />
    <div class="cols even first"><div class="stack"><${Panel} title="Mon profil"><div class=${`me m${m.color}`}><${Face} m=${m} /><div class="grow"><b>${m.name}</b><p class="soft">${roleName(m)}${m.birth ? `, ${ageOf(m.birth)}` : ''}</p><p class="small soft">Identifiant : ${m.login}</p></div><button class="btn" onClick=${() => edit(m)}>Modifier</button></div>
        <fieldset><legend>Ma couleur</legend><${Swatches} value=${m.color} set=${(color) => quick(m, { color }, () => api('PATCH', 'me', { color }))} /></fieldset>
        <fieldset style="margin-top:16px"><legend>Affichage sur cet appareil</legend><${Seg} label="Affichage" value=${theme} set=${(t) => { window.homiTheme.set(t); setTheme(t); }} options=${[['clair', 'Clair'], ['sombre', 'Sombre'], ['auto', 'Comme l’appareil']]} /></fieldset><//>
      <${Panel} icon="phone" title="Sur le téléphone"><ul class="list"><${Line} title="Installer HOMI" text="Une icône sur l’écran d’accueil, sans passer par un magasin."><button class="btn" onClick=${install}>Voir comment</button><//><${Reminders} /><${Line} title="Agenda du téléphone" text="Les rendez-vous de la famille dans votre agenda habituel, avec ses rappels."><button class="btn" onClick=${phoneCalendar}>Relier</button><//></ul><//>
      <${Panel} title="Connexion"><ul class="list"><${Line} title="Mot de passe" text="Pour ouvrir HOMI sur vos appareils."><button class="btn" onClick=${() => openDialog('Changer de mot de passe', Password)}>Changer</button><//>
        <${Line} title="Code de secours" text=${S.me.recovery ? 'Il remplace un mot de passe oublié.' : 'Vous n’en avez pas encore, en cas de mot de passe oublié.'}><button class="btn" onClick=${newCode}>${S.me.recovery ? 'Renouveler' : 'Créer'}</button><//>
        <${Line} title="Cet appareil" text=${`Connecté en tant que ${m.name}.`}><button class="btn" onClick=${logout}>Se déconnecter</button><//></ul><//></div>
    <div class="stack"><${Panel} title="Famille"><form class="form" onSubmit=${(e) => { e.preventDefault(); act(() => api('PATCH', 'family', { name, zone }), 'Enregistré.'); }}><label class="f"><span>Nom de la famille</span><input required value=${name} onInput=${(e) => setName(e.target.value)} /></label><fieldset><legend>Zone de vacances scolaires</legend><${Seg} label="Zone" value=${zone} set=${setZone} options=${[['', 'Aucune'], ['A', 'Zone A'], ['B', 'Zone B'], ['C', 'Zone C']]} /></fieldset><div class="acts"><a class="btn" href="#/famille">Gérer les membres</a><button class="btn main">Enregistrer</button></div></form><//>
      ${parent && html`<${Panel} title="Données"><ul class="list"><${Line} title="Sauvegarde" text="Une copie complète et protégée, à garder chez vous."><button class="btn" onClick=${() => openDialog('Télécharger une sauvegarde', Backup)}>Télécharger</button><//><${Line} title="Supprimer la famille" text="Efface tout, pour tous les membres."><button class="btn danger" onClick=${drop}>Supprimer</button><//></ul><//>`}</div></div>`;
}
