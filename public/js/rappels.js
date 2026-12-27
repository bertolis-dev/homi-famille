// Rappels en notification, poubelles et rendez-vous : chaque appareil choisit pour lui-même.
import { html, useEffect, useState } from '../vendor/preact.js';
import { S, act, api } from './store.js';
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const now = async () => (can() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
// Le choix de l'appareil. Avant la version 1.0006, seul le rappel des poubelles existait.
const KEY = 'homi-rappels', wants = () => { try { return { bins: true, agenda: false, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { bins: true, agenda: false }; } };
const keep = (w) => { try { if (w) localStorage.setItem(KEY, JSON.stringify(w)); else localStorage.removeItem(KEY); } catch {} };
const tell = (s, w = wants()) => { const j = s.toJSON(); return api('POST', 'rappels', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ...w }); };
// À chaque ouverture, l'appareil déjà accepté confirme son inscription : elle suit la session en cours.
export async function keepReminders() { try { const s = Notification.permission === 'granted' && await now(); if (s) await tell(s); } catch {} }
export async function stopReminders() { try { const s = await now(); if (s) { await api('POST', 'rappels/retirer', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } } catch {} keep(null); }
async function set(what, on) {
  // La question du navigateur doit suivre l'appui immédiatement.
  if (on && await Notification.requestPermission() !== 'granted') throw new Error('Les notifications sont refusées. Autorisez-les pour HOMI dans les réglages de l’appareil.');
  let s = await now(); const w = { ...(s ? wants() : { bins: false, agenda: false }), [what]: on };
  if (!w.bins && !w.agenda) return stopReminders();
  if (!s) {
    const { key } = await api('GET', 'rappels'), reg = await navigator.serviceWorker.ready;
    s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) });
    try { await tell(s, w); } catch (e) { await s.unsubscribe(); throw e; }
  } else await tell(s, w);
  keep(w);
}
const KINDS = { bins: ['Rappel des poubelles', 'Une notification la veille, vers 19 h'], agenda: ['Rappel des rendez-vous', 'Une notification dans l’heure qui précède, ou la veille vers 19 h si le rendez-vous n’a pas d’heure'] };
export function Reminders({ only }) {
  const [on, setOn] = useState(null), [ready, setReady] = useState(true), [busy, setBusy] = useState(false);
  const look = () => now().then((s) => setOn(s && Notification.permission === 'granted' ? wants() : {}), () => setOn({}));
  useEffect(() => { look(); api('GET', 'rappels').catch((e) => setReady(e.status !== 404)); }, [S.me?.id]);
  const run = (fn, msg) => async () => { setBusy(true); await act(fn, msg); await look(); setBusy(false); };
  const no = !can() ? (apple() ? 'Sur iPhone et iPad, installez d’abord HOMI sur l’écran d’accueil, puis ouvrez-le depuis son icône.' : 'Ce navigateur ne permet pas les notifications.') : !ready && 'Bientôt disponible : le serveur de HOMI doit être mis à jour.';
  const test = run(async () => { const s = await now(); await tell(s); await api('POST', 'rappels/essai', { endpoint: s.endpoint }); }, 'Notification envoyée.');
  return Object.entries(KINDS).filter(([k]) => !only || k === only).map(([k, [title, text]]) => html`<li key=${k}><div class="grow"><b>${title}</b><p class="small soft">${no || (on?.[k] ? `Activé sur cet appareil. ${text}.` : `${text}, même quand HOMI est fermé.`)}</p></div>${!no && on && html`<span class="row wrap">${on[k] && html`<button class="btn" disabled=${busy} onClick=${test}>Essayer</button>`}<button class=${`btn ${on[k] ? '' : 'main'}`} disabled=${busy} aria-label=${`${on[k] ? 'Arrêter' : 'Activer'} : ${title}`} onClick=${run(() => set(k, !on[k]), on[k] ? 'Rappel arrêté sur cet appareil.' : 'Rappel activé sur cet appareil.')}>${on[k] ? 'Arrêter' : 'Activer'}</button></span>`}</li>`);
}
