// Le paysage d'une carte de voyage, toujours le même pour une même destination : crêtes, ou côte si le nom évoque la mer.
import { html } from '../vendor/preact.js';
import { flat } from './courses.js';
import { Ridge } from './scene.js';
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function Land({ t }) {
  const s = flat(t), sea = /\b(mer|plage|ile|iles|cote|biarritz|nice|bretagne|corse|marseille|rochelle|arcachon|ocean|espagne|grece|portugal|italie|baule|malo|cannes|royan)\b/.test(s);
  return html`<${Ridge} seed=${hash(s)} kind=${sea ? 'mer' : 'monts'} tone=${`ton${hash(s) % 3}`} />`;
}
