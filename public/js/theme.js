// Clair, sombre ou comme l'appareil. Chargé avant la page, pour qu'elle s'ouvre directement dans la bonne teinte.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { return localStorage.getItem('homi-theme') || 'clair'; } catch { return 'clair'; } };
  const apply = () => { const t = read(), d = t === 'sombre' || (t === 'auto' && dark.matches); document.documentElement.dataset.theme = d ? 'sombre' : 'clair'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#171d24' : '#f5f7f8'); };
  window.homiTheme = { get: read, set: (t) => { try { localStorage.setItem('homi-theme', t); } catch {} apply(); } };
  dark.addEventListener('change', apply); apply();
})();
