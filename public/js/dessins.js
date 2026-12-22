// Petites illustrations des cartes : un plat ou un paysage, choisi d'après le nom.
import { html } from '../vendor/preact.js';
import { flat } from './courses.js';
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function Dish({ t }) {
  const s = flat(t), c = hash(s) % 6, bowl = /soupe|curry|lentille|riz|chili|puree|risotto/.test(s), flatDish = /pizza|quiche|tarte|omelette|crepe|gateau/.test(s);
  return html`<svg class=${`art-i m${c}`} viewBox="0 0 240 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="back" x="-400" width="1040" height="96" /><path class="table" d="M-400 74h1040v22H-400z" />
    ${bowl ? html`<path class="plate" d="M82 48h76c0 24-14 34-26 34h-24c-12 0-26-10-26-34z" /><ellipse class="food" cx="120" cy="48" rx="38" ry="8" /><path class="steam" d="M106 34c-5-6 5-9 0-16M121 32c-5-6 5-9 0-16M136 34c-5-6 5-9 0-16" />`
      : flatDish ? html`<ellipse class="plate" cx="120" cy="68" rx="58" ry="17" /><ellipse class="crust" cx="120" cy="62" rx="46" ry="13" /><ellipse class="food" cx="120" cy="60" rx="38" ry="9" /><path class="cut" d="M120 60L92 53M120 60l34-5M120 60l4 9" />`
      : html`<ellipse class="plate" cx="120" cy="72" rx="60" ry="14" /><path class="food" d="M84 68a36 32 0 0172 0z" /><path class="crust" d="M78 66h84v5H78z" /><circle class="crust" cx="120" cy="34" r="4" />`}</svg>`;
}
export function Land({ t }) {
  const s = flat(t), sea = /mer|plage|ile|cote|biarritz|nice|bretagne|corse|marseille|rochelle|arcachon|ocean|espagne|grece|portugal|italie|baule|malo|cannes|royan/.test(s), town = /paris|lyon|londres|rome|berlin|madrid|lille|bruxelles|amsterdam|new york|vienne|prague|bordeaux|toulouse|disney/.test(s);
  return html`<svg class="art-i land" viewBox="0 0 340 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="air" x="-300" width="940" height="110" /><circle class="sun" cx="272" cy="30" r="14" />
    ${sea ? html`<path class="water" d="M-300 62h940v48h-940z" /><path class="wave" d="M20 76q10-6 20 0t20 0M240 82q10-6 20 0t20 0M130 72q10-6 20 0t20 0" /><path class="sail" d="M176 22v36h-30zM182 30v28h20z" /><path class="hull" d="M140 62h70l-10 12h-50z" /><path class="sand" d="M-300 110V96q200-10 400 2t540 0v12z" />`
      : town ? html`<path class="far" d="M30 110V58h26V40h22v70zM230 110V50h28v14h30v46z" /><path class="near" d="M84 110V66h30V46l14-14 14 14v64zM150 110V60h34v50zM192 110V72h36v38z" /><path class="lit" d="M94 76h6v8h-6zM122 58h6v8h-6zM122 76h6v8h-6zM160 70h6v8h-6zM172 70h6v8h-6zM160 88h6v8h-6zM202 82h6v8h-6zM214 82h6v8h-6z" /><path class="grass" d="M-300 110v-8h940v8z" />`
      : html`<path class="far" d="M-40 110L70 24l58 50 44-34 90 70z" /><path class="snow" d="M70 24L47 42l12 4 10-6 9 7 14-4z" /><path class="near" d="M60 110l100-54 60 34 60-26 140 46z" /><path class="water" d="M-300 96q300-8 640 0h300v14h-940z" /><path class="tree" d="M34 96l12-26 12 26zM56 98l9-20 9 20zM300 96l11-24 11 24z" />`}</svg>`;
}
