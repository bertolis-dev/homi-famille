// Une seule description des tables, pour SQLite (ordinateur) et Postgres (Supabase).
export const TABLES = {
  family: 'id BIGINT PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, zone TEXT',
  members: 'id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, color BIGINT NOT NULL, birth TEXT, login TEXT UNIQUE, pass TEXT, created TEXT',
  sessions: 'hash TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES @members(id) ON DELETE CASCADE, expires BIGINT NOT NULL',
  items: 'id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, author TEXT, created BIGINT, updated BIGINT',
  files: 'id TEXT PRIMARY KEY, name TEXT, type TEXT, size BIGINT, author TEXT, at BIGINT',
  school_accounts: 'id TEXT PRIMARY KEY, provider TEXT NOT NULL, label TEXT, secret TEXT NOT NULL, status TEXT NOT NULL, message TEXT, last_sync BIGINT, retry_at BIGINT, busy_until BIGINT',
  students: 'id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES @school_accounts(id) ON DELETE CASCADE, ext TEXT NOT NULL, name TEXT, class TEXT, school TEXT, member TEXT REFERENCES @members(id) ON DELETE SET NULL, data TEXT',
  homework_done: 'student TEXT REFERENCES @students(id) ON DELETE CASCADE, hw TEXT, done BIGINT, PRIMARY KEY(student, hw)',
  news: 'id @SERIAL, student TEXT REFERENCES @students(id) ON DELETE CASCADE, type TEXT, title TEXT, body TEXT, at BIGINT',
  cache: 'key TEXT PRIMARY KEY, value TEXT, at BIGINT',
  tries: 'k TEXT PRIMARY KEY, n BIGINT, until BIGINT',
  flows: 'id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, until BIGINT NOT NULL',
  rev: 'what TEXT PRIMARY KEY, n BIGINT NOT NULL',
};
export const ddl = (prefix, serial) => Object.entries(TABLES).map(([t, cols]) => `CREATE TABLE IF NOT EXISTS ${prefix}${t}(${cols.replace('@SERIAL', serial).replace(/@/g, prefix)})`);
