// Voiture et animaux : une fiche, ce qui est à prévoir, un carnet daté et ce que cela coûte.
import { html, useState } from '../../vendor/preact.js';
import { S, of, isParent, rel, cap, fmt, money, dec, ageOf, act, api, openFile, openDialog, closeDialog } from '../store.js';
import { Seg, Head, Add, Empty, Panel, Icon, addItem, editItem, useTab } from '../ui.js';
import { today, addDays, addMonths, diffDays } from '../dates.js';
const nb = (n) => n.toLocaleString('fr-FR'), two = (v) => ['Moto', 'Scooter'].includes(v.type);
const CAR = { kind: 'vehicle', log: 'carlog', title: 'Voiture', icon: 'car',
  hello: 'Votre voiture, suivie sans y penser', text: 'Contrôle technique, révision, assurance, pneus, pleins et factures : HOMI garde le carnet et prévient à temps.',
  due: (v) => v.type === 'Vélo' ? [['service', 'Révision', 12]] : [['inspection', 'Contrôle technique', two(v) ? 36 : 24], ['service', 'Révision', 12], ['insurance', 'Assurance', 12]],
  quick: ['Plein', 'Révision', 'Pneus', 'Réparation'],
  info: (v) => [['Énergie', v.fuel], ['Mise en circulation', v.first && fmt.full(v.first)], ['Pneus', v.tyres], ['Pression', v.pressure], ['Garage', v.garage, v.garagePhone], ['Assurance', v.insurer, v.insurerPhone]] };
const PET = { kind: 'pet', log: 'petlog', title: 'Animaux', icon: 'paw',
  hello: 'Qui partage votre maison ?', text: 'Vaccins, vermifuge, antiparasitaire, poids, vétérinaire et alimentation : tout le suivi de vos compagnons, avec les rappels.',
  due: () => [['vaccine', 'Vaccin', 12], ['deworm', 'Vermifuge', 3], ['parasite', 'Antiparasitaire', 1]],
  quick: ['Visite vétérinaire', 'Vaccin', 'Poids', 'Traitement'],
  info: (p) => [['Race', p.breed], ['Naissance', p.birth && `${fmt.full(p.birth)} (${ageOf(p.birth)})`], ['Alimentation', p.food], ['Vétérinaire', p.vet, p.vetPhone], ['Assurance', p.insurer], ['N° de puce', p.chip]] };
