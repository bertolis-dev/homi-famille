import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { SchoolChallenge } from '../server/school/common.js';
import { start, client, sqlite, pglite, fam, only, BORN } from './outils.js';
const wait = (n) => new Promise((r) => setTimeout(r, n));

test('En ligne : inscription limitée, session sans cookie, essais comptés par visiteur, relevé protégé', async (t) => {
  const { app, base } = await start(t, (o) => pglite({ ...o, places: 6 })), call = client(base), other = client(base), who = (ip) => ({ 'X-Ip': ip });
  assert.equal((await call('GET', 'state')).j.setup, true); assert.deepEqual((await call('GET', 'sante')).j, { ok: true });
  const ok = await call('POST', 'setup', fam, who('b')); assert.equal(ok.s, 200); assert.equal(ok.set, null); assert.ok(ok.j.token.length > 30); assert.match(ok.j.recovery, /^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
  assert.equal((await other('POST', 'setup', fam, who('b'))).s, 400, 'identifiant déjà pris'); assert.equal((await other('GET', 'items')).s, 401);
  for (let i = 0; i < 5; i++) assert.equal((await client(base)('POST', 'setup', { ...fam, login: `f${i}` }, who('z'))).s, 200);
  assert.equal((await client(base)('POST', 'setup', { ...fam, login: 'f9' }, who('z'))).s, 429); assert.equal((await client(base)('POST', 'setup', { ...fam, login: 'f9' }, who('y'))).s, 503);
  for (let i = 0; i < 12; i++) await other('POST', 'login', { login: 'ana', password: 'x' }, who('c'));
  assert.equal((await other('POST', 'login', { login: 'ana', password: fam.password }, who('c'))).s, 429);
  assert.equal((await other('POST', 'login', { login: 'ana', password: fam.password }, who('d'))).s, 200, 'un inconnu ne bloque pas le parent');
  assert.equal((await other('POST', 'tick')).s, 403); assert.equal((await other('POST', 'tick', undefined, { 'X-Tick': app.store.sign('tick') })).s, 200);
  const big = await call('POST', 'files', Buffer.alloc(1001), { 'Content-Type': 'application/pdf' }); assert.equal(big.s, 413); assert.match(big.j.error, /espace gratuit/);
  await call('POST', 'logout'); assert.equal((await call('GET', 'items')).s, 401);
});
for (const [from, a0, to, b0] of [['ordinateur', sqlite, 'en ligne', pglite], ['en ligne', pglite, 'ordinateur', sqlite]]) test(`Sauvegarde : de « ${from} » vers « ${to} »`, async (t) => {
  const seen = [], provider = (secret) => ({ secret: () => (secret.students ? secret : { jeton: 'jeton-prive', students: [{ ext: '1', name: 'Zoé D', class: '', school: '' }] }), connect: async () => {}, read: async () => { seen.push(secret.jeton); return { grades: [{ id: String(seen.length), text: '1', value: 1, out: 20, subject: 'M' }] }; } });
  const A = await start(t, a0, { providers: { demo: provider } }), B = await start(t, b0, { providers: { demo: provider } }), a = client(A.base), b = client(B.base);
  await a('POST', 'setup', { ...fam, family: 'Durand' });
  const pdf = Buffer.from('%PDF-prive'), up = (await a('POST', 'files', pdf, { 'Content-Type': 'application/pdf', 'X-Nom': 'p.pdf' })).j;
  await a('POST', 'items/paper', { title: 'Passeport', file: up.id }); await a('POST', 'school/connect', { provider: 'demo' }); await wait(80); await A.app.school.refresh(await only(A.app), 0);
  assert.equal((await a('POST', 'backup', { password: 'court' })).s, 400);
  const f = await a('POST', 'backup', { password: 'mot de passe é' }); assert.equal(f.s, 200);
  for (const s of ['Passeport', 'Durand', 'jeton-prive', '%PDF', 'homi']) assert.ok(!f.x.includes(s), s);
  const h = (p) => ({ 'X-Mot-De-Passe': encodeURIComponent(p) }), restore = (x, ...k) => b('POST', 'restore', x, h(...k));
  assert.equal((await restore(f.x, 'mauvais mot de passe')).s, 400); assert.equal((await restore(f.x.subarray(0, -30), 'mot de passe é')).s, 400);
  const cut = Buffer.from(f.x); cut[cut.length - 1] ^= 1; assert.equal((await restore(cut, 'mot de passe é')).s, 400);
  assert.equal((await B.app.store.all('SELECT 1 AS x FROM families')).length, 0, 'un échec ne laisse rien derrière lui');
  seen.length = 0; assert.equal((await restore(f.x, 'mot de passe é')).s, 200);
  assert.equal((await b('GET', 'items')).s, 401); assert.equal((await b('POST', 'login', { login: 'ana', password: fam.password })).s, 200);
  assert.equal((await b('GET', 'items')).j[0].title, 'Passeport'); const doc = (await b('GET', 'items')).j[0].file; assert.notEqual(doc, up.id, 'identifiants renouvelés'); assert.deepEqual((await b('GET', (await b('POST', `files/${doc}`)).j.url)).x, pdf);
  await wait(80); assert.deepEqual(new Set(seen), new Set(['jeton-prive'])); assert.equal((await b('GET', 'school')).j.news.length, 2);
  assert.equal((await restore(f.x, 'mot de passe é')).s, to === 'en ligne' ? 409 : 403);
});
for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`École (${where}) : question en attente, une seule synchronisation à la fois, arrêt propre`, async (t) => {
  let reads = 0, gate = Promise.resolve(), free;
  const demo = (secret) => ({ secret: () => ({ ...secret, students: [{ ext: '1', name: 'Z', class: '', school: '' }] }), connect: async () => { throw new SchoolChallenge({ type: 'pin' }, { attendu: '42' }); }, answer: async (st, v) => { assert.equal(v, st.attendu); }, read: async () => { reads++; await gate; return { grades: [] }; } });
  const { app, base } = await start(t, make, { providers: { demo } }), mum = client(base), dad = client(base);
  await mum('POST', 'setup', fam); await mum('POST', 'members', { name: 'Bob', role: 'parent', birth: BORN, color: 1, login: 'bob', password: 'motdepasse-bob' }); await dad('POST', 'login', { login: 'bob', password: 'motdepasse-bob' });
  const { flow } = (await mum('POST', 'school/connect', { provider: 'demo' })).j;
  assert.equal((await dad('POST', 'school/answer', { flow, answer: '42' })).s, 422, 'la question appartient à qui a commencé');
  gate = new Promise((r) => { free = r; }); assert.equal((await mum('POST', 'school/answer', { flow, answer: '42' })).s, 200); assert.equal((await mum('POST', 'school/answer', { flow, answer: '42' })).s, 422);
  await wait(60); assert.equal((await mum('GET', 'school')).j.accounts[0].busy, true);
  // Un second serveur sur la même base doit laisser le premier finir.
  const twin = createApi(app.store, { providers: { demo } }); const F = await only(app); await twin.school.refresh(F, 0); assert.equal(reads, 1);
  let done = false; const idle = app.school.idle().then(() => { done = true; }); await wait(20); assert.equal(done, false); free(); await idle;
  assert.equal((await mum('GET', 'school')).j.accounts[0].busy, false); await app.school.refresh(F, 0); assert.equal(reads, 1, 'rien ne repart pendant l’arrêt');
  await twin.school.refresh(F, 0); assert.equal(reads, 2);
});
