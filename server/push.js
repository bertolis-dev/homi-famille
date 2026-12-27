// Notifications sur les appareils, selon la norme Web Push : message chiffré pour l'appareil (RFC 8291),
// demande signée par ce serveur (RFC 8292). Le service du navigateur transporte le message sans pouvoir le lire.
import crypto from 'node:crypto';
const { subtle } = globalThis.crypto, b64 = (b) => Buffer.from(b).toString('base64url'), raw = (s) => Buffer.from(String(s || ''), 'base64url');
const mac = (k, ...d) => { const h = crypto.createHmac('sha256', k); for (const x of d) h.update(x); return h.digest(); };
const ONE = Buffer.from([1]), SITE = 'https://bertolis-dev.github.io/homi-famille/';
// L'adresse vient de l'appareil : seuls les services des navigateurs sont acceptés, jamais une autre machine.
const HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
export function device(b) {
  let u; try { u = new URL(b.endpoint); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !HOSTS.test(u.hostname) || u.href.length > 1000) return null;
  const p = raw(b.p256dh), a = raw(b.auth);
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return null;
  try { const e = crypto.createECDH('prime256v1'); e.generateKeys(); e.computeSecret(p); } catch { return null; }
  return { endpoint: u.href, p256dh: b64(p), auth: b64(a) };
}
export function encrypt(text, to, salt = crypto.randomBytes(16), secret) {
  const e = crypto.createECDH('prime256v1'); if (secret) e.setPrivateKey(secret); else e.generateKeys();
  const mine = Buffer.from(e.getPublicKey()), theirs = raw(to.p256dh);
  const ikm = mac(mac(raw(to.auth), e.computeSecret(theirs)), 'WebPush: info\0', theirs, mine, ONE), prk = mac(salt, ikm);
  const c = crypto.createCipheriv('aes-128-gcm', mac(prk, 'Content-Encoding: aes128gcm\0', ONE).subarray(0, 16), mac(prk, 'Content-Encoding: nonce\0', ONE).subarray(0, 12));
  const size = Buffer.alloc(5); size.writeUInt32BE(4096); size[4] = mine.length;
  return Buffer.concat([salt, size, mine, c.update(text), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}
// La clé de signature découle de la clé du serveur : rien de plus à créer ni à garder.
export function pusher(store, call = (...a) => fetch(...a)) {
  const e = crypto.createECDH('prime256v1'), d = raw(store.sign('notifications')); e.setPrivateKey(d);
  const pub = Buffer.from(e.getPublicKey()); let key;
  async function token(aud) {
    key ??= await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const t = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE }))}`;
    return `${t}.${b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(t)))}`;
  }
  return {
    key: b64(pub),
    // Rend « ok », « parti » (l'appareil n'accepte plus rien) ou « erreur » (à retenter).
    async send(to, message, ttl = 4 * 3600) {
      try {
        const r = await call(to.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: encrypt(JSON.stringify(message), to),
          headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high', Authorization: `vapid t=${await token(new URL(to.endpoint).origin)}, k=${b64(pub)}` } });
        await r.body?.cancel();
        if (r.ok) return 'ok';
        if (r.status === 404 || r.status === 410) return 'parti';
        console.error('[notifications]', r.status);
      } catch (x) { console.error('[notifications]', x.name); }
      return 'erreur';
    },
  };
}