const soon = (d) => { const n = diffDays(today(), d); return n > 1 ? `dans ${n} jours` : rel(d); };
const Call = ({ n }) => html`<a href=${`tel:${n.replace(/[^\d+]/g, '')}`}>${n}</a>`;
function Km({ v }) {
  const [km, setKm] = useState(v.km ?? '');
  return html`<form class="form" onSubmit=${async (e) => { e.preventDefault(); if (await act(() => api('PATCH', `items/${v.id}`, { km: Number(km) }), 'Kilométrage à jour.')) closeDialog(); }}><label class="f"><span>Kilométrage au compteur</span><input type="number" inputmode="numeric" min="0" step="1" required value=${km} onInput=${(e) => setKm(e.target.value)} /></label><div class="acts"><button class="btn main">Enregistrer</button></div></form>`;
}
// Entre deux pleins : tout ce qui a été remis dans le réservoir depuis le premier, divisé par la distance.
export function consumption(logs) {
  const l = logs.filter((x) => x.type === 'Plein' && x.km && x.liters).sort((a, b) => a.km - b.km), dist = l.length > 1 ? l[l.length - 1].km - l[0].km : 0;
  return dist > 0 ? (l.slice(1).reduce((a, x) => a + x.liters, 0) / dist) * 100 : null;
}
function Page({ C }) {
  const all = of(C.kind), [id, setId] = useTab(C.kind, ''), [only, setOnly] = useState(''), [more, setMore] = useState(false), x = all.find((i) => i.id === id) || all[0], mine = isParent();
  const create = () => addItem(C.kind, undefined, (r) => r && setId(r.id));
  if (!x) return html`<${Head} title=${C.title} /><section class="panel"><${Empty} icon=${C.icon} title=${C.hello} action=${mine && html`<${Add} onClick=${create}>${C.kind === 'pet' ? 'Ajouter un animal' : 'Ajouter un véhicule'}<//>`}>${mine ? C.text : 'Un parent peut ajouter la fiche ici.'}<//></section>`;
  const logs = of(C.log).filter((l) => l[C.kind] === x.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created)), now = today();
  const note = (type, next) => addItem(C.log, { [C.kind]: x.id, type, date: now, budget: type !== 'Assurance', ...(C.kind === 'vehicle' && x.km && { km: x.km }), ...(next && { next }) });
  const dues = C.due(x).map(([key, name, months]) => ({ key, name, months, date: x[key] })), known = new Set(dues.map((d) => d.name)), seen = new Set();
  // Les autres rappels viennent de la dernière ligne du carnet de chaque type.
  for (const l of logs) if (!known.has(l.type) && l.type !== 'Vidange' && !seen.has(l.type)) { seen.add(l.type); if (l.next) dues.push({ key: l.id, name: l.title || l.type, type: l.type, date: l.next }); }
  dues.sort((a, b) => ((a.date || '9') < (b.date || '9') ? -1 : 1));
  const left = x.serviceKm && x.km ? x.serviceKm - x.km : null, year = logs.filter((l) => l.amount && l.date > addMonths(now, -12) && l.date <= now), total = year.reduce((a, l) => a + l.amount, 0);
  const types = [...new Set(logs.map((l) => l.type))], costs = [...new Set(year.map((l) => l.type))].map((t) => ({ t, v: year.filter((l) => l.type === t).reduce((a, l) => a + l.amount, 0) })).sort((a, b) => b.v - a.v);
  const list = logs.filter((l) => !types.includes(only) || l.type === only), shown = more ? list : list.slice(0, 10), conso = consumption(logs), kg = logs.filter((l) => l.weight), info = C.info(x).filter((i) => i[1] || i[2]);
  return html`<${Head} title=${C.title}>${mine && html`<${Add} onClick=${create}>${C.kind === 'pet' ? 'Un animal' : 'Un véhicule'}<//>`}<//>
    ${all.length > 1 && html`<div class="tools"><${Seg} label=${C.title} value=${x.id} set=${(v) => { setId(v); setOnly(''); setMore(false); }} options=${all.map((i) => [i.id, i.title])} /></div>`}
    <section class="panel sheet"><div class="row between wrap"><div class="grow"><h2>${x.title}</h2><p class="soft">${[x.type, x.plate?.replace(/-/g, '\u2011'), x.birth && C.kind === 'pet' && ageOf(x.birth)].filter(Boolean).join(' · ')}</p></div>${mine && html`<button class="btn" onClick=${() => editItem(x)}>Modifier la fiche</button>`}</div>
      ${C.kind === 'vehicle' ? html`<div class="row between wrap"><p class="big num">${x.km ? nb(x.km) : '—'}<small> km</small></p>${mine && html`<button class="btn" onClick=${() => openDialog('Mettre à jour le compteur', () => html`<${Km} v=${x} />`)}>Mettre à jour</button>`}</div>${conso !== null && html`<p class="soft">Consommation moyenne : ${dec(Math.round(conso * 10) / 10)} L aux 100 km</p>`}`
        : kg.length > 0 && html`<div><p class="big num">${dec(kg[0].weight)}<small> kg</small></p><p class="small soft">Pesé le ${fmt.full(kg[0].date)}${kg[1] ? `, ${kg[0].weight === kg[1].weight ? 'stable' : `${kg[0].weight > kg[1].weight ? '+' : '−'}${dec(Math.abs(kg[0].weight - kg[1].weight))} kg`} depuis le ${fmt.full(kg[1].date)}` : ''}</p></div>`}
      ${mine && html`<div class="chips" role="group" aria-label="Noter au carnet">${C.quick.map((q) => html`<button key=${q} type="button" onClick=${() => note(q)}><${Icon} n="plus" />${q}</button>`)}</div>`}</section>
    <div class="cols"><div class="stack"><${Panel} icon="agenda" title="À prévoir"><ul class="list">
        ${left !== null && html`<li><div class="grow"><b>Révision au compteur</b><div class="small soft">À ${nb(x.serviceKm)} km</div></div><span class="tag ${left <= 0 ? 'bad' : left <= 1000 ? 'sun' : ''}">${left > 0 ? `Dans ${nb(left)} km` : 'À faire'}</span></li>`}
        ${dues.map((d) => html`<li key=${d.key}><div class="grow"><b>${d.name}</b><div class="small ${d.date && d.date < now ? 'bad' : 'soft'}">${d.date ? `${cap(fmt.full(d.date))}${d.date <= addDays(now, 59) ? `, ${soon(d.date)}` : ''}` : 'Date à indiquer'}</div></div>${mine && (d.date ? html`<button class="btn" aria-label=${`${d.name} : c’est fait`} onClick=${() => note(d.type || d.name, d.months && addMonths(d.key === 'insurance' ? d.date : now, d.months))}>Fait</button>` : html`<button class="btn" aria-label=${`Indiquer la date : ${d.name}`} onClick=${() => editItem(x)}>Indiquer</button>`)}</li>`)}</ul><//>
      ${mine && html`<${Panel} icon="list" title=${C.kind === 'pet' ? 'Carnet de suivi' : 'Carnet d’entretien'} action=${html`<button class="link" onClick=${() => note(C.quick[0])}>Ajouter</button>`}>${types.length > 1 && html`<div style="margin-bottom:8px"><${Seg} label="Type" value=${types.includes(only) ? only : ''} set=${setOnly} options=${[['', 'Tout'], ...types.map((t) => [t, t])]} /></div>`}
        ${list.length ? html`<ul class="list">${shown.map((l) => html`<li key=${l.id}><button class="open" onClick=${() => editItem(l)}><b>${l.title || l.type}</b><div class="small soft">${[fmt.full(l.date), l.title && l.type, l.km && `${nb(l.km)} km`, l.liters && `${dec(l.liters)} L`, l.weight && `${dec(l.weight)} kg`, l.where].filter(Boolean).join(' · ')}</div></button>${l.file && html`<button class="btn" onClick=${() => openFile(l.file)}>Ouvrir</button>`}${l.amount && html`<span class="num">${money(l.amount)}</span>`}</li>`)}</ul>${list.length > shown.length && html`<button class="link" onClick=${() => setMore(true)}>Voir les ${list.length} lignes</button>`}` : html`<${Empty}>Notez ici chaque passage, avec la facture si vous voulez la garder.<//>`}<//>`}</div>
    <div class="stack">${mine && html`<${Panel} icon="money" title="Frais sur douze mois">${total ? html`<p class="big num">${money(total)}</p><ul class="list" style="margin-top:8px">${costs.map((c) => html`<li key=${c.t} style="display:block"><div class="row between"><b>${c.t}</b><span class="num">${money(c.v)}</span></div><div class="meter" style="margin-top:8px"><i style=${`width:${(c.v / total) * 100}%`} /></div></li>`)}</ul>` : html`<${Empty}>Le total se calcule à partir des montants notés au carnet.<//>`}<//>`}
      <${Panel} icon="paper" title="Infos utiles">${info.length || x.note || x.file ? html`<dl class="facts">${info.map(([k, v, tel]) => html`<div key=${k}><dt class="small soft">${k}</dt><dd>${v}${v && tel && ' · '}${tel && html`<${Call} n=${tel} />`}</dd></div>`)}${x.note && html`<div><dt class="small soft">Note</dt><dd class="pre">${x.note}</dd></div>`}</dl>${x.file && html`<button class="btn" style="margin-top:12px" onClick=${() => openFile(x.file)}>${C.kind === 'pet' ? 'Ouvrir le carnet de santé' : 'Ouvrir la carte grise'}</button>`}` : html`<${Empty}>${C.kind === 'pet' ? 'Vétérinaire, alimentation, numéro de puce : complétez la fiche.' : 'Garage, assurance, pneus : complétez la fiche.'}<//>`}<//></div></div>`;
}
export const Cars = () => html`<${Page} C=${CAR} />`;
export const Pets = () => html`<${Page} C=${PET} />`;
