// Stockage sur l'ordinateur : base SQLite et fichiers chiffrés dans un dossier.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import crypto from 'node:crypto';
import { sealer, newId } from './crypto.js';
import { ADDED, ddl, indexes, upgrade } from './schema.js';

export function openStore(dir) {
  mkdirSync(join(dir, 'fichiers'), { recursive: true });
  const db = new DatabaseSync(join(dir, 'homi.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
  const has = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  if (has('family').length) {
    // Installation d'une version précédente, parfois antérieure aux compteurs.
    db.exec('BEGIN; CREATE TABLE IF NOT EXISTS rev(what TEXT); CREATE TABLE IF NOT EXISTS flows(id TEXT)');
    for (const [t, c] of [['files', 'at'], ['school_accounts', 'busy_until']]) if (!has(t).includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} BIGINT`);
    db.exec(`${upgrade('', newId(), Date.now()).join(';')}; COMMIT`);
  }
  db.exec([...ddl('', 'INTEGER PRIMARY KEY'), ...indexes('')].join(';'));
  for (const [t, c, type] of ADDED) if (!has(t).includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`);

  // Clé de chiffrement : variable HOMI_KEY, sinon fichier local créé au premier démarrage.
  const keyFile = join(dir, 'cle-secrete.txt');
  if (!process.env.HOMI_KEY && !existsSync(keyFile)) writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  const cached = {}, q = (sql) => (cached[sql] ??= db.prepare(sql)), nul = (a) => a.map((x) => (x === undefined ? null : x));
  const direct = { get: async (sql, ...a) => q(sql).get(...nul(a)), all: async (sql, ...a) => q(sql).all(...nul(a)), run: async (sql, ...a) => { q(sql).run(...nul(a)); } };
  // Une seule connexion : pendant une transaction, les autres demandes attendent leur tour.
  let gate = null;
  const wait = async () => { while (gate) await gate; };
  const after = (fn) => async (...a) => { await wait(); return fn(...a); };
  const path = (id) => join(dir, 'fichiers', id);
  const crypt = sealer(process.env.HOMI_KEY || readFileSync(keyFile, 'utf8').trim());
  return {
    ...crypt, get: after(direct.get), all: after(direct.all), run: after(direct.run),
    field: (f) => `json_extract(data,'$.${f}')`,
    async tx(fn) {
      await wait();
      let free; gate = new Promise((r) => { free = r; });
      db.exec('BEGIN');
      try { const r = await fn(direct); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { gate = null; free(); }
    },
    putFile: (id, buf) => writeFile(path(id), crypt.seal(buf)),
    getFile: (id) => readFile(path(id)).then(crypt.open, () => null),
    delFile: (id) => unlink(path(id)).catch(() => {}),
    close: () => db.close(),
  };
}
