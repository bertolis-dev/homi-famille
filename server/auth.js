import crypto from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(crypto.scrypt);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const LIFE = 90 * 864e5;

export async function hashPassword(p) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(p, salt, 64)).toString('hex')}`;
}
export async function checkPassword(p, stored) {
  // Même coût que le compte existe ou non.
  const [s, h] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(h, 'hex')) && !!stored;
}
export function startSession(store, member) {
  const token = crypto.randomBytes(32).toString('base64url');
  store.run('DELETE FROM sessions WHERE expires<?', Date.now());
  store.run('INSERT INTO sessions VALUES(?,?,?)', sha(token), member, Date.now() + LIFE);
  return token;
}
export const tokenOf = (req) => /(?:^|;\s*)homi=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
export const sessionMember = (store, req) => {
  const t = tokenOf(req);
  return t && store.get('SELECT m.* FROM sessions s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.expires>?', sha(t), Date.now());
};
export const endSession = (store, req) => { const t = tokenOf(req); if (t) store.run('DELETE FROM sessions WHERE hash=?', sha(t)); };
export const cookie = (token, secure) => `homi=${token || ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? LIFE / 1000 : 0}${secure ? '; Secure' : ''}`;

// Essais ratés par quart d'heure : 10 par adresse, 60 par identifiant (assez haut pour
// qu'un inconnu ne puisse pas empêcher un parent de se connecter).
const tries = new Map();
export const limiter = {
  blocked: (k) => { const t = tries.get(k); return t && t.until > Date.now() && t.n >= (k.startsWith('id:') ? 60 : 10); },
  fail: (k) => { const t = tries.get(k); if (t && t.until > Date.now()) t.n++; else { if (tries.size > 5000) for (const [x, v] of tries) if (v.until < Date.now()) tries.delete(x); tries.set(k, { n: 1, until: Date.now() + 9e5 }); } },
  clear: (k) => tries.delete(k),
};
