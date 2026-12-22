// Sauvegarde complète en un fichier, chiffrée par le mot de passe choisi au téléchargement.
// Format : « HOMI2 » + sel (16) + iv (12) + blocs chiffrés AES-256-GCM + étiquette (16).
// Un bloc : longueur (4) + en-tête JSON, suivi des octets du document si l'en-tête en annonce un.
// Identique sur l'ordinateur et en ligne : elle sert aussi à passer de l'un à l'autre.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Refus } from './items.js';
import { TABLES } from './schema.js';
import { newId } from './crypto.js';
import { scoped } from './scope.js';
const MAGIC = Buffer.from('HOMI2'), HEAD = MAGIC.length + 28, scrypt = promisify(crypto.scrypt);
const derive = (p, salt) => scrypt(p, salt, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });
// Les sessions ne sont pas reprises : chacun se reconnecte.
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const KEPT = ['families', 'members', 'items', 'files', 'school_accounts', 'students', 'homework_done', 'news'];
const columns = (t) => TABLES[t].replace(/PRIMARY KEY\(.*/, '').split(', ').map((c) => c.split(' ')[0]).filter((c) => c && !['busy_until', 'family', 'recovery', 'seen'].includes(c) && !(t === 'news' && c === 'id'));

const insert = (t, table, row) => { const cols = columns(table); return t.run(`INSERT INTO ${table}(family,${cols.join()}) VALUES(:fam,${cols.map(() => '?').join()})`, ...cols.map((c) => row[c])); };
const block = (head) => { const b = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
export async function* writeBackup(store, password) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await derive(password, salt), iv);
  yield Buffer.concat([MAGIC, salt, iv]);
  yield c.update(block({ homi: 2 }));
  const all = await store.tx(async (t) => { const o = {}; for (const k of KEPT) o[k] = await t.all(`SELECT ${columns(k).join()} FROM ${k} WHERE ${k === 'families' ? 'id' : 'family'}=:fam${k === 'news' ? ' ORDER BY id' : ''}`); return o; });
  for (const a of all.school_accounts) a.secret = store.openJson(a.secret);
  for (const t of KEPT) yield c.update(block({ table: t, rows: all[t] }));
  for (const f of all.files) {
    const body = await store.getFile(f.id);
    if (body) { yield c.update(block({ file: f.id, size: body.length })); if (body.length) yield c.update(body); }
  }
  yield c.update(block({ end: true }));
  c.final(); yield c.getAuthTag();
}
// Crée une nouvelle famille à partir d'une sauvegarde. Tous les identifiants internes sont renouvelés :
// une sauvegarde, même fabriquée, ne peut ni viser ni écraser les données d'une autre famille.
export async function restoreBackup(base, password, stream, { max, room, alone }) {
  const store = scoped(base, newId());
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
      if (alone && await t.raw.get('SELECT 1 FROM families')) throw new Refus(403, 'La famille existe déjà.');
      const ids = new Map(), docs = new Set(); let seen = false, space = 0;
      const fresh = (id) => { if (typeof id !== 'string' || !id || ids.has(id)) throw bad(); ids.set(id, newId()); return ids.get(id); };
      const swap = (v) => (typeof v === 'string' ? ids.get(v) ?? v : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
      const ref = (id) => { if (!ids.has(id)) throw bad(); return ids.get(id); }, later = [];
      for (;;) {
        const b = await next();
        if (b.end) break;
        if (b.file) {
          if (!docs.delete(b.file) || !(b.size >= 0 && b.size < 2e7)) throw bad();
          if (room && (space += b.size) > room) throw new Refus(413, 'Les documents de cette sauvegarde dépassent la place disponible.');
          const id = ref(b.file); written.push(id); await store.putFile(id, b.size ? await take(b.size) : Buffer.alloc(0), t); continue;
        }
        if (b.table === 'family') b.table = 'families'; // sauvegardes d'avant la version 2
        if (!KEPT.includes(b.table) || !Array.isArray(b.rows) || b.rows.length > 50000) throw bad();
        if (b.table === 'families') { if (seen || b.rows.length !== 1) throw bad(); seen = true; await t.run('INSERT INTO families(id,name,zone,created,seen) VALUES(:fam,?,?,?,?)', String(b.rows[0].name).slice(0, 60), b.rows[0].zone, Date.now(), Date.now()); continue; }
        if (!seen) throw bad();
        for (const row of b.rows) {
          if ('id' in row) { const old = row.id; row.id = fresh(old); if (b.table === 'files') { if (!FILE_TYPES.includes(row.type)) throw bad(); docs.add(old); } }
          if (b.table === 'members' && row.login && await t.raw.get('SELECT 1 FROM members WHERE login=?', row.login)) throw new Refus(409, `L’identifiant « ${row.login} » est déjà utilisé sur HOMI. Cette famille y est sans doute déjà : connectez-vous.`);
          if (b.table === 'students') { row.account = ref(row.account); if (row.member) row.member = ref(row.member); }
          if ('student' in row) row.student = ref(row.student);
          if (b.table === 'school_accounts') row.secret = store.sealJson(row.secret);
          // Les fiches se citent entre elles : on les écrit une fois tous les identifiants connus.
          if (b.table === 'items' || b.table === 'files') later.push([b.table, row]); else await insert(t, b.table, row);
        }
        if (b.table === 'files') for (const [table, row] of later.splice(0).sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
          row.author = ids.get(row.author) ?? null;
          if (table === 'items') row.data = JSON.stringify(swap(JSON.parse(row.data)));
          await insert(t, table, row);
        }
      }
      if (!seen || later.length || !(await t.get(`SELECT 1 FROM members WHERE family=:fam AND role='parent' AND login IS NOT NULL`))) throw bad();
      while (!over) await pull();
      if (size !== 16) throw bad();
      d.setAuthTag(Buffer.concat(have)); try { d.final(); } catch { throw bad(); }
    });
    return store;
  } catch (e) { for (const id of written) await store.delFile(id); throw e; }
}
