import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { sha } from './crypto.js';
const scrypt = promisify(crypto.scrypt), LIFE = 90 * 864e5, QUARTER = 9e5;

export async function hashPassword(p) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(p, salt, 64)).toString('hex')}`;
}
export async function checkPassword(p, stored) {
  // Même coût que le compte existe ou non.
  const [s, h] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(h, 'hex')) && !!stored;
}
export async function startSession(store, member) {
  const token = crypto.randomBytes(32).toString('base64url');
  await store.run('DELETE FROM sessions WHERE expires<?', Date.now());
  await store.run('INSERT INTO sessions(hash,member,expires) VALUES(?,?,?)', sha(token), member, Date.now() + LIFE);
  return token;
}
// Cookie sur l'ordinateur ; en-tête en ligne, où les pages et le serveur ont deux adresses différentes.
export const tokenOf = (req) => req.headers.get('x-homi-session') || /(?:^|;\s*)homi=([\w-]+)/.exec(req.headers.get('cookie') || '')?.[1];
export const sessionMember = async (store, req) => {
  const t = tokenOf(req);
  return t ? store.get('SELECT m.* FROM sessions s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.expires>?', sha(t), Date.now()) : undefined;
};
export const endSession = async (store, req) => { const t = tokenOf(req); if (t) await store.run('DELETE FROM sessions WHERE hash=?', sha(t)); };
// Après un changement de mot de passe, les autres appareils doivent se reconnecter.
export const endOthers = (store, req, member) => store.run('DELETE FROM sessions WHERE member=? AND hash<>?', member, sha(tokenOf(req)));
export const cookie = (token) => `homi=${token || ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? LIFE / 1000 : 0}`;

// Code de secours donné à l'inscription : il remplace un mot de passe oublié, sans dépendre d'un courriel.
export const newRecovery = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('')).join('-'); };
export const recoveryHash = (c) => sha(`secours:${String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`);

// Compteurs d'essais, remis à zéro après `window` (un quart d'heure sauf indication).
export const limiter = (store) => ({
  async over(k, max) { const t = await store.get('SELECT n, until FROM tries WHERE k=?', sha(k)); return !!t && t.until > Date.now() && t.n >= max; },
  async count(k, window = QUARTER) {
    const now = Date.now();
    await store.run('DELETE FROM tries WHERE until<?', now);
    await store.run('INSERT INTO tries(k,n,until) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=tries.n+1', sha(k), now + window);
  },
  clear: (k) => store.run('DELETE FROM tries WHERE k=?', sha(k)),
});
