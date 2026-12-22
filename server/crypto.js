import crypto from 'node:crypto';
export const newId = () => crypto.randomBytes(9).toString('base64url');
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
// Chiffrement des accès scolaires et des documents (AES-256-GCM : iv 12, étiquette 16, contenu).
export function sealer(secret) {
  const key = crypto.createHash('sha256').update(secret).digest();
  const seal = (buf) => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  };
  const open = (buf) => {
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  };
  return {
    seal, open, sign: (s) => crypto.createHmac('sha256', key).update(s).digest('base64url'),
    sealJson: (o) => seal(Buffer.from(JSON.stringify(o))).toString('base64'),
    openJson: (s) => JSON.parse(open(Buffer.from(s, 'base64')).toString()),
  };
}
export const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(String(a)), 'hex'), Buffer.from(sha(String(b)), 'hex'));
