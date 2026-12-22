// Clair, sombre ou comme l'appareil. Chargé avant la page, pour qu'elle s'ouvre directement dans la bonne teinte.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { return localStorage.getItem('homi-theme') || 'clair'; } catch { return 'clair'; } };
  const apply = () => { const t = read(), d = t === 'sombre' || (t === 'auto' && dark.matches); document.documentElement.dataset.theme = d ? 'sombre' : 'clair'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#171d24' : '#f5f7f8'); };
  // La couleur choisie dans son profil, retenue ici pour s'afficher dès l'ouverture.
  const LOGO = ['#43698f', '#9a5a2b', '#6f5596', '#35735f', '#99496a', '#6f6729'];
  const tint = (c) => {
    document.documentElement.dataset.teinte = c;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${LOGO[c] || LOGO[0]}"/><path d="M9 7v18M23 7v18M9 19.5l7-6 7 6" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="bevel"/></svg>`;
    document.querySelector('link[rel=icon]')?.setAttribute('href', `data:image/svg+xml,${encodeURIComponent(svg)}`);
  };
  try { tint(localStorage.getItem('homi-teinte') || 0); } catch { tint(0); }
  window.homiTheme = { tint: (c) => { if (document.documentElement.dataset.teinte === String(c)) return; tint(c); try { localStorage.setItem('homi-teinte', c); } catch {} }, get: read, set: (t) => { try { localStorage.setItem('homi-theme', t); } catch {} apply(); } };
  dark.addEventListener('change', apply); apply();
})();
// Si HOMI ne démarre pas (fichiers de deux versions mélangés, coupure), on vide la mémoire des pages et on recommence une fois.
(() => {
  let ready = false; const KEY = 'homi-relance';
  const past = (v) => { try { if (v === undefined) return sessionStorage.getItem(KEY); if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { return '1'; } };
  window.homiReady = () => { ready = true; past(''); };
  const say = () => {
    const box = document.getElementById('app'); if (!box) { document.addEventListener('DOMContentLoaded', say); return; }
    if (box.children.length) return;
    box.innerHTML = '<main class="oops"><h1>HOMI ne s’ouvre pas</h1><p>Vérifiez votre connexion, puis réessayez. Si cela continue, mettez à jour le téléphone ou son navigateur.</p><p><button class="btn main" type="button">Réessayer</button></p></main>';
    box.querySelector('button').onclick = () => { past(''); location.reload(); };
  };
  let once = false;
  const repair = async () => {
    if (ready || once) return; once = true;
    if (past() || !navigator.onLine) return say();
    past('1');
    try { for (const k of await caches.keys()) if (k.startsWith('homi-')) await caches.delete(k); for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === new URL('./', location.href).href) await r.unregister(); } catch {}
    setTimeout(() => location.reload(), 1500);
  };
  addEventListener('error', (e) => { if (e.message || e.target?.tagName === 'SCRIPT') repair(); }, true);
})();
