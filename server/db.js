import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import crypto from 'node:crypto';

export function openStore(dir) {
  mkdirSync(join(dir, 'fichiers'), { recursive: true });
  const db = new DatabaseSync(join(dir, 'homi.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS family(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, zone TEXT);
    CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, color INTEGER NOT NULL, birth TEXT, login TEXT UNIQUE, pass TEXT, created TEXT);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, author TEXT, created INTEGER, updated INTEGER);
    CREATE INDEX IF NOT EXISTS items_kind ON items(kind);
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, author TEXT);
    CREATE TABLE IF NOT EXISTS school_accounts(id TEXT PRIMARY KEY, provider TEXT NOT NULL, label TEXT, secret TEXT NOT NULL, status TEXT NOT NULL, message TEXT, last_sync INTEGER, retry_at INTEGER);
    CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES school_accounts(id) ON DELETE CASCADE, ext TEXT NOT NULL, name TEXT, class TEXT, school TEXT, member TEXT REFERENCES members(id) ON DELETE SET NULL, data TEXT);
    CREATE TABLE IF NOT EXISTS homework_done(student TEXT REFERENCES students(id) ON DELETE CASCADE, hw TEXT, done INTEGER, PRIMARY KEY(student, hw));
    CREATE TABLE IF NOT EXISTS news(id INTEGER PRIMARY KEY, student TEXT REFERENCES students(id) ON DELETE CASCADE, type TEXT, title TEXT, body TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, value TEXT, at INTEGER);`);

  // Clé de chiffrement : variable HOMI_KEY, sinon fichier local créé au premier démarrage.
  const keyFile = join(dir, 'cle-secrete.txt');
  if (!process.env.HOMI_KEY && !existsSync(keyFile)) writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  const key = crypto.createHash('sha256').update(process.env.HOMI_KEY || readFileSync(keyFile, 'utf8').trim()).digest();
  const seal = (buf) => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  };
  const open = (buf, k = key) => {
    const d = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  };
  const cached = {};
  const q = (sql) => (cached[sql] ??= db.prepare(sql));
  return {
    dir, db, key, seal, open,
    get: (sql, ...a) => q(sql).get(...a), all: (sql, ...a) => q(sql).all(...a), run: (sql, ...a) => q(sql).run(...a),
    sealJson: (o) => seal(Buffer.from(JSON.stringify(o))).toString('base64'),
    openJson: (s) => JSON.parse(open(Buffer.from(s, 'base64')).toString()),
    tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}
export const newId = () => crypto.randomBytes(9).toString('base64url');
