import { html, useState } from '/vendor/preact.js';
import { S, act, api, isParent, fmt, openDialog, closeDialog, loadState } from '../store.js';
import { Head, Add, Panel, Face, Seg } from '../ui.js';
import { today, diffDays, nextAfter, addDays } from '../dates.js';
function MemberForm({ m }) {
  const [v, setV] = useState({ role: 'enfant', color: S.members.length % 6, ...m }), [err, setErr] = useState(''), [sure, setSure] = useState(false), on = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const save = async (e) => { e.preventDefault(); try { await api(m ? 'PATCH' : 'POST', m ? `members/${m.id}` : 'members', v); closeDialog(); } catch (x) { setErr(x.message); } };
  return html`<form class="form" onSubmit=${save}><label class="f half"><span>Prénom</span><input required value=${v.name || ''} onInput=${on('name')} /></label><label class="f half"><span>Date de naissance</span><input type="date" value=${v.birth || ''} onInput=${on('birth')} /></label>
    <fieldset><legend>Rôle</legend><div class="pick">${[['parent', 'Parent'], ['enfant', 'Enfant']].map(([k, t]) => html`<label key=${k}><input type="radio" name="role" checked=${v.role === k} onChange=${() => setV({ ...v, role: k })} />${t}</label>`)}</div><p class="small soft" style="margin-top:6px">Un enfant ne voit ni le budget, ni les documents, ni les notes et la santé des autres.</p></fieldset>
    <fieldset><legend>Couleur dans toute l’application</legend><div class="swatches">${['Bleu', 'Orange', 'Violet', 'Vert', 'Framboise', 'Olive'].map((n, i) => html`<label key=${i} class="m${i}"><input type="radio" name="color" aria-label=${n} checked=${v.color === i} onChange=${() => setV({ ...v, color: i })} /></label>`)}</div></fieldset>
    <label class="f half"><span>Identifiant (facultatif)</span><input autocapitalize="none" autocomplete="off" value=${v.login || ''} onInput=${on('login')} /></label><label class="f half"><span>${m?.hasLogin ? 'Nouveau mot de passe' : 'Mot de passe'}</span><input type="password" autocomplete="new-password" minlength="10" value=${v.password || ''} onInput=${on('password')} /></label><p class="small soft">Avec un identifiant, cette personne peut ouvrir HOMI sur son propre appareil. 10 caractères minimum.</p>
    ${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts">${m && m.id !== S.me.id && html`<button type="button" class="btn danger" onClick=${async () => { if (!sure) return setSure(true); if (await act(() => api('DELETE', `members/${m.id}`))) closeDialog(); }}>${sure ? 'Confirmer le retrait' : 'Retirer'}</button>`}<button class="btn main">Enregistrer</button></div></form>`;
}
function Backup() {
  const [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try {
    const r = await fetch('/api/backup', { method: 'POST', headers: { 'X-Homi': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: p }) });
    if (!r.ok) throw new Error((await r.json()).error);
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `homi-${today()}.homi`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); closeDialog();
  } catch (x) { setErr(x.message); setBusy(false); } };
  return html`<form class="form" onSubmit=${go}><p>Le fichier contient toute la famille, les documents et les accès scolaires. Il est protégé par le mot de passe choisi ici : sans lui, la sauvegarde est inutilisable.</p><label class="f"><span>Mot de passe de la sauvegarde (10 caractères minimum)</span><input type="password" required minlength="10" autocomplete="new-password" value=${p} onInput=${(e) => setP(e.target.value)} /></label>${err && html`<p class="bad" role="alert">${err}</p>`}<div class="acts"><button class="btn main" disabled=${busy}>${busy ? 'Préparation…' : 'Télécharger'}</button></div></form>`;
}
const edit = (m) => openDialog(m ? m.name : 'Ajouter un membre', () => html`<${MemberForm} m=${m} />`);
export function Family() {
  const [name, setName] = useState(S.family.name), [zone, setZone] = useState(S.family.zone || '');
  const age = (b) => { const n = nextAfter(b, 'yearly', addDays(today(), -1)), a = +n.slice(0, 4) - +b.slice(0, 4), d = diffDays(today(), n); return d === 0 ? `${a} ans aujourd’hui` : `${a - 1} ans${d < 31 ? `, ${a} dans ${d} jours` : ''}`; };
  return html`<${Head} title=${`Famille ${S.family.name}`}>${isParent() && html`<${Add} onClick=${() => edit()}>Ajouter un membre<//>`}<//>
    <div class="cols first"><${Panel} title="Membres"><ul class="list">${S.members.map((m) => html`<li key=${m.id}><${Face} m=${m} /><div class="grow"><b>${m.name}</b><div class="small soft">${[m.role === 'parent' ? 'Parent' : 'Enfant', m.birth && age(m.birth), !m.hasLogin && 'sans accès personnel'].filter(Boolean).join(' · ')}</div></div>${isParent() && html`<button class="btn" onClick=${() => edit(m)}>Modifier</button>`}</li>`)}</ul><//>
    <div class="stack">${isParent() && html`<${Panel} title="Réglages"><form class="form" onSubmit=${(e) => { e.preventDefault(); act(() => api('PATCH', 'family', { name, zone }), 'Enregistré.'); }}><label class="f"><span>Nom de la famille</span><input required value=${name} onInput=${(e) => setName(e.target.value)} /></label><fieldset><legend>Zone de vacances scolaires</legend><${Seg} label="Zone" value=${zone} set=${setZone} options=${[['', 'Aucune'], ['A', 'Zone A'], ['B', 'Zone B'], ['C', 'Zone C']]} /></fieldset><div class="acts"><button class="btn main">Enregistrer</button></div></form><//><${Panel} title="Sauvegarde"><p class="soft" style="margin-bottom:12px">Gardez une copie complète, ou déplacez HOMI vers une autre installation.</p><button class="btn" onClick=${() => openDialog('Télécharger une sauvegarde', Backup)}>Télécharger une sauvegarde</button><//>`}
      <${Panel} title="Votre session"><p class="soft" style="margin-bottom:12px">Connecté en tant que ${S.me.name}.</p><button class="btn" onClick=${() => act(() => api('POST', 'logout')).then(loadState)}>Se déconnecter</button><//></div></div>`;
}
