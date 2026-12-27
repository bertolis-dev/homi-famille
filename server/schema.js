// Une seule description des tables, pour SQLite (ordinateur) et Postgres (Supabase).
const F = 'family TEXT NOT NULL REFERENCES @families(id) ON DELETE CASCADE';
export const TABLES = {
  families: 'id TEXT PRIMARY KEY, name TEXT NOT NULL, zone TEXT, created BIGINT, seen BIGINT',
  members: `id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, color BIGINT NOT NULL, birth TEXT, login TEXT UNIQUE, pass TEXT, created TEXT, ${F}, recovery TEXT`,
  sessions: 'hash TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES @members(id) ON DELETE CASCADE, expires BIGINT NOT NULL',
  items: `id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, author TEXT, created BIGINT, updated BIGINT, ${F}`,
  files: `id TEXT PRIMARY KEY, name TEXT, type TEXT, size BIGINT, author TEXT, at BIGINT, ${F}`,
  school_accounts: `id TEXT PRIMARY KEY, provider TEXT NOT NULL, label TEXT, secret TEXT NOT NULL, status TEXT NOT NULL, message TEXT, last_sync BIGINT, retry_at BIGINT, busy_until BIGINT, ${F}`,
  students: `id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES @school_accounts(id) ON DELETE CASCADE, ext TEXT NOT NULL, name TEXT, class TEXT, school TEXT, member TEXT REFERENCES @members(id) ON DELETE SET NULL, data TEXT, ${F}`,
  homework_done: `student TEXT REFERENCES @students(id) ON DELETE CASCADE, hw TEXT, done BIGINT, ${F}, PRIMARY KEY(student, hw)`,
  news: `id @SERIAL, student TEXT REFERENCES @students(id) ON DELETE CASCADE, type TEXT, title TEXT, body TEXT, at BIGINT, ${F}`,
  cache: 'key TEXT PRIMARY KEY, value TEXT, at BIGINT',
  tries: 'k TEXT PRIMARY KEY, n BIGINT, until BIGINT',
  flows: `id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, until BIGINT NOT NULL, ${F}`,
  alerts: `id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES @members(id) ON DELETE CASCADE, session TEXT NOT NULL REFERENCES @sessions(hash) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, sent TEXT, bins BIGINT NOT NULL DEFAULT 1, agenda BIGINT NOT NULL DEFAULT 0, done TEXT, ${F}`,
  rev: `what TEXT NOT NULL, n BIGINT NOT NULL, ${F}, PRIMARY KEY(family, what)`,
};
// Colonnes venues après la première publication des rappels (1.0005).
export const ADDED = [['alerts', 'bins', 'BIGINT NOT NULL DEFAULT 1'], ['alerts', 'agenda', 'BIGINT NOT NULL DEFAULT 0'], ['alerts', 'done', 'TEXT']];
export const OWNED = Object.keys(TABLES).filter((t) => TABLES[t].includes(F));
export const ddl = (prefix, serial) => Object.entries(TABLES).map(([t, cols]) => `CREATE TABLE IF NOT EXISTS ${prefix}${t}(${cols.replace('@SERIAL', serial).replace(/@/g, prefix)})`);
export const indexes = (prefix) => ['members', 'items', 'files', 'school_accounts', 'students', 'homework_done', 'news'].map((t) => `CREATE INDEX IF NOT EXISTS ${t}_family ON ${prefix}${t}(family)`);
// Avant la version 2, une installation n'accueillait qu'une famille : on lui attribue tout l'existant.
// `id` vient de newId() (lettres, chiffres, - et _), jamais d'une saisie.
export const upgrade = (prefix, id, now, notNull) => [
  `CREATE TABLE ${prefix}families(${TABLES.families})`,
  `INSERT INTO ${prefix}families(id,name,zone,created,seen) SELECT '${id}', name, zone, ${now}, ${now} FROM ${prefix}family`,
  `DROP TABLE ${prefix}rev`, `DROP TABLE ${prefix}flows`,
  `ALTER TABLE ${prefix}members ADD COLUMN recovery TEXT`,
  ...OWNED.filter((t) => !['rev', 'flows', 'alerts'].includes(t)).flatMap((t) => [`ALTER TABLE ${prefix}${t} ADD COLUMN family TEXT REFERENCES ${prefix}families(id) ON DELETE CASCADE`, `UPDATE ${prefix}${t} SET family='${id}'`, ...(notNull ? [`ALTER TABLE ${prefix}${t} ALTER COLUMN family SET NOT NULL`] : [])]),
  `DROP TABLE ${prefix}family`,
];
