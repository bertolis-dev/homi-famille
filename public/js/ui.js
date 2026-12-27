import { html, useState, useEffect, useRef } from '../vendor/preact.js';
import { S, api, act, member, openDialog, closeDialog, of, rel, openFile, quick, toast } from './store.js';
import { KINDS, optionLabel } from './schema.js';
import { today } from './dates.js';
import { BIN, binFields, isBin } from './poubelles.js';
const P = {
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3', sos: 'M12 4l9 16H3zM12 10v4M12 17h.01', paper: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', phone: 'M8 3h8v18H8zM11 18h2', gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-5 0-5-4-3-4s3 4 3 4c0 0 1-4 3-4s2 4-3 4', chart: 'M4 19h16M5 15l5-5 3 3 6-7',
  car: 'M3 17v-5l2.500-5.500h13L21 12v5zM3 12h18M6 17v2M18 17v2M7 14.500h1M16 14.500h1', paw: 'M12 12c-3 0-5.500 3-5.500 5.500 0 2.500 3 2.500 5.500 1.500 2.500 1 5.500 1 5.500-1.500C17.500 15 15 12 12 12zM5 9.500v1.500M9.500 5v2M14.500 5v2M19 9.500v1.500',
  contacts: 'M6 3h13v18H6zM3.500 8h3M3.500 12h3M3.500 16h3M12.500 11.500a2 2 0 100-4 2 2 0 000 4zM9 16.500c0-2 1.500-3 3.500-3s3.500 1 3.500 3', call: 'M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', msg: 'M4 5h16v11H10l-5 4v-4H4z', pin: 'M12 21c5-5.500 7-8.500 7-11a7 7 0 10-14 0c0 2.500 2 5.500 7 11zM12 12.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM8 14.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z', out: 'M10 4H5v16h5M9 12h11M16 8l4 4-4 4',
  note: 'M5 4h14v10l-6 6H5zM13 20v-6h6M8 8h8M8 12h4', bell: 'M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4', star: 'M12 4l2.500 5 5.500.8-4 3.900 1 5.500-5-2.700-5 2.700 1-5.500-4-3.900 5.500-.8z',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', agenda: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', school: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6', tasks: 'M4 6l2 2 3-4M4 14l2 2 3-4M13 6h7M13 14h7M13 20h7', cart: 'M3 4h3l2 11h10l2-8H7M9 20h.01M17 20h.01',
  meal: 'M7 3v8M4 3v5a3 3 0 006 0V3M7 11v10M17 3c-2 1-3 4-3 8h3zM17 11v10', money: 'M3 7h18v12H3zM3 11h18M7 15h3', house: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h3M8 17h3', trip: 'M8 7V4h8v3M4 7h16v13H4zM9 7v13M15 7v13', family: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-4 3-6 7-6s7 2 7 6M16 4.5a3.5 3.5 0 010 6.5M18 14.5c2.500.8 4 2.500 4 5.500', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5', sync: 'M20 11a8 8 0 00-14-5L3 9M3 4v5h5M4 13a8 8 0 0014 5l3-3M21 20v-5h-5', more: 'M4 7h16M4 12h16M4 17h16', check: 'M5 12l5 5 9-10', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
};
export const optionName = optionLabel;
export const Icon = ({ n }) => html`<svg class=${`i i-${n}`} viewBox="0 0 24 24" aria-hidden="true"><path d=${P[n]} /></svg>`;
export const Who = ({ id, none }) => { const m = member(id); return m ? html`<span class="who m${m.color}">${m.name}</span>` : none ? html`<span class="who mx">${none}</span>` : null; };
export const Face = ({ m }) => html`<span class="face m${m.color}" aria-hidden="true">${m.name.slice(0, 2)}</span>`;
// Le logo est dessiné dans la page pour prendre la couleur choisie.
export const Logo = ({ size = 32 }) => html`<svg class="logo" viewBox="0 0 32 32" width=${size} height=${size} aria-hidden="true"><rect width="32" height="32" rx="7" style="fill:var(--btn)" /><path d="M9 7v18M23 7v18" stroke="#fff" stroke-width="4" /><path d="M9 19.5l7-6 7 6" fill="none" stroke="#c5d8ea" style="stroke:color-mix(in srgb,var(--btn) 30%,#fff)" stroke-width="4" stroke-linejoin="bevel" /></svg>`;
export const Swatches = ({ value, set }) => html`<div class="swatches">${['Bleu', 'Orange', 'Violet', 'Vert', 'Framboise', 'Olive'].map((n, i) => html`<label key=${i} class=${`m${i}`}><input type="radio" name="color" aria-label=${n} checked=${value === i} onChange=${() => set(i)} /></label>`)}</div>`;
// Avec une icône : grand message d'accueil d'une page encore vide.
export const Empty = ({ children, icon, title, action }) => icon ? html`<div class="blank"><${Icon} n=${icon} /><h2>${title}</h2><p class="soft">${children}</p>${action}</div>` : html`<p class="empty">${children}</p>`;
export const Seg = ({ value, set, options, label }) => html`<div class="seg" role="group" aria-label=${label}>${options.map(([v, t, c]) => html`<button key=${v} type="button" class=${c ? `dot ${c}` : ''} aria-pressed=${String(v === value)} onClick=${(e) => { set(v); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' }); }}>${t}</button>`)}</div>`;
export const Panel = ({ title, icon, action, children }) => html`<section class="panel"><header><h2>${icon && html`<${Icon} n=${icon} />`}${title}</h2>${action}</header>${children}</section>`;
const HERE = { agenda: 'agenda', ecole: 'school', taches: 'tasks', courses: 'cart', repas: 'meal', listes: 'list', budget: 'money', maison: 'house', contacts: 'contacts', voiture: 'car', animaux: 'paw', voyages: 'trip', famille: 'family', parametres: 'gear' };
export const Head = ({ title, step, unit, children }) => html`<div class="head"><${Icon} n=${HERE[location.hash.split('/')[1]] || 'home'} /><h1>${title}</h1>${step && html`<${Step} step=${step} unit=${unit} />`}${children && html`<div class="row acts">${children}</div>`}</div>`;
export const Step = ({ step, unit }) => html`<div class="step"><button class="icon" aria-label=${`${unit} : reculer`} onClick=${() => step(-1)}><${Icon} n="left" /></button><button class="icon" aria-label=${`${unit} : avancer`} onClick=${() => step(1)}><${Icon} n="right" /></button></div>`;
export const Add = ({ onClick, children = 'Ajouter' }) => html`<button class="btn main" onClick=${onClick}><${Icon} n="plus" /><span>${children}</span></button>`;

// Les téléphones anciens n'ont pas de fenêtre intégrée : on l'affiche alors par-dessus la page.
export const showBox = (el) => { if (!el || el.hasAttribute('open')) return; if (el.showModal) el.showModal(); else { el.classList.add('simple'); el.setAttribute('open', ''); } };
const hideBox = (el) => { if (!el?.hasAttribute('open')) return; if (el.close) el.close(); else el.removeAttribute('open'); };
export function Dialog() {
  const ref = useRef(), d = S.dialog;
  useEffect(() => { if (d) showBox(ref.current); else hideBox(ref.current); }, [d]);
  return html`<dialog ref=${ref} aria-labelledby="dt" onClose=${() => S.dialog && closeDialog()} onMouseDown=${(e) => e.target === ref.current && closeDialog()}>
    ${d && html`<header><h2 id="dt">${d.title}</h2><button class="icon" aria-label="Fermer" onClick=${closeDialog}><${Icon} n="close" /></button></header><${d.view} key=${d} />${S.toast && html`<div class="toast" role="status">${S.toast}</div>`}`}</dialog>`;
}
const cents = (s) => { const t = String(s).replace(/[\s\u202f\u00a0€]/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(+t * 100) : NaN; };
function Control({ f, v, set }) {
  const on = (e) => set(e.target.value);
  if (f.type === 'members') return html`<fieldset><legend>${f.label}</legend><div class="pick">${S.members.map((m) => html`<label key=${m.id}><input type="checkbox" checked=${(v || []).includes(m.id)} onChange=${(e) => set(e.target.checked ? [...(v || []), m.id] : (v || []).filter((x) => x !== m.id))} /><${Who} id=${m.id} /></label>`)}</div></fieldset>`;
  if (f.type === 'bool') return html`<label class="bool"><input type="checkbox" class="check" checked=${!!v} onChange=${(e) => set(e.target.checked)} />${f.label}</label>`;
  if (f.type === 'file') return html`<${FileInput} f=${f} v=${v} set=${set} />`;
  const opts = f.type === 'member' ? [...(f.required ? [] : [['', f.empty || 'Personne en particulier']]), ...S.members.map((m) => [m.id, m.name])] : f.type === 'ref' ? [['', 'Aucune'], ...of(f.kind).map((r) => [r.id, r.title])] : f.options;
  const input = opts ? html`<select value=${v ?? ''} onChange=${on}>${opts.map(([k, t]) => html`<option key=${k} value=${k} selected=${k === (v ?? '')}>${t}</option>`)}</select>`
    : f.type === 'long' ? html`<textarea value=${v ?? ''} onInput=${on} required=${f.required} />`
    : html`<input type=${{ date: 'date', time: 'time', tel: 'tel', email: 'email', number: 'number' }[f.type] || 'text'} inputmode=${f.type === 'money' ? 'decimal' : undefined} step=${f.type === 'number' ? 'any' : undefined} min=${f.type === 'number' ? 0 : undefined} value=${v ?? ''} onInput=${on} required=${f.required} />`;
  return html`<label class="f ${f.half ? 'half' : ''}"><span>${f.label}</span>${input}</label>`;
}
function FileInput({ f, v, set }) {
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setBusy(true); const r = await act(() => api('POST', 'files', file, { 'Content-Type': file.type, 'X-Nom': encodeURIComponent(file.name) })); setBusy(false);
    if (r) set(r.id); else e.target.value = '';
  };
  return html`<label class="f"><span>${f.label}</span><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange=${send} />${busy ? html`<span class="small soft">Envoi…</span>` : v ? html`<span class="small ok">Fichier joint</span>` : null}</label>`;
}
// Leur suppression efface aussi ce qu'ils contiennent : on ne propose pas de les remettre.
const WHOLE = ['trip', 'routine', 'list', 'vehicle', 'pet'];
export function ItemForm({ kind, item, preset, after, fields }) {
  const K = fields ? { fields } : KINDS[kind], start = {};
  for (const f of K.fields) { const v = item?.[f.key] ?? preset?.[f.key]; start[f.key] = v !== undefined ? (f.type === 'money' ? String(v / 100).replace('.', ',') : v) : f.type === 'select' ? f.options[0][0] : f.type === 'member' && f.required ? S.members[0]?.id : undefined; }
  const [v, setV] = useState(start), [err, setErr] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setErr(''); const b = item ? {} : { ...preset };
    for (const f of K.fields) { let x = v[f.key]; if (f.when && !f.when(v)) x = null; if (f.type === 'money' && x) { x = cents(x); if (Number.isNaN(x)) return setErr(`« ${f.label} » : écrivez un montant comme 12,50.`); } b[f.key] = x === undefined || x === '' ? null : x; }
    setBusy(true);
    try { const r = await (item ? api('PATCH', `items/${item.id}`, b) : api('POST', `items/${kind}`, b)); closeDialog(); after?.(r); } catch (x) { setErr(x.message); setBusy(false); }
  };
  const del = async () => { if (!sure && WHOLE.includes(kind)) return setSure(true); if (await act(() => api('DELETE', `items/${item.id}`))) { closeDialog(); after?.(null); toast('Supprimé.', WHOLE.includes(item.kind) ? null : { label: 'Annuler', run: () => act(() => api('POST', `items/${item.kind}`, item), 'C’est remis.') }); } };
  return html`<form class="form" onSubmit=${save}>${K.fields.filter((f) => (!f.when || f.when(v)) && (f.key !== 'private' || S.me.role === 'parent')).map((f) => html`<${Control} key=${f.key} f=${f} v=${v[f.key]} set=${(x) => setV((o) => ({ ...o, [f.key]: x }))} />`)}
    ${err && html`<p class="bad" role="alert">${err}</p>`}
    <div class="acts">${item && html`<button type="button" class="btn danger" onClick=${del}>${sure ? 'Confirmer la suppression' : 'Supprimer'}</button>`}<button class="btn main" disabled=${busy}>${item ? 'Enregistrer' : 'Ajouter'}</button></div></form>`;
}
export const canEdit = (kind) => KINDS[kind].write === 'all';
export const addItem = (kind, preset, after) => openDialog(`Ajouter ${KINDS[kind].name}`, () => html`<${ItemForm} kind=${kind} preset=${preset} after=${after} />`);
export const addBin = () => openDialog('Ajouter une collecte', () => html`<${ItemForm} kind="event" preset=${BIN} fields=${binFields} />`);
export const editItem = (item, after) => isBin(item) ? openDialog('Modifier une collecte', () => html`<${ItemForm} kind="event" item=${item} after=${after} fields=${binFields} />`) : canEdit(item.kind) ? openDialog(`Modifier ${KINDS[item.kind].name}`, () => html`<${ItemForm} kind=${item.kind} item=${item} after=${after} />`) : openDialog(item.title, () => html`<${Details} item=${item} />`);
export function Details({ item }) {
  const val = (f) => { const v = item[f.key]; if (v === undefined || v === '' || v === false || f.key === 'title') return null; if (f.type === 'member') return member(v)?.name; if (f.type === 'members') return v.map((m) => member(m)?.name).filter(Boolean).join(', '); if (f.type === 'date') return v.split('-').reverse().join('/'); if (f.type === 'money') return `${v / 100} €`; if (f.type === 'file') return html`<button type="button" class="link" onClick=${() => openFile(v)}>Ouvrir le fichier</button>`; if (f.type === 'ref') return S.items.find((i) => i.id === v)?.title; return f.options ? f.options.find((o) => o[0] === v)?.[1] : v === true ? 'Oui' : v; };
  return html`<dl class="stack">${KINDS[item.kind].fields.map((f) => { const x = val(f); return x ? html`<div key=${f.key}><dt class="small soft">${f.label}</dt><dd class="pre">${x}</dd></div>` : null; })}</dl>`;
}
export function TaskRow({ t, hideWho }) {
  const late = !t.done && t.due && t.due < today();
  return html`<li class=${t.done ? 'done' : ''}><input type="checkbox" class="check" checked=${!!t.done} aria-label=${`Fait : ${t.title}`} onChange=${() => { quick(t, { done: !t.done }, () => api('POST', `tasks/${t.id}/toggle`), t.done ? null : t.points ? `Fait. ${t.points} points gagnés.` : 'Fait.'); }} />
    <button class="open" onClick=${() => editItem(t)}><b>${t.title}</b><div class="row wrap small">${!hideWho && html`<${Who} id=${t.member} none="À qui peut" />`}${t.due && !t.done && html`<span class=${late ? 'bad' : 'soft'}>${rel(t.due)}</span>`}${t.points ? html`<span class="soft">${t.points} pts</span>` : null}</div></button>${t.priority && !t.done && html`<span class="tag bad">Prioritaire</span>`}</li>`;
}


export const useTab = (k, d) => { const key = `homi.${k}`; let i; try { i = sessionStorage.getItem(key); } catch {} const [v, s] = useState(i || d); return [v, (x) => { try { sessionStorage.setItem(key, x); } catch {} s(x); }]; };
