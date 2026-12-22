// Sauvegarde complète en un fichier, chiffrée par le mot de passe choisi au téléchargement.
// Format : « HOMI2 » + sel (16) + iv (12) + blocs chiffrés AES-256-GCM + étiquette (16).
// Un bloc : longueur (4) + en-tête JSON, suivi des octets du document si l'en-tête en annonce un.
// Identique sur l'ordinateur et en ligne : elle sert aussi à passer de l'un à l'autre.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Refus } from './items.js';
import { TABLES } from './schema.js';
const MAGIC = Buffer.from('HOMI2'), HEAD = MAGIC.length + 28, scrypt = promisify(crypto.scrypt);
const derive = (p, salt) => scrypt(p, salt, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });
// Les sessions ne sont pas reprises : chacun se reconnecte.
const KEPT = ['family', 'members', 'items', 'files', 'school_accounts', 'students', 'homework_done', 'news'];
const columns = (t) => TABLES[t].replace(/PRIMARY KEY\(.*/, '').split(', ').map((c) => c.split(' ')[0]).filter((c) => c && c !== 'busy_until' && !(t === 'news' && c === 'id'));

const block = (head) => { const b = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
export async function* writeBackup(store, password) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await derive(password, salt), iv);
  yield Buffer.concat([MAGIC, salt, iv]);
  yield c.update(block({ homi: 2 }));
  const all = await store.tx(async (t) => { const o = {}; for (const k of KEPT) o[k] = await t.all(`SELECT ${columns(k).join()} FROM ${k}${k === 'news' ? ' ORDER BY id' : ''}`); return o; });
  for (const a of all.school_accounts) a.secret = store.openJson(a.secret);
  for (const t of KEPT) yield c.update(block({ table: t, rows: all[t] }));
  for (const f of all.files) {
    const body = await store.getFile(f.id);
    if (body) { yield c.update(block({ file: f.id, size: body.length })); if (body.length) yield c.update(body); }
  }
  yield c.update(block({ end: true }));
  c.final(); yield c.getAuthTag();
}
export async function restoreBackup(store, password, stream, max) {
  const bad = () => new Refus(400, 'Sauvegarde illisible, ou mot de passe incorrect.');
  const it = stream[Symbol.asyncIterator](), written = [];
  let have = [], size = 0, total = 0, over = false;
  const pull = async () => { const { value, done } = await it.next(); if (done) { over = true; return; } total += value.length; if (total > max) throw new Refus(413, 'Cette sauvegarde est trop volumineuse.'); have.push(Buffer.from(value)); size += value.length; };
  const cut = (n) => { const all = Buffer.concat(have); have = [all.subarray(n)]; size -= n; return all.subarray(0, n); };
  while (size < HEAD && !over) await pull();
  if (size < HEAD) throw bad();
  const head = cut(HEAD);
  if (!head.subarray(0, 5).equals(MAGIC)) throw bad();
  const d = crypto.createDecipheriv('aes-256-gcm', await derive(password, head.subarray(5, 21)), head.subarray(21));
  // Les 16 derniers octets sont l'étiquette d'authenticité : on ne les déchiffre pas.
  const take = async (n) => { while (size < n + 16 && !over) await pull(); if (size < n + 16) throw bad(); return d.update(cut(n)); };
  const next = async () => { const n = (await take(4)).readUInt32BE(); if (n > 64 * 1024 * 1024) throw bad(); try { return JSON.parse((await take(n)).toString()); } catch (e) { throw e instanceof Refus ? e : bad(); } };
  if ((await next()).homi !== 2) throw bad();
  try {
    await store.tx(async (t) => {
      if (await t.get('SELECT 1 FROM family')) throw new Refus(403, 'La famille existe déjà.');
      for (;;) {
        const b = await next();
        if (b.end) break;
        if (b.file) { if (!/^[\w-]+$/.test(b.file) || b.size > 2e7) throw bad(); written.push(b.file); await store.putFile(b.file, b.size ? await take(b.size) : Buffer.alloc(0), t); continue; }
        if (!KEPT.includes(b.table)) throw bad();
        for (const row of b.rows) {
          if (b.table === 'school_accounts') row.secret = store.sealJson(row.secret);
          const cols = columns(b.table);
          await t.run(`INSERT INTO ${b.table}(${cols.join()}) VALUES(${cols.map(() => '?').join()})`, ...cols.map((c) => row[c]));
        }
      }
      while (!over) await pull();
      if (size !== 16) throw bad();
      d.setAuthTag(Buffer.concat(have)); try { d.final(); } catch { throw bad(); }
    });
  } catch (e) { for (const id of written) await store.delFile(id); throw e; }
}
