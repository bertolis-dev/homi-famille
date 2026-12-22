import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { nameChild } from '../server/school/pronote.js';

// Pronote lit la demande dans cet ordre : déchiffrer, décompresser, puis texte en hexadécimal.
const md5 = (b) => crypto.createHash('md5').update(b).digest(), aesKey = '\u00e9clé-de-séance', aesIV = '\u00ff0123456789abcde';
const box = (way, b) => { const c = crypto[way]('aes-128-cbc', md5(Buffer.from(aesKey, 'latin1')), md5(Buffer.from(aesIV, 'latin1'))); return Buffer.concat([c.update(b), c.final()]); };
for (const skipEncryption of [true, false]) for (const skipCompression of [true, false]) test(`Pronote parent : l’enfant est précisé (chiffré ${!skipEncryption}, compressé ${!skipCompression})`, () => {
  const session = { information: { skipEncryption, skipCompression, aesKey, aesIV }, userResource: { id: '46#abc', kind: 4 } };
  const write = (o) => { let d = JSON.stringify(o); if (!skipCompression) d = deflateRawSync(Buffer.from(Buffer.from(d).toString('hex'))); if (!skipEncryption) return box('createCipheriv', Buffer.from(d)).toString('hex'); return skipCompression ? o : d.toString('hex'); };
  const read = (v) => { if (typeof v === 'object') return v; let b = Buffer.from(v, 'hex'); if (!skipEncryption) b = box('createDecipheriv', b); if (!skipCompression) b = Buffer.from(inflateRawSync(b).toString(), 'hex'); return JSON.parse(b.toString()); };
  const out = JSON.parse(nameChild(JSON.stringify({ session: 1, no: 'x', id: 'DernieresNotes', dataSec: write({ Signature: { onglet: 198 }, data: { nom: 'Élève' } }) }), session));
  assert.deepEqual(read(out.dataSec), { Signature: { onglet: 198, membre: { N: '46#abc', G: 4 } }, data: { nom: 'Élève' } }); assert.equal(out.no, 'x');
  const plain = JSON.stringify({ dataSec: write({ data: 1 }) }); assert.equal(nameChild(plain, session), plain, 'une demande sans onglet reste telle quelle');
});
