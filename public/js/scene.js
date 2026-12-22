// La maison de la famille : une fenêtre allumée par personne, à sa couleur. Le ciel suit l'heure, la guirlande sort les jours de fête.
import { html } from '../vendor/preact.js';
export const phase = (h = new Date().getHours()) => (h < 6 || h >= 21 ? 'nuit' : h < 9 ? 'matin' : h < 18 ? 'jour' : 'soir');
const SPOTS = (n) => { const top = Math.min(4, n); return Array.from({ length: Math.min(8, n) }, (_, i) => (i < 4 ? [200 - (top - 1) * 18 + i * 36, 72] : [[138, 170, 230, 262][i - 4], 112])); };
export function Scene({ members = [], when = phase(), party }) {
  const spots = SPOTS(members.length || 4), Tree = (x, y, r) => html`<g><path d=${`M${x} ${y}v-${r * 1.6}`} class="trunk" /><circle cx=${x} cy=${y - r * 2} r=${r} class="tree" /></g>`;
  return html`<svg class=${`scene ${when}`} viewBox="0 0 360 170" aria-hidden="true">
    <circle class="astre" cx="318" cy=${{ matin: 74, jour: 34, soir: 86, nuit: 34 }[when]} r="15" />${when === 'nuit' && html`<g class="stars"><circle cx="40" cy="30" r="1.6" /><circle cx="86" cy="52" r="1.2" /><circle cx="262" cy="16" r="1.4" /><circle cx="346" cy="70" r="1.2" /><circle cx="112" cy="16" r="1.2" /></g>`}
    <path class="hill far" d="M-1600 172v-26q800-26 1600-12c60-30 120-26 180-8s120 14 180-10q700 8 1400 30v26z" />${Tree(42, 150, 15)}${Tree(76, 154, 10)}${Tree(322, 150, 13)}
    <path class="hill" d="M-1600 172v-10q800-14 1600-12c70-12 130-6 190-4s120-4 170 2q700 2 1400 14v10z" />
    <path class="roof" d="M246 28h14v28h-14z" /><path class="wall" d="M122 60h156v90H122z" /><path class="roof" d="M106 64l94-48 94 48z" />
    <path class="door" d="M190 150v-22a10 10 0 0120 0v22z" /><circle class="knob" cx="205" cy="138" r="1.5" />
    ${spots.map(([x, y], i) => { const m = members[i]; return html`<g key=${m?.id || i} class=${m ? `m${m.color}` : `m${i}`}><rect class="win" x=${x - 12} y=${y} width="24" height="27" rx="3" />${m ? html`<text x=${x} y=${y + 18}>${m.name[0].toUpperCase()}</text>` : html`<path class="bar" d=${`M${x} ${y}v27M${x - 12} ${y + 13}h24`} />`}</g>`; })}
    ${party && html`<g class="bunting">${[[42, 112, 106, 64], [294, 64, 330, 116]].map(([a, b, c, d]) => { const at = (t) => [a + (c - a) * t, b + (d - b) * t + 14 * 4 * t * (1 - t) / 2]; return html`<g key=${a}><path class="rope" d=${`M${a} ${b}Q${(a + c) / 2} ${(b + d) / 2 + 14} ${c} ${d}`} />${[0.14, 0.38, 0.62, 0.86].map((t, i) => { const [x, y] = at(t); return html`<path key=${i} class=${`flag m${(i + (a > 100 ? 4 : 0)) % 6}`} d=${`M${x - 5} ${y}h10l-5 10z`} />`; })}</g>`; })}</g>
      <g class="balloons">${[[84, 40, 4], [64, 58, 0], [346, 84, 1]].map(([x, y, c]) => html`<g key=${x} class=${`m${c}`}><path d=${`M${x} ${y + 15}q5 22 0 ${130 - y}`} /><ellipse cx=${x} cy=${y} rx="12" ry="15" /></g>`)}</g>`}
  </svg>`;
}
