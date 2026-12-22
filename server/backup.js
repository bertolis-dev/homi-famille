// Sauvegarde complète en un fichier, chiffrée par le mot de passe choisi au téléchargement.
// Format : « HOMI1 » + sel (16) + iv (12) + base SQLite chiffrée AES-256-GCM + étiquette (16).
// La base embarque les fichiers joints et la clé d'origine, pour pouvoir la reprendre sur une autre installation.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { newId } from './db.js';
import { Refus } from './items.js';
const MAGIC = Buffer.from('HOMI1'), HEAD = MAGIC.length + 28, scrypt = promisify(crypto.scrypt);
const derive = (p, salt) => scrypt(p, salt, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });
// Les sessions ne sont pas reprises : chacun se reconnecte.
const TABLES = ['family', 'members', 'items', 'files', 'school_accounts', 'students', 'homework_done', 'news'];

export async function writeBackup(store, password, res) {
  const tmp = join(store.dir, `tmp-${newId()}`);
  try {
    store.db.prepare('VACUUM INTO ?').run(tmp);
    const b = new DatabaseSync(tmp);
    try {
      b.exec('DELETE FROM sessions; CREATE TABLE sauvegarde_fichiers(id TEXT PRIMARY KEY, contenu BLOB); CREATE TABLE sauvegarde_cle(cle BLOB)');
      b.prepare('INSERT INTO sauvegarde_cle VALUES(?)').run(store.key);
      const add = b.prepare('INSERT INTO sauvegarde_fichiers VALUES(?,?)');
      for (const f of b.prepare('SELECT id FROM files').all()) { const c = await readFile(join(store.dir, 'fichiers', f.id)).catch(() => null); if (c) add.run(f.id, c); }
    } finally { b.close(); }
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await derive(password, salt), iv);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="homi-${new Date().toISOString().slice(0, 10)}.homi"` });
    res.write(Buffer.concat([MAGIC, salt, iv]));
    await pipeline(createReadStream(tmp), c, res, { end: false });
    res.end(c.getAuthTag());
  } finally { await rm(tmp, { force: true }); }
}
export async function restoreBackup(store, password, stream, max) {
  const up = join(store.dir, `tmp-${newId()}`), plainDb = `${up}-base`;
  try {
    let n = 0;
    await pipeline(stream, async function* (src) { for await (const c of src) { n += c.length; if (n > max) throw new Refus(413, 'Cette sauvegarde est trop volumineuse.'); yield c; } }, createWriteStream(up));
    const { size } = await stat(up), bad = () => new Refus(400, 'Sauvegarde illisible, ou mot de passe incorrect.');
    if (size < HEAD + 17) throw bad();
    const h = await open(up), head = Buffer.alloc(HEAD), tag = Buffer.alloc(16);
    try { await h.read(head, 0, HEAD, 0); await h.read(tag, 0, 16, size - 16); } finally { await h.close(); }
    if (!head.subarray(0, 5).equals(MAGIC)) throw bad();
    const d = crypto.createDecipheriv('aes-256-gcm', await derive(password, head.subarray(5, 21)), head.subarray(21)); d.setAuthTag(tag);
    try { await pipeline(createReadStream(up, { start: HEAD, end: size - 17 }), d, createWriteStream(plainDb)); } catch { throw bad(); }
    const b = new DatabaseSync(plainDb);
    try {
      const old = Buffer.from(b.prepare('SELECT cle FROM sauvegarde_cle').get().cle);
      // Tout ce qui était chiffré avec l'ancienne clé l'est à nouveau avec celle d'ici.
      for (const f of b.prepare('SELECT id FROM sauvegarde_fichiers').all()) {
        if (!/^[\w-]+$/.test(f.id)) continue;
        await writeFile(join(store.dir, 'fichiers', f.id), store.seal(store.open(Buffer.from(b.prepare('SELECT contenu FROM sauvegarde_fichiers WHERE id=?').get(f.id).contenu), old)));
      }
      const secrets = b.prepare('SELECT id, secret FROM school_accounts').all().map((a) => [store.seal(store.open(Buffer.from(a.secret, 'base64'), old)).toString('base64'), a.id]);
      store.tx(() => {
        if (store.get('SELECT 1 FROM family')) throw new Refus(403, 'La famille existe déjà.');
        for (const t of TABLES) {
          const cols = store.db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name), have = new Set(b.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)), use = cols.filter((c) => have.has(c));
          const add = store.db.prepare(`INSERT INTO ${t}(${use.join()}) VALUES(${use.map(() => '?').join()})`);
          for (const row of b.prepare(`SELECT ${use.join()} FROM ${t}`).iterate()) add.run(...use.map((c) => row[c]));
        }
        for (const s of secrets) store.run('UPDATE school_accounts SET secret=? WHERE id=?', ...s);
      });
    } finally { b.close(); }
  } finally { await Promise.all([up, plainDb].map((f) => rm(f, { force: true }))); }
}
