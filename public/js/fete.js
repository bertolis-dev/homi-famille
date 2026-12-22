// Les anniversaires du jour : gâteau, bougies à souffler et confettis, une fois par jour et par appareil.
import { html, useEffect, useRef, useState } from '../vendor/preact.js';
import { S, bump, member, of, nextBirthday } from './store.js';
import { Icon, Who, addItem, showBox } from './ui.js';
import { today, iso } from './dates.js';
const KEY = 'homi-fete', calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const feted = () => S.members.filter((m) => { const n = m.birth && nextBirthday(m); return n && n.days === 0 && n.age > 0; });
const stamp = () => `${today()}:${S.me?.id}:${feted().map((m) => m.id).join()}`;
export const party = (on) => { S.party = on; if (on) try { localStorage.setItem(KEY, stamp()); } catch {} bump(); };
export const partyOnce = () => { if (!S.party && feted().length) { let seen; try { seen = localStorage.getItem(KEY); } catch {} if (seen !== stamp()) party(true); } };
export const names = (l) => l.map((m) => m.name).join(' et ').replace(/ et (?=.* et )/g, ', ');
const wishes = (m) => of('note').filter((n) => n.author !== m.id && n.created && iso(new Date(n.created)) === today() && n.title.toLowerCase().includes(m.name.toLowerCase()));
export const wish = (m) => addItem('note', { title: `Joyeux anniversaire ${m.name} !` });

function confetti(cv, n) {
  const css = getComputedStyle(document.documentElement), col = [0, 1, 2, 3, 4, 5].map((i) => css.getPropertyValue(`--m${i}`).trim()), g = cv.getContext('2d'), k = devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight; cv.width = W * k; cv.height = H * k; g.scale(k, k);
  // Deux gerbes partent des coins du bas, puis retombent en flottant.
  const bits = Array.from({ length: n }, (_, i) => { const left = i % 2, a = (left ? -1 : 1) * (0.25 + Math.random() * 0.6), v = (0.55 + Math.random() * 0.6) * Math.sqrt(H) * 0.62; return { x: left ? W : 0, y: H * 0.95, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, r: Math.random() * 6, s: 5 + Math.random() * 5, c: col[i % 6], w: 0.05 + Math.random() * 0.12, round: i % 5 === 0 }; });
  const draw = (b) => { g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; if (b.round) { g.beginPath(); g.arc(0, 0, b.s / 2, 0, 7); g.fill(); } else { g.scale(1, Math.cos(b.r * 2)); g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 1.6); } g.restore(); };
  // Appareil réglé sur « moins d'animations » : des confettis posés autour du gâteau, immobiles.
  if (calm()) { for (const b of bits) { const a = Math.random() * 6.3, d = 0.62 + Math.random() * 0.5; draw({ ...b, x: W / 2 + Math.cos(a) * d * W / 2, y: H / 2 + Math.sin(a) * d * H / 2 }); } return () => {}; }
  let id, last = performance.now();
  const step = (t) => {
    const d = Math.max(0, Math.min(3, (t - last) / 16.7)); last = t; g.clearRect(0, 0, W, H); let alive = false;
    for (const b of bits) { b.vy += 0.24 * d; b.vx *= 0.985 ** d; b.vy = Math.min(b.vy, 3.2); b.x += (b.vx + Math.sin(b.r) * 0.7) * d; b.y += b.vy * d; b.r += b.w * d; if (b.y < H + 20) alive = true;
      draw(b); }
    if (alive) id = requestAnimationFrame(step); else g.clearRect(0, 0, W, H);
  };
  id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
}
const Cake = ({ m, age, out }) => { const d = String(age).split(''), x0 = 120 - (d.length - 1) * 15; return html`<svg class=${`cake m${m.color} ${out ? 'out' : ''}`} viewBox="0 0 240 200" role="img" aria-label=${`Gâteau d’anniversaire, ${age} ans`}>
  <ellipse class="plate" cx="120" cy="182" rx="104" ry="10" /><path class="base" d="M34 124h172v52a6 6 0 01-6 6H40a6 6 0 01-6-6z" /><path class="cream" d=${`M34 120a6 6 0 016-6h160a6 6 0 016 6v14${[12, 17, 11, 16, 10, 18, 12, 15].map((h) => `c0 ${h}-21.5 ${h}-21.5 0`).join('')}z`} />
  <path class="top" d="M64 78h112v36H64z" /><path class="cream" d="M64 74a5 5 0 015-5h102a5 5 0 015 5v10c0 9-14 9-14 0 0 12-14 12-14 0 0 8-14 8-14 0 0 13-14 13-14 0 0 8-14 8-14 0 0 11-14 11-14 0 0 8-14 8-14 0 0 10-14 10-14 0z" />
  ${[56, 88, 120, 152, 184].map((x, i) => html`<circle key=${x} class=${`dotc m${(m.color + 1 + i) % 6}`} cx=${x} cy="160" r="5" />`)}
  ${d.map((c, i) => html`<g key=${i}><path class="wick" d=${`M${x0 + i * 30} 32v-8`} /><path class="flame" style=${`animation-delay:${i * -0.4}s`} d=${`M${x0 + i * 30} 4c6 8 7 11 7 14a7 7 0 01-14 0c0-3 1-6 7-14z`} /><path class="smoke" d=${`M${x0 + i * 30} 22c-5-6 5-9 0-16`} /><text x=${x0 + i * 30} y="68">${c}</text></g>`)}</svg>`; };
