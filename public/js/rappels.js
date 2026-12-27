// Rappel des poubelles en notification : chaque appareil l'active pour lui-même.
import { html, useEffect, useState } from '../vendor/preact.js';
import { S, act, api, bump } from './store.js';
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const now = async () => (can() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
const tell = (s) => { const j = s.toJSON(); return api('POST', 'rappels', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }); };
// À chaque ouverture, l'appareil déjà accepté confirme son inscription : elle suit la session en cours.
export async function keepReminders() { try { const s = Notification.permission === 'granted' && await now(); if (s) await tell(s); } catch {} }
export async function stopReminders() { try { const s = await now(); if (s) { await api('POST', 'rappels/retirer', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } } catch {} }
async function turnOn() {
  // La question du navigateur doit suivre l'appui immédiatement.
  if (await Notification.requestPermission() !== 'granted') throw new Error('Les notifications sont refusées. Autorisez-les pour HOMI dans les réglages de l’appareil.');
  const { key } = await api('GET', 'rappels'), reg = await navigator.serviceWorker.ready;
  await (await now())?.unsubscribe();
  const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) });
  try { await tell(s); } catch (e) { await s.unsubscribe(); throw e; }
}
export function Reminders() {
  const [on, setOn] = useState(null), [ready, setReady] = useState(true), [busy, setBusy] = useState(false);
  useEffect(() => { now().then((s) => setOn(!!s && Notification.permission === 'granted'), () => setOn(false)); api('GET', 'rappels').catch((e) => setReady(e.status !== 404)); }, [S.me?.id]);
  const run = (fn, msg, to) => async () => { setBusy(true); if (await act(fn, msg)) setOn(to); setBusy(false); bump(); };
  const text = !can() ? (apple() ? 'Sur iPhone et iPad, installez d’abord HOMI sur l’écran d’accueil, puis ouvrez-le depuis son icône.' : 'Ce navigateur ne permet pas les notifications.')
    : !ready ? 'Bientôt disponible : le serveur de HOMI doit être mis à jour.' : on ? 'Activé sur cet appareil : une notification la veille, vers 19 h.' : 'Une notification la veille, vers 19 h, même quand HOMI est fermé.';
  return html`<li><div class="grow"><b>Rappel des poubelles</b><p class="small soft">${text}</p></div>${can() && ready && on !== null && html`<span class="row wrap">${on && html`<button class="btn" disabled=${busy} onClick=${run(async () => { const s = await now(); await tell(s); await api('POST', 'rappels/essai', { endpoint: s.endpoint }); }, 'Notification envoyée.', true)}>Essayer</button>`}<button class=${`btn ${on ? '' : 'main'}`} disabled=${busy} onClick=${on ? run(stopReminders, 'Rappel arrêté sur cet appareil.', false) : run(turnOn, 'Rappel activé sur cet appareil.', true)}>${on ? 'Arrêter' : 'Activer'}</button></span>`}</li>`;
}
