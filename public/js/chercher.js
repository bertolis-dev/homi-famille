// Une seule barre pour tout : elle cherche ce qui existe et comprend ce qu'on veut ajouter.
import { html, useState } from '../vendor/preact.js';
import { S, act, api, cap, closeDialog, fmt, isParent, member, money, openDialog, of } from './store.js';
import { Icon, addItem, editItem, optionName } from './ui.js';
import { parsePhrase, toItems } from './phrase.js';
import { flat } from './courses.js';
import { today } from './dates.js';
const WHERE = { event: 'Agenda', task: 'Tâches', shopping: 'Courses', recipe: 'Recettes', meal: 'Repas', paper: 'Documents', health: 'Santé', contact: 'Contacts', expense: 'Dépenses', bill: 'Dépenses régulières', vehicle: 'Voiture', pet: 'Animaux', carlog: 'Voiture', petlog: 'Animaux', stock: 'Stocks', trip: 'Voyages', note: 'Mots', list: 'Listes', entry: 'Listes' };
const PAGES = [['agenda', 'Agenda', 'agenda'], ['ecole', 'École', 'school', 'notes devoirs emploi du temps absences'], ['taches', 'Tâches', 'tasks', 'routine recompenses points'], ['courses', 'Courses', 'cart', 'liste de courses habituels'], ['repas', 'Repas', 'meal', 'menus recettes'], ['listes', 'Listes', 'list', 'cadeaux idees'], ['budget', 'Budget', 'money', 'depenses argent de poche'], ['maison', 'Maison', 'house', 'documents sante stocks echeances'], ['contacts', 'Contacts', 'contacts', 'telephone numero adresse repertoire metier'], ['voiture', 'Voiture', 'car', 'vehicules moto entretien garage revision controle technique assurance pneus plein essence'], ['animaux', 'Animaux', 'paw', 'chien chat veterinaire vaccin vermifuge'], ['maison/urgences', 'Fiche urgences', 'sos', 'urgence samu pompiers allergies'], ['voyages', 'Voyages', 'trip', 'valise'], ['famille', 'Famille', 'family', 'membres'], ['parametres', 'Paramètres', 'gear', 'mode sombre mot de passe sauvegarde couleur zone telephone installer']];
const TYPES = [['event', 'Rendez-vous', 'agenda'], ['task', 'Tâche', 'tasks'], ['shopping', 'Course', 'cart'], ['expense', 'Dépense', 'money'], ['note', 'Mot', 'note']];
const allowed = (k) => isParent() || ['event', 'shopping', 'note'].includes(k);
const ADD = [['event', 'Rendez-vous', 'agenda', () => ({ date: today() })], ['task', 'Tâche', 'tasks', () => ({ due: today() })], ['shopping', 'Course', 'cart'], ['meal', 'Repas', 'meal', () => ({ date: today(), slot: 'Soir' })], ['expense', 'Dépense', 'money', () => ({ date: today(), by: S.me.id })], ['note', 'Mot', 'note'], ['paper', 'Document', 'paper'], ['contact', 'Contact', 'contacts', () => ({ type: 'Autre' })], ['trip', 'Voyage', 'trip']];
const names = (ids) => ids.map((i) => member(i)?.name).filter(Boolean).join(', ');
export function Command() {
  const [q, setQ] = useState(''), [pick, setPick] = useState(null), [busy, setBusy] = useState(false), t = flat(q.trim());
  const hits = t.length < 2 ? [] : S.items.filter((i) => WHERE[i.kind] && [i.title, i.note, i.place, i.job, i.address, i.type, i.ingredients].some((x) => flat(String(x || '')).includes(t))).slice(0, 12);
  const pages = t.length < 3 ? [] : PAGES.filter((p) => flat(`${p[1]} ${p[3] || ''}`).split(' ').some((w) => w.startsWith(t)) || flat(p[1]).startsWith(t)).slice(0, 3);
  const p = t.length > 1 && parsePhrase(q, S.members, today()), kind = p && (pick && allowed(pick) ? pick : allowed(p.kind) ? p.kind : 'event'), items = p ? toItems(p, kind, S.me.id, today()) : [], one = items[0];
  const clear = p && (p.date || p.time || p.amount || pick || p.kind === 'task');
  const go = (h) => { closeDialog(); location.hash = `#/${h}`; };
  const save = async (e) => {
    e?.preventDefault(); if (!one || (e && !clear && (hits.length || pages.length))) return;
    setBusy(true); const ok = await act(async () => { for (const x of items) await api('POST', `items/${kind}`, x); }, kind === 'shopping' && items.length > 1 ? `${items.length} articles ajoutés aux courses.` : `${TYPES.find((x) => x[0] === kind)[1]} : c’est ajouté.`); setBusy(false);
    if (ok) closeDialog();
  };
  const line = one && (kind === 'shopping' ? items.map((x) => [x.qty, x.title].filter(Boolean).join(' ')).join(', ') : [one.title, one.amount && money(one.amount), (one.date || one.due) && kind !== 'expense' && cap(fmt.long(one.date || one.due)), one.time && (one.endTime ? `${one.time} – ${one.endTime}` : one.time), one.repeat && one.repeat !== 'none' && optionName(kind, 'repeat', one.repeat).toLowerCase(), names(kind === 'event' ? one.members : kind === 'task' ? [one.member] : kind === 'expense' ? [one.by] : [])].filter(Boolean).join(' · '));
  return html`<form class="stack" onSubmit=${save}><input type="search" autofocus autocomplete="off" enterkeyhint="done" aria-label="Rechercher ou ajouter" placeholder="Dentiste Jules mardi 14h30" value=${q} onInput=${(e) => { setQ(e.target.value); setPick(null); }} />
    ${one && html`<div class="guess"><p class="small soft">Ajouter</p><p><b>${line}</b></p><div class="chips" role="group" aria-label="Type">${TYPES.filter(([k]) => allowed(k)).map(([k, l, i]) => html`<button key=${k} type="button" aria-pressed=${String(k === kind)} onClick=${() => setPick(k)}><${Icon} n=${i} />${l}</button>`)}</div>
      <div class="row wrap"><button type="button" class="btn main" disabled=${busy} onClick=${() => save()}><${Icon} n="plus" />Ajouter</button><button type="button" class="btn" onClick=${() => addItem(kind, one)}>Préciser</button></div></div>`}
    ${p && !one && kind === 'expense' && html`<p class="soft">Indiquez aussi un montant, par exemple « 12,50 € ${p.title || 'boulangerie'} ».</p>`}
    ${(hits.length > 0 || pages.length > 0) && html`<div><h3 class="soft small">Déjà dans HOMI</h3><ul class="list">${pages.map((x) => html`<li key=${x[0]}><button type="button" class="open row" onClick=${() => go(x[0])}><${Icon} n=${x[2]} /><b>${x[1]}</b></button></li>`)}${hits.map((i) => html`<li key=${i.id}><button type="button" class="open" onClick=${() => (i.kind === 'trip' ? go(`voyages/${i.id}`) : i.kind === 'list' || i.kind === 'entry' ? go('listes') : i.kind === 'contact' ? go(`contacts/${i.id}`) : i.kind === 'vehicle' ? go('voiture') : i.kind === 'pet' ? go('animaux') : editItem(i))}><b>${i.title || i.type}</b></button><span class="small soft">${WHERE[i.kind]}</span></li>`)}</ul></div>`}
    ${t.length < 2 && html`<div class="tiles">${ADD.filter(([k]) => allowed(k) || k === 'meal').map(([k, l, i, pre]) => html`<button key=${k} type="button" onClick=${() => addItem(k, pre?.())}><${Icon} n=${i} />${l}</button>`)}</div>
      <p class="small soft">Écrivez comme vous parlez : « judo Jules tous les mercredis 17h », « acheter lait, œufs », « 24 € cinéma ».</p>`}</form>`;
}
export const command = () => openDialog('Rechercher ou ajouter', Command);
