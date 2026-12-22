// Le paysage de HOMI : des crêtes dans la brume, d'une seule teinte. Il est calculé, donc toujours net et sans image à charger.
import { html } from '../vendor/preact.js';
export const phase = (h = new Date().getHours()) => (h < 6 || h >= 21 ? 'nuit' : h < 9 ? 'matin' : h < 18 ? 'jour' : 'soir');
const MIX = typeof CSS !== 'undefined' && CSS.supports?.('color', 'color-mix(in srgb,red,blue)');
// Sans mélange de couleurs (téléphone ancien), la crête est simplement plus ou moins transparente.
const tint = (p) => (MIX ? `stop-color:color-mix(in srgb,var(--r) ${p}%,var(--s))` : `stop-color:var(--r);stop-opacity:${p / 130}`);
const W = 1200, H = 300, FAR = [18, 30, 46, 64, 84], memo = new Map();
const dice = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Une crête : on coupe un segment en deux, encore et encore, en déplaçant chaque milieu de moins en moins.
function crest(rnd, y, amp, rough) {
  let l = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((v) => v * amp * 1.3), a = amp * 0.62;
  for (let k = 0; k < 5; k++, a *= rough) l = l.flatMap((v, i) => (i + 1 < l.length ? [v, (v + l[i + 1]) / 2 + (rnd() - 0.5) * a] : [v]));
  return `M0 ${H}${l.map((v, i) => `L${((i * W) / (l.length - 1)).toFixed(1)} ${(y + v).toFixed(1)}`).join('')}V${H}z`;
}
const KIND = { monts: [[104, 92, 0.52], [140, 84, 0.5], [178, 72, 0.48], [216, 58, 0.45], [256, 42, 0.42]], mer: [[128, 44, 0.46], [156, 30, 0.42], [184, 5, 0.4], [216, 6, 0.4], [252, 7, 0.4]] };
const build = (seed, kind) => { const key = seed + kind; if (!memo.has(key)) { const rnd = dice(seed); memo.set(key, KIND[kind].map((k) => crest(rnd, ...k))); } return memo.get(key); };
export function Ridge({ seed = 27, kind = 'monts', when = 'jour', tone = '' }) {
  const id = `c${seed}${kind}${when}`;
  return html`<svg class=${`ridge ${when} ${tone}`} viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
    <radialGradient id=${`${id}g`}><stop offset="0" class="glow" /><stop offset="1" class="glow out" /></radialGradient>
    ${FAR.map((p, i) => html`<linearGradient key=${i} id=${id + i} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style=${tint(p)} /><stop offset="1" style=${tint(Math.round(p * 0.45))} /></linearGradient>`)}</defs>
    <circle cx="850" cy="104" r="250" fill=${`url(#${id}g)`} />${build(seed, kind).map((d, i) => html`<path key=${i} d=${d} fill=${`url(#${id + i})`} />`)}</svg>`;
}
