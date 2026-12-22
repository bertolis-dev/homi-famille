import { html, useState } from '../../vendor/preact.js';
import { S, act, api, isParent, fmt, openDialog, closeDialog, ageOf, nextBirthday } from '../store.js';
import { Head, Add, Face, Swatches } from '../ui.js';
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
    <fieldset><legend>Couleur dans toute l’application</legend><${Swatches} value=${v.color} set=${(color) => put({ color })} /></fieldset>
    <label class="bool"><input type="checkbox" class="check" checked=${access} disabled=${m?.id === S.me.id} onChange=${(e) => setAccess(e.target.checked)} />Peut ouvrir HOMI sur son propre appareil</label>
    ${access && html`<label class="f half"><span>Identifiant</span><input required autocapitalize="none" autocomplete="off" value=${v.login || ''} onInput=${on('login')} /></label><label class="f half"><span>${m?.hasLogin ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe (10 caractères minimum)'}</span><input type="password" required=${!m?.hasLogin} autocomplete="new-password" minlength="10" value=${v.password || ''} onInput=${on('password')} /></label>`}
    ${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts">${m && m.id !== S.me.id && html`<button type="button" class="btn danger" onClick=${async () => { if (!sure) return setSure(true); if (await act(() => api('DELETE', `members/${m.id}`))) closeDialog(); }}>${sure ? 'Confirmer le retrait' : 'Retirer'}</button>`}<button class="btn main">${ok}</button></div></form>`;
}
const Person = ({ kind }) => html`<svg class="person" viewBox="0 0 48 48" aria-hidden="true">${kind === 'parent' ? html`<circle cx="24" cy="15" r="8" /><path d="M8 44c0-11 7-17 16-17s16 6 16 17z" />` : html`<circle cx="24" cy="22" r="7" /><path d="M12 44c0-8 5-12 12-12s12 4 12 12z" /><path class="cap" d="M16 20c1-8 15-8 16 0h5v2H16z" />`}</svg>`;
export const edit = (m) => openDialog(m ? m.name : 'Ajouter un membre', () => html`<${MemberForm} m=${m} />`);
function Card({ m }) {
  const b = m.birth && nextBirthday(m), when = b && (b.days === 0 ? `${b.age} ans aujourd’hui !` : b.days === 1 ? `${b.age} ans demain` : b.days < 60 ? `${b.age} ans dans ${b.days} jours` : `Anniversaire le ${fmt.full(m.birth).replace(/ \d{4}$/, '')}`);
  return html`<li class=${`person-card m${m.color}`}><${Face} m=${m} /><div class="grow"><b>${m.name}</b><p>${m.birth ? ageOf(m.birth) : 'Date de naissance à compléter'}</p>${when && html`<p class="small soft">${when}</p>`}${!m.hasLogin && html`<p class="small soft">Sans accès personnel</p>`}</div>${isParent() && html`<button class="btn" aria-label=${`Modifier ${m.name}`} onClick=${() => edit(m)}>Modifier</button>`}</li>`;
}
export function Family() {
  const group = (r) => S.members.filter((m) => m.role === r);
  return html`<${Head} title=${`Famille ${S.family.name}`}>${isParent() && html`<${Add} onClick=${() => edit()}>Ajouter un membre<//>`}<//>
    ${[['parent', 'Parents'], ['enfant', 'Enfants']].map(([r, t]) => group(r).length > 0 && html`<section key=${r} class="group"><h2>${t}</h2><ul>${group(r).map((m) => html`<${Card} key=${m.id} m=${m} />`)}</ul></section>`)}
    ${isParent() && html`<p class="soft">Le nom de la famille, les vacances scolaires et la sauvegarde sont dans les <a href="#/parametres">Paramètres</a>.</p>`}`;
}
