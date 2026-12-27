// Fiches de contact reçues par un lien « #/contacts/nouveaux/<données> ». Ce qui suit le # reste dans l'appareil :
// rien n'est envoyé au site, et rien n'est enregistré avant l'accord de la personne.
import { KINDS } from './schema.js';
const KEYS = KINDS.contact.fields.filter((f) => !['member', 'members', 'file'].includes(f.type));
// Itinéraire dans Waze : l'application si elle est installée, sinon son site.
export const waze = (address) => `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
// Ce que la fiche reçue apporte à un contact déjà noté : seulement les champs encore vides.
export const missingIn = (c, x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'title' && !c[k]));
export const toLink = (list) => `#/contacts/nouveaux/${encodeURIComponent(JSON.stringify(list))}`;
export function fromLink(hash) {
  try {
    const l = JSON.parse(decodeURIComponent(hash.split('/')[3]));
    return (Array.isArray(l) ? l : []).slice(0, 20).map((x) => Object.fromEntries(KEYS.filter((f) => (f.type === 'bool' ? x?.[f.key] === true : typeof x?.[f.key] === 'string' && x[f.key].trim())).map((f) => [f.key, x[f.key]]))).filter((x) => x.title);
  } catch { return []; }
}
