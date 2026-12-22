// Plusieurs familles sur la même installation : rien ne doit passer de l'une à l'autre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { start, client, sqlite, pglite, fam, BORN } from './outils.js';
import { scoped } from '../server/scope.js';
import { openStore } from '../server/db.js';
import { openPg } from '../server/pg.js';
import { TABLES, OWNED } from '../server/schema.js';
import { today } from '../public/js/dates.js';
const both = [['ordinateur', (o) => sqlite({ ...o, many: true })], ['en ligne', pglite]];

test('Une requête sans famille est refusée', () => {
  assert.throws(() => scoped({}, undefined)); const v = scoped({ get: () => 1 }, 'f');
  assert.throws(() => v.get('SELECT * FROM items'), /sans famille/);
  assert.deepEqual(scoped({ get: (...a) => a }, 'f').get('x=? AND family=:fam AND y=?', 1, 2), ['x=? AND family=? AND y=?', 1, 'f', 2]);
});
for (const [where, make] of both) test(`Familles (${where}) : étanchéité, code de secours, suppression`, async (t) => {
  const demo = () => ({ secret: () => ({ students: [{ ext: '1', name: 'Zoé', class: '', school: '' }] }), connect: async () => {}, read: async () => ({ grades: [], homework: [{ id: 'h', due: today(), done: false }] }) });
  const { app, base } = await start(t, make, { providers: { demo } }), a = client(base), b = client(base), B = { ...fam, family: 'Autre', name: 'Bea', login: 'bea' };
  const first = await a('POST', 'setup', fam); await b('POST', 'setup', B);
  await a('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-01-01', color: 1, login: 'zoe', password: 'motdepasse-zoe' });
  const zoe = (await a('GET', 'state')).j.members.find((m) => m.name === 'Zoé').id, bea = (await b('GET', 'state')).j.me.id;
  const note = (await a('POST', 'items/note', { title: 'secret-A' })).j.id, task = (await a('POST', 'items/task', { title: 'secret-T', member: zoe })).j.id;
  const file = (await a('POST', 'files', Buffer.from('%PDF-A'), { 'Content-Type': 'application/pdf' })).j.id; await a('POST', 'items/paper', { title: 'secret-P', file });
  await a('POST', 'school/connect', { provider: 'demo' }); await new Promise((r) => setTimeout(r, 150));
  const school = (await a('GET', 'school')).j, acc = school.accounts[0].id, stu = school.students[0].id; await a('POST', 'items/shopping', { title: 'Lait', done: true });
  const image = async () => JSON.stringify([(await a('GET', 'items')).j, (await a('GET', 'state')).j.members, (await a('GET', 'school')).j.students]), before = await image(), rev = (await a('GET', 'rev')).j;
  // Ce que voit l'autre famille
  assert.deepEqual((await b('GET', 'items')).j, []); const sb = (await b('GET', 'school')).j; assert.deepEqual([sb.students, sb.accounts, sb.news], [[], [], []]);
  assert.ok(!JSON.stringify((await b('GET', 'state')).j).includes('Zoé')); assert.ok(!('school' in (await b('GET', 'rev')).j));
  // Ce qu'elle tente avec des identifiants devinés
  const tries = [['PATCH', `items/${note}`, { title: 'x' }], ['DELETE', `items/${note}`], ['POST', `tasks/${task}/toggle`], ['PATCH', `members/${zoe}`, { name: 'x', role: 'enfant', birth: BORN }], ['DELETE', `members/${zoe}`], ['POST', `files/${file}`], ['POST', 'items/task', { title: 'x', member: zoe }], ['POST', 'items/paper', { title: 'x', file }], ['POST', 'school/homework', { student: stu, id: 'h', done: true }], ['POST', 'school/connect', { provider: 'demo', account: acc }], ['PATCH', `school/students/${stu}`, { member: zoe }]];
  for (const [m, p, d] of tries) { const r = await b(m, p, d); assert.ok(r.s >= 400 && r.s < 500, `${m} ${p} : ${r.s}`); }
  await b('DELETE', `school/accounts/${acc}`); await b('PATCH', `school/students/${stu}`, { member: null }); await b('POST', 'shopping/clear'); await b('POST', 'school/sync', { force: true });
  assert.equal(await image(), before, 'rien n’a bougé chez la première famille'); assert.deepEqual((await a('GET', 'rev')).j, rev);
  assert.equal((await b('POST', 'members', { name: 'Z', role: 'enfant', birth: BORN, login: 'zoe', password: 'motdepasse-zoe' })).s, 400, 'identifiant unique partout');
  // Code de secours
  const lost = client(base), code = first.j.recovery;
  assert.equal((await lost('POST', 'recover', { login: 'ana', code: 'AAAA-AAAA-AAAA-AAAA-AAAA', password: 'nouveau-mot-de-passe' })).s, 401);
  assert.equal((await lost('POST', 'recover', { login: 'bea', code, password: 'nouveau-mot-de-passe' })).s, 401); assert.equal((await lost('POST', 'recover', { login: 'zoe', code: '', password: 'nouveau-mot-de-passe' })).s, 401);
  const back = await lost('POST', 'recover', { login: 'ana', code: code.toLowerCase().replaceAll('-', ' '), password: 'nouveau-mot-de-passe' }); assert.equal(back.s, 200); assert.notEqual(back.j.recovery, code);
  assert.equal((await lost('GET', 'items')).s, 200); assert.equal((await a('GET', 'items')).s, 401, 'les anciennes sessions sont fermées');
  assert.equal((await client(base)('POST', 'recover', { login: 'ana', code, password: 'encore-un-autre' })).s, 401); assert.equal((await client(base)('POST', 'login', { login: 'ana', password: fam.password })).s, 401);
  assert.equal((await lost('POST', 'recovery', { password: 'faux' })).s, 403); assert.match((await lost('POST', 'recovery', { password: 'nouveau-mot-de-passe' })).j.recovery, /-/);
  // Suppression : tout part, sauf l'autre famille
  const kid = client(base); await kid('POST', 'login', { login: 'zoe', password: 'motdepasse-zoe' }); assert.equal((await kid('POST', 'family/delete', { password: 'motdepasse-zoe' })).s, 403);
  const pad = client(base); await pad('POST', 'login', { login: 'zoe', password: 'motdepasse-zoe' });
  assert.equal((await kid('PATCH', 'me', { color: 4 })).s, 200); assert.equal((await kid('PATCH', 'me', { color: 9 })).s, 400); assert.equal((await kid('GET', 'state')).j.members.find((m) => m.id === zoe).color, 4);
  assert.equal((await kid('PATCH', 'me', { password: 'zoe-nouveau-mdp', current: 'faux' })).s, 403); assert.equal((await kid('PATCH', 'me', { password: 'court', current: 'motdepasse-zoe' })).s, 400);
  assert.equal((await kid('PATCH', 'me', { password: 'zoe-nouveau-mdp', current: 'motdepasse-zoe', role: 'parent' })).s, 200); assert.equal((await kid('GET', 'state')).j.me.role, 'enfant');
  assert.equal((await pad('GET', 'items')).s, 401, 'les autres appareils sont déconnectés'); assert.equal((await kid('GET', 'items')).s, 200);
  await b('POST', 'items/note', { title: 'à garder' }); const gone = (await app.store.get('SELECT family FROM members WHERE login=?', 'ana')).family;
  assert.equal((await lost('POST', 'family/delete', { password: 'faux' })).s, 403); assert.equal((await lost('POST', 'family/delete', { password: 'nouveau-mot-de-passe' })).s, 200);
  for (const k of OWNED) assert.equal((await app.store.all(`SELECT family FROM ${k} WHERE family=?`, gone)).length, 0, k);
  assert.equal(await app.store.getFile(file), null); for (const c of [lost, kid]) assert.equal((await c('GET', 'items')).s, 401);
  assert.equal((await b('GET', 'items')).j[0].title, 'à garder'); assert.equal((await b('GET', 'state')).j.me.id, bea);
});
// Une base de la version précédente, avec ses tables d'origine.
const OLD = (p, serial) => { const strip = (s) => s.replace(', family TEXT NOT NULL REFERENCES @families(id) ON DELETE CASCADE', '').replace(', recovery TEXT', ''); return Object.entries({ family: 'id INTEGER PRIMARY KEY, name TEXT, zone TEXT', ...TABLES, families: null, rev: 'what TEXT PRIMARY KEY, n BIGINT NOT NULL' }).filter(([, v]) => v).map(([k, v]) => `CREATE TABLE ${p}${k}(${strip(v).replace('@SERIAL', serial).replace(/@/g, p)})`).concat([`INSERT INTO ${p}family VALUES(1,'Durand','A')`, `INSERT INTO ${p}members(id,name,role,color,login) VALUES('m1','Ana','parent',0,'ana')`, `INSERT INTO ${p}items(id,kind,data) VALUES('i1','note','{"title":"x"}')`, `INSERT INTO ${p}rev VALUES('items',4)`]); };
async function checkUpgrade(store) {
  const [f, ...more] = await store.all('SELECT * FROM families'); assert.equal(more.length, 0); assert.equal(f.name, 'Durand'); assert.equal(f.zone, 'A');
  const v = scoped(store, f.id); assert.equal((await v.get('SELECT * FROM members WHERE family=:fam')).login, 'ana'); assert.equal((await v.all('SELECT * FROM items WHERE family=:fam')).length, 1);
}
test('Passage à la version 2 : la famille existante est conservée', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'homi-')), old = new DatabaseSync(join(dir, 'homi.db')); for (const s of OLD('', 'INTEGER PRIMARY KEY')) old.exec(s); old.close();
  const one = openStore(dir); await checkUpgrade(one); one.close(); const two = openStore(dir); await checkUpgrade(two); two.close();
  const db = new PGlite(), driver = (d) => ({ query: async (q, a) => (await d.query(q, a)).rows, begin: (fn) => db.transaction((x) => fn(driver(x))) });
  for (const s of ['CREATE SCHEMA homi', ...OLD('homi.', 'BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY'), 'CREATE TABLE homi.blobs(id TEXT PRIMARY KEY REFERENCES homi.files(id) ON DELETE CASCADE, body BYTEA NOT NULL)', 'CREATE TABLE homi.version(n BIGINT)', 'INSERT INTO homi.version VALUES(1)']) await db.query(s);
  await checkUpgrade(await openPg(driver(db), 'k')); await checkUpgrade(await openPg(driver(db), 'k')); await db.close();
});
