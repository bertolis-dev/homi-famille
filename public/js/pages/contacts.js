// Carnet d'adresses de la famille : on cherche, on appelle, et chacun a sa fiche.
import { html, useState } from '../../vendor/preact.js';
import { S, of, isParent, act, api, quick, toast } from '../store.js';
import { Seg, Head, Add, Empty, Panel, Icon, Who, addItem, editItem, useTab } from '../ui.js';
import { flat } from '../courses.js';
const num = (n) => n.replace(/[^\d+]/g, ''), first = (a, b) => !!b.favorite - !!a.favorite || a.title.localeCompare(b.title, 'fr');
const Badge = ({ c }) => { const w = c.title.replace(/^(dr|docteur|m\.|mme|mlle)\s+/i, '').split(/[\s-]+/).filter(Boolean), k = [...c.title].reduce((a, x) => a + x.codePointAt(0), 0) % 6; return html`<span class=${`face m${k}`} aria-hidden="true">${((w[0] || c.title)[0] + (w[1]?.[0] || '')).toUpperCase()}</span>`; };
const create = (type) => addItem('contact', { type: type || 'Autre' }, (r) => { if (r) location.hash = `#/contacts/${r.id}`; });
const text = (c) => [c.title, c.job, c.phone, c.phone2, c.email, c.address].filter(Boolean).join('\n');
async function share(c) {
  if (navigator.share) { try { await navigator.share({ title: c.title, text: text(c) }); } catch {} return; }
  try { await navigator.clipboard.writeText(text(c)); toast('Fiche copiée.'); } catch { toast('Ce navigateur ne permet pas le partage.'); }
}
function Card({ c }) {
  const go = [c.phone && ['call', 'Appeler', `tel:${num(c.phone)}`], c.phone && ['msg', 'Message', `sms:${num(c.phone)}`], c.email && ['mail', 'E-mail', `mailto:${c.email}`], c.address && ['pin', 'Itinéraire', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`]].filter(Boolean);
  const rows = [['Téléphone', c.phone && html`<a href=${`tel:${num(c.phone)}`}>${c.phone}</a>`], ['Autre téléphone', c.phone2 && html`<a href=${`tel:${num(c.phone2)}`}>${c.phone2}</a>`], ['E-mail', c.email && html`<a href=${`mailto:${c.email}`}>${c.email}</a>`], ['Adresse', c.address], ['Horaires', c.hours], ['Concerne', c.member && html`<${Who} id=${c.member} />`], ['Note', c.note && html`<span class="pre">${c.note}</span>`]].filter((r) => r[1]);
  return html`<a class="back" href="#/contacts"><${Icon} n="left" />Tous les contacts</a><div class="narrow stack"><section class="panel sheet"><div class="row"><${Badge} c=${c} /><div class="grow"><h1 class="name">${c.title}</h1><p class="soft">${[c.job, c.type !== 'Autre' && c.type !== c.job && c.type].filter(Boolean).join(' · ')}</p></div></div>
      ${go.length > 0 && html`<div class="reach">${go.map(([i, t, href]) => html`<a key=${t} href=${href} ...${i === 'pin' ? { target: '_blank', rel: 'noopener noreferrer' } : {}}><${Icon} n=${i} />${t}</a>`)}</div>`}
      ${rows.length ? html`<dl class="facts">${rows.map(([k, v]) => html`<div key=${k}><dt class="small soft">${k}</dt><dd>${v}</dd></div>`)}</dl>` : html`<${Empty}>${isParent() ? 'Complétez la fiche avec un numéro ou une adresse.' : 'Aucune coordonnée pour le moment.'}<//>`}
      <div class="row wrap">${isParent() && html`<button class="btn main" onClick=${() => editItem(c, (r) => { if (r === null) location.hash = '#/contacts'; })}>Modifier</button><button class="btn" aria-pressed=${String(!!c.favorite)} onClick=${() => quick(c, { favorite: !c.favorite }, (v) => api('PATCH', `items/${c.id}`, v))}><${Icon} n="star" />${c.favorite ? 'Retirer des favoris' : 'Mettre en favori'}</button>`}<button class="btn" onClick=${() => share(c)}>Partager</button></div></section></div>`;
}
export function Contacts({ id }) {
  const [q, setQ] = useState(''), [type, setType] = useTab('contacts', ''), all = of('contact').sort(first), c = id && all.find((x) => x.id === id);
  if (c) return html`<${Card} c=${c} />`;
  if (!all.length) return html`<${Head} title="Contacts" /><section class="panel"><${Empty} icon="contacts" title="Les bons numéros, pour toute la famille" action=${isParent() && html`<${Add} onClick=${() => create()}>Créer un contact<//>`}>${isParent() ? 'Médecin, école, plombier, voisins : une fiche par personne avec son métier, son numéro et son adresse.' : 'Un parent peut ajouter les contacts utiles ici.'}<//></section>`;
  const types = [...new Set(all.map((x) => x.type))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr')), on = types.includes(type) ? type : '', t = flat(q.trim()), dig = q.replace(/\D/g, '');
  const list = all.filter((x) => (!on || x.type === on) && (!t || flat([x.title, x.job, x.type, x.address, x.note].filter(Boolean).join(' ')).includes(t) || (dig.length > 1 && [x.phone, x.phone2].some((p) => p && p.replace(/\D/g, '').includes(dig)))));
  return html`<${Head} title="Contacts">${isParent() && html`<${Add} onClick=${() => create(on)}>Créer un contact<//>`}<//>
    <div class="stack"><input type="search" aria-label="Chercher un contact" placeholder="Nom, métier ou numéro" value=${q} onInput=${(e) => setQ(e.target.value)} />${types.length > 1 && html`<div><${Seg} label="Catégorie" value=${on} set=${setType} options=${[['', 'Tous'], ...types.map((x) => [x, x])]} /></div>`}
    <section class="panel">${list.length ? html`<ul class="list">${list.map((x) => html`<li key=${x.id}><a class="open row person" href=${`#/contacts/${x.id}`}><${Badge} c=${x} /><span class="grow"><b>${x.title}</b><span class="small soft">${[x.favorite && 'Favori', x.job || (x.type !== 'Autre' && x.type)].filter(Boolean).join(' · ')}</span></span></a>${x.phone && html`<a class="btn callme" href=${`tel:${num(x.phone)}`} aria-label=${`Appeler ${x.title}`}><${Icon} n="call" /><span class="num">${x.phone}</span></a>`}</li>`)}</ul>` : html`<${Empty}>Aucun contact ne correspond.<//>`}</section></div>`;
}
