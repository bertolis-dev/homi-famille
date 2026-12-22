// Deux petits graphiques : des barres par mois, et l'évolution des notes.
import { html, useState } from '../vendor/preact.js';
import { cap, dec, fmt } from './store.js';
export function Bars({ data, format }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return html`<ul class="bars">${data.map((d) => html`<li key=${d.key} class=${d.on ? 'on' : ''}><button aria-pressed=${String(!!d.on)} aria-label=${`${d.full} : ${format(d.value)}`} onClick=${d.go}><span class="val">${d.value ? format(Math.round(d.value / 100) * 100) : '–'}</span><i style=${`height:${Math.max(2, (d.value / max) * 96)}px`} /><span class="small">${d.label}</span></button></li>`)}</ul>`;
}
// Points : chaque note sur 20. Ligne : la moyenne au fil des notes.
export function Trend({ grades }) {
  const [at, setAt] = useState(null), g = grades.filter((x) => x.value !== null && x.counts && x.coef > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (g.length < 3) return null;
  let sum = 0, c = 0; const W = 600, H = 170, L = 26, R = 10, T = 10, B = 24, x = (i) => L + (i / (g.length - 1)) * (W - L - R), y = (v) => T + (1 - v / 20) * (H - T - B);
  const pts = g.map((n, i) => { const v = (n.value / n.out) * 20; sum += v * n.coef; c += n.coef; return { n, v, m: sum / c, x: x(i) }; }), p = pts[at ?? pts.length - 1];
  const pickAt = (e) => { const b = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W; setAt(Math.max(0, Math.min(g.length - 1, Math.round(((px - L) / (W - L - R)) * (g.length - 1))))); };
  const key = (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); setAt((o) => Math.max(0, Math.min(g.length - 1, (o ?? g.length - 1) + s))); } };
  return html`<div class="trend"><p class="small" aria-live="polite"><b>${dec(Math.round(p.m * 10) / 10)}</b> de moyenne au ${fmt.short(p.n.date)}<span class="soft"> · ${p.n.subject}, ${p.n.text}/${p.n.out}</span></p>
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" tabindex="0" aria-label=${`Évolution de la moyenne sur ${g.length} notes, de ${dec(Math.round(pts[0].m * 10) / 10)} à ${dec(Math.round(pts[pts.length - 1].m * 10) / 10)}`} onPointerMove=${pickAt} onPointerDown=${pickAt} onPointerLeave=${() => setAt(null)} onKeyDown=${key}>
      ${[0, 10, 20].map((v) => html`<g key=${v}><line class="grid" x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} /><text x=${L - 7} y=${y(v) + 4} text-anchor="end">${v}</text></g>`)}
      <line class="grid at" x1=${p.x} x2=${p.x} y1=${T} y2=${H - B} />
      ${pts.map((q, i) => html`<circle key=${i} class="note" cx=${q.x} cy=${y(q.v)} r="4" />`)}<path class="line" d=${pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${y(q.m).toFixed(1)}`).join('')} /><circle class="dot" cx=${p.x} cy=${y(p.m)} r="5" />
      <text x=${L} y=${H - 6}>${cap(fmt.short(g[0].date))}</text><text x=${W - R} y=${H - 6} text-anchor="end">${cap(fmt.short(g[g.length - 1].date))}</text></svg>
    <div class="legend"><span><i />Moyenne</span><span><em />Chaque note</span></div></div>`;
}
