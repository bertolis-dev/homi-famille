import { html, useState } from '../../vendor/preact.js';
import { S, act, api, send, isParent, fmt, openDialog, closeDialog, loadState, bump, ageOf, nextBirthday } from '../store.js';
import { Head, Add, Panel, Face, Seg } from '../ui.js';
import { today } from '../dates.js';
export const roleName = (m) => (m.role === 'parent' ? 'Parent' : 'Enfant');
const ROLES = [['parent', 'Parent', 'Gère la famille, le budget, les documents et les accès.'], ['enfant', 'Enfant', 'Voit son agenda, ses devoirs, ses tâches et son argent de poche.']];
// La personne qui se modifie elle-même reste parent tant qu'elle est la seule : le serveur le vérifie.
export function MemberForm({ m, done = closeDialog, ok = 'Enregistrer' }) {
  const free = [0, 1, 2, 3, 4, 5].find((c) => !S.members.some((x) => x.color === c)) ?? S.members.length % 6;
  const [v, setV] = useState({ role: 'enfant', color: free, ...m }), [err, setErr] = useState(''), [sure, setSure] = useState(false), [access, setAccess] = useState(!!m?.hasLogin), put = (x) => setV((o) => ({ ...o, ...x })), on = (k) => (e) => put({ [k]: e.target.value });
  const save = async (e) => { e.preventDefault(); setErr(''); try { await api(m ? 'PATCH' : 'POST', m ? `members/${m.id}` : 'members', access ? v : { ...v, login: null, password: null }); await done(); } catch (x) { setErr(x.message); } };
  const age = v.birth?.length === 10 && v.birth >= '1900' && ageOf(v.birth);
  return html`<form class="form" onSubmit=${save}>
    <fieldset><legend>Rôle</legend><div class="roles">${ROLES.map(([k, t, d]) => html`<label key=${k}><input type="radio" name="role" checked=${v.role === k} onChange=${() => put({ role: k })} /><${Person} kind=${k} /><b>${t}</b><small>${d}</small></label>`)}</div></fieldset>
    <label class="f half"><span>Prénom</span><input required maxlength="40" value=${v.name || ''} onInput=${on('name')} /></label><label class="f half"><span>Date de naissance${age ? html`<em>${age}</em>` : ''}</span><input type="date" required min="1900-01-01" max=${today()} value=${v.birth || ''} onInput=${on('birth')} /></label>
    <fieldset><legend>Couleur dans toute l’application</legend><div class="swatches">${['Bleu', 'Orange', 'Violet', 'Vert', 'Framboise', 'Olive'].map((n, i) => html`<label key=${i} class="m${i}"><input type="radio" name="color" aria-label=${n} checked=${v.color === i} onChange=${() => put({ color: i })} /></label>`)}</div></fieldset>
    <label class="bool"><input type="checkbox" class="check" checked=${access} disabled=${m?.id === S.me.id} onChange=${(e) => setAccess(e.target.checked)} />Peut ouvrir HOMI sur son propre appareil</label>
    ${access && html`<label class="f half"><span>Identifiant</span><input required autocapitalize="none" autocomplete="off" value=${v.login || ''} onInput=${on('login')} /></label><label class="f half"><span>${m?.hasLogin ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe (10 caractères minimum)'}</span><input type="password" required=${!m?.hasLogin} autocomplete="new-password" minlength="10" value=${v.password || ''} onInput=${on('password')} /></label>`}
    ${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts">${m && m.id !== S.me.id && html`<button type="button" class="btn danger" onClick=${async () => { if (!sure) return setSure(true); if (await act(() => api('DELETE', `members/${m.id}`))) closeDialog(); }}>${sure ? 'Confirmer le retrait' : 'Retirer'}</button>`}<button class="btn main">${ok}</button></div></form>`;
}
const Person = ({ kind }) => html`<svg class="person" viewBox="0 0 48 48" aria-hidden="true">${kind === 'parent' ? html`<circle cx="24" cy="15" r="8" /><path d="M8 44c0-11 7-17 16-17s16 6 16 17z" />` : html`<circle cx="24" cy="22" r="7" /><path d="M12 44c0-8 5-12 12-12s12 4 12 12z" /><path class="cap" d="M16 20c1-8 15-8 16 0h5v2H16z" />`}</svg>`;
function Backup() {
  const [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try {
    const r = await send('POST', 'backup', { password: p });
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `homi-${today()}.homi`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); closeDialog();
  } catch (x) { setErr(x.message); setBusy(false); } };
  return html`<form class="form" onSubmit=${go}><p>Le fichier contient toute la famille, les documents et les accès scolaires. Il est protégé par le mot de passe choisi ici : sans lui, la sauvegarde est inutilisable.</p><label class="f"><span>Mot de passe de la sauvegarde (10 caractères minimum)</span><input type="password" required minlength="10" autocomplete="new-password" value=${p} onInput=${(e) => setP(e.target.value)} /></label>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class="btn main" disabled=${busy}>${busy ? 'Préparation…' : 'Télécharger'}</button></div></form>`;
}
const edit = (m) => openDialog(m ? m.name : 'Ajouter un membre', () => html`<${MemberForm} m=${m} />`);
function Confirm({ text, label, danger, run }) {
  const [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return html`<form class="form" onSubmit=${async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { await run(p); } catch (x) { setErr(x.message); setBusy(false); } }}><p>${text}</p><label class="f"><span>Votre mot de passe</span><input type="password" required autocomplete="current-password" value=${p} onInput=${(e) => setP(e.target.value)} /></label>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class=${`btn ${danger ? 'danger' : 'main'}`} disabled=${busy}>${label}</button></div></form>`;
}
const newCode = () => openDialog('Nouveau code de secours', () => html`<${Confirm} text="L’ancien code cessera de fonctionner." label="Créer le code" run=${async (password) => { const { recovery } = await api('POST', 'recovery', { password }); closeDialog(); S.recovery = recovery; bump(); }} />`);
const drop = () => openDialog('Supprimer la famille', () => html`<${Confirm} danger text=${`Les ${S.members.length} membres, l’agenda, les documents, le budget et les comptes scolaires de la famille ${S.family.name} seront effacés pour tout le monde. C’est définitif : téléchargez une sauvegarde avant si vous avez un doute.`} label="Supprimer définitivement" run=${async (password) => { await api('POST', 'family/delete', { password }); closeDialog(); await loadState(); }} />`);
function Card({ m }) {
  const b = m.birth && nextBirthday(m), when = b && (b.days === 0 ? `${b.age} ans aujourd’hui !` : b.days === 1 ? `${b.age} ans demain` : b.days < 60 ? `${b.age} ans dans ${b.days} jours` : `Anniversaire le ${fmt.full(m.birth).replace(/ \d{4}$/, '')}`);
  return html`<li class=${`person-card m${m.color}`}><${Face} m=${m} /><div class="grow"><b>${m.name}</b><p>${m.birth ? ageOf(m.birth) : 'Date de naissance à compléter'}</p>${when && html`<p class="small soft">${when}</p>`}${!m.hasLogin && html`<p class="small soft">Sans accès personnel</p>`}</div>${isParent() && html`<button class="btn" aria-label=${`Modifier ${m.name}`} onClick=${() => edit(m)}>Modifier</button>`}</li>`;
}
export function Family() {
  const [name, setName] = useState(S.family.name), [zone, setZone] = useState(S.family.zone || ''), group = (r) => S.members.filter((m) => m.role === r);
  return html`<${Head} title=${`Famille ${S.family.name}`}>${isParent() && html`<${Add} onClick=${() => edit()}>Ajouter un membre<//>`}<//>
    ${[['parent', 'Parents'], ['enfant', 'Enfants']].map(([r, t]) => group(r).length > 0 && html`<section key=${r} class="group"><h2>${t}</h2><ul>${group(r).map((m) => html`<${Card} key=${m.id} m=${m} />`)}</ul></section>`)}
    <div class="cols even">${isParent() && html`<${Panel} title="Réglages"><form class="form" onSubmit=${(e) => { e.preventDefault(); act(() => api('PATCH', 'family', { name, zone }), 'Enregistré.'); }}><label class="f"><span>Nom de la famille</span><input required value=${name} onInput=${(e) => setName(e.target.value)} /></label><fieldset><legend>Zone de vacances scolaires</legend><${Seg} label="Zone" value=${zone} set=${setZone} options=${[['', 'Aucune'], ['A', 'Zone A'], ['B', 'Zone B'], ['C', 'Zone C']]} /></fieldset><div class="acts"><button class="btn main">Enregistrer</button></div></form><//>`}
      <div class="stack"><${Panel} title="Votre compte"><p class="soft">Connecté en tant que ${S.me.name}.${isParent() && !S.me.recovery ? ' Vous n’avez pas encore de code de secours en cas de mot de passe oublié.' : ''}</p><div class="row wrap" style="margin-top:12px"><button class="btn" onClick=${() => act(() => api('POST', 'logout')).then(loadState)}>Se déconnecter</button>${isParent() && html`<button class="btn" onClick=${newCode}>${S.me.recovery ? 'Changer le code de secours' : 'Créer un code de secours'}</button>`}</div><//>
      ${isParent() && html`<${Panel} title="Vos données"><p class="soft">Gardez une copie complète, ou déplacez HOMI vers une autre installation.</p><div class="row wrap" style="margin-top:12px"><button class="btn" onClick=${() => openDialog('Télécharger une sauvegarde', Backup)}>Télécharger une sauvegarde</button><button class="btn danger" onClick=${drop}>Supprimer la famille</button></div><//>`}</div></div>`;
}
