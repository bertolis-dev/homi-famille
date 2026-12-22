// Le rond de profil, en haut de chaque écran, et son menu.
import { html, useEffect, useRef, useState } from '../vendor/preact.js';
import { S, member, ageOf } from './store.js';
import { Icon, Face } from './ui.js';
import { roleName } from './pages/family.js';
import { logout } from './pages/settings.js';
export function Profile() {
  const [open, setOpen] = useState(false), box = useRef(), btn = useRef(), m = member(S.me.id);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false); }, key = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    addEventListener('pointerdown', out); addEventListener('focusin', out); addEventListener('keydown', key); addEventListener('hashchange', close);
    return () => { removeEventListener('pointerdown', out); removeEventListener('focusin', out); removeEventListener('keydown', key); removeEventListener('hashchange', close); };
  }, [open]);
  if (!m) return null;
  const close = () => setOpen(false);
  return html`<div class="profile" ref=${box}><button ref=${btn} class="avatar" aria-label=${`Profil de ${m.name}`} aria-expanded=${String(open)} aria-controls="profil" onClick=${() => setOpen(!open)}><${Face} m=${m} /></button>
    ${open && html`<div class="pop" id="profil"><div class="row"><${Face} m=${m} /><div class="grow"><b>${m.name}</b><p class="small soft">${roleName(m)}${m.birth ? `, ${ageOf(m.birth)}` : ''}</p></div></div>
      <a href="#/parametres" onClick=${close}><${Icon} n="gear" />Paramètres</a><a href="#/famille" onClick=${close}><${Icon} n="family" />Ma famille</a><button onClick=${logout}><${Icon} n="out" />Se déconnecter</button></div>`}</div>`;
}