export function Party() {
  const ref = useRef(), cv = useRef(), stop = useRef(), [out, setOut] = useState(false), list = feted();
  useEffect(() => { if (!ref.current) return; showBox(ref.current); stop.current = confetti(cv.current, 90); return () => stop.current?.(); }, []);
  if (!list.length) return null;
  const mine = list.some((m) => m.id === S.me.id), blow = () => { setOut(true); stop.current?.(); stop.current = confetti(cv.current, 220); };
  const words = list.flatMap(wishes).slice(0, 3), others = list.filter((m) => m.id !== S.me.id);
  return html`<dialog ref=${ref} class="party" aria-labelledby="pt" onClose=${() => party(false)}><canvas ref=${cv} aria-hidden="true" /><div class="in">
    <button class="icon" aria-label="Fermer" onClick=${() => party(false)}><${Icon} n="close" /></button>
    <div class="cakes">${list.map((m) => html`<${Cake} key=${m.id} m=${m} age=${nextBirthday(m).age} out=${out} />`)}</div>
    <h2 id="pt">Joyeux anniversaire ${names(list)} !</h2>
    <p aria-live="polite">${out ? 'Bougies soufflées. Que ce vœu se réalise !' : mine ? 'Toute la famille vous souhaite une très belle journée. Faites un vœu.' : list.length > 1 ? 'Une double raison de faire la fête aujourd’hui.' : `${nextBirthday(list[0]).age} ans aujourd’hui : une belle occasion de se retrouver.`}</p>
    ${words.length > 0 && html`<ul>${words.map((n) => html`<li key=${n.id}><span class="pre">${n.title}</span><${Who} id=${n.author} /></li>`)}</ul>`}
    <div class="row wrap">${!out && html`<button class="btn main" onClick=${blow}>Souffler les bougies</button>`}${others.map((m) => html`<button key=${m.id} class="btn" onClick=${() => { party(false); wish(m); }}>Écrire un mot à ${m.name}</button>`)}</div></div></dialog>`;
}
// Le rappel sur l'accueil, toute la journée.
export const PartyBanner = () => { const l = feted(); return l.length ? html`<section class="fete"><span class="bougie" aria-hidden="true" /><div class="grow"><h2>${l.some((m) => m.id === S.me.id) ? 'C’est votre jour, joyeux anniversaire !' : `C’est l’anniversaire ${l.length > 1 || !/^[aeiouyhéèêàâîïôöûü]/i.test(l[0].name) ? 'de ' : 'd’'}${names(l)}`}</h2><p>${l.map((m) => `${m.name} a ${nextBirthday(m).age} an${nextBirthday(m).age > 1 ? 's' : ''}`).join(', ')} aujourd’hui.</p></div><button class="btn" onClick=${() => party(true)}>Voir le gâteau</button></section>` : null; };
