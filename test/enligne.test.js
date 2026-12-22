import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../server/api.js';
import { SchoolChallenge } from '../server/school/common.js';
import { start, client, sqlite, pglite, CODE } from './outils.js';
const fam = { family: 'D', name: 'Ana', login: 'ana', password: 'motdepasse-long' }, wait = (n) => new Promise((r) => setTimeout(r, n));

test('En ligne : code obligatoire, session sans cookie, essais comptés par visiteur, relevé protégé', async (t) => {
  assert.throws(() => createApi({}, { online: true }), /HOMI_CODE/);
  const { app, base } = await start(t, pglite), call = client(base), other = client(base), who = (ip) => ({ 'X-Ip': ip });
  assert.equal((await call('GET', 'state')).j.code, true); assert.deepEqual((await call('GET', 'sante')).j, { ok: true });
  assert.equal((await call('POST', 'setup', fam)).s, 403);
  for (let i = 0; i < 10; i++) await call('POST', 'setup', { ...fam, code: 'x' }, who('a'));
  assert.equal((await call('POST', 'setup', { ...fam, code: CODE }, who('a'))).s, 429);
  const ok = await call('POST', 'setup', { ...fam, code: CODE }, who('b')); assert.equal(ok.s, 200); assert.equal(ok.set, null); assert.ok(ok.j.token.length > 30);
  assert.equal((await call('GET', 'state')).j.code, false); assert.equal((await other('GET', 'items')).s, 401);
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
  await a('POST', 'setup', { ...fam, family: 'Durand', code: CODE });
  const pdf = Buffer.from('%PDF-prive'), up = (await a('POST', 'files', pdf, { 'Content-Type': 'application/pdf', 'X-Nom': 'p.pdf' })).j;
  await a('POST', 'items/paper', { title: 'Passeport', file: up.id }); await a('POST', 'school/connect', { provider: 'demo' }); await wait(80); await A.app.school.refresh(0);
  assert.equal((await a('POST', 'backup', { password: 'court' })).s, 400);
  const f = await a('POST', 'backup', { password: 'mot de passe é' }); assert.equal(f.s, 200);
  for (const s of ['Passeport', 'Durand', 'jeton-prive', '%PDF', 'homi']) assert.ok(!f.x.includes(s), s);
  const h = (p, code = CODE) => ({ 'X-Code': code, 'X-Mot-De-Passe': encodeURIComponent(p) }), restore = (x, ...k) => b('POST', 'restore', x, h(...k));
  if (to === 'en ligne') assert.equal((await restore(f.x, 'mot de passe é', 'faux')).s, 403);
  assert.equal((await restore(f.x, 'mauvais mot de passe')).s, 400); assert.equal((await restore(f.x.subarray(0, -30), 'mot de passe é')).s, 400);
  const cut = Buffer.from(f.x); cut[cut.length - 1] ^= 1; assert.equal((await restore(cut, 'mot de passe é')).s, 400);
  assert.equal((await b('GET', 'state')).j.setup, true, 'un échec ne laisse rien derrière lui');
  seen.length = 0; assert.equal((await restore(f.x, 'mot de passe é')).s, 200);
  assert.equal((await b('GET', 'items')).s, 401); assert.equal((await b('POST', 'login', { login: 'ana', password: fam.password })).s, 200);
  assert.equal((await b('GET', 'items')).j[0].title, 'Passeport'); assert.deepEqual((await b('GET', (await b('POST', `files/${up.id}`)).j.url)).x, pdf);
  await wait(80); assert.deepEqual(new Set(seen), new Set(['jeton-prive'])); assert.equal((await b('GET', 'school')).j.news.length, 2);
  assert.equal((await restore(f.x, 'mot de passe é')).s, 403);
});
for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`École (${where}) : question en attente, une seule synchronisation à la fois, arrêt propre`, async (t) => {
  let reads = 0, gate = Promise.resolve(), free;
  const demo = (secret) => ({ secret: () => ({ ...secret, students: [{ ext: '1', name: 'Z', class: '', school: '' }] }), connect: async () => { throw new SchoolChallenge({ type: 'pin' }, { attendu: '42' }); }, answer: async (st, v) => { assert.equal(v, st.attendu); }, read: async () => { reads++; await gate; return { grades: [] }; } });
  const { app, base } = await start(t, make, { providers: { demo } }), mum = client(base), dad = client(base);
  await mum('POST', 'setup', { ...fam, code: CODE }); await mum('POST', 'members', { name: 'Bob', role: 'parent', color: 1, login: 'bob', password: 'motdepasse-bob' }); await dad('POST', 'login', { login: 'bob', password: 'motdepasse-bob' });
  const { flow } = (await mum('POST', 'school/connect', { provider: 'demo' })).j;
  assert.equal((await dad('POST', 'school/answer', { flow, answer: '42' })).s, 422, 'la question appartient à qui a commencé');
  gate = new Promise((r) => { free = r; }); assert.equal((await mum('POST', 'school/answer', { flow, answer: '42' })).s, 200); assert.equal((await mum('POST', 'school/answer', { flow, answer: '42' })).s, 422);
  await wait(60); assert.equal((await mum('GET', 'school')).j.accounts[0].busy, true);
  // Un second serveur sur la même base doit laisser le premier finir.
  const twin = createApi(app.store, { providers: { demo } }); await twin.school.refresh(0); assert.equal(reads, 1);
  let done = false; const idle = app.school.idle().then(() => { done = true; }); await wait(20); assert.equal(done, false); free(); await idle;
  assert.equal((await mum('GET', 'school')).j.accounts[0].busy, false); await app.school.refresh(0); assert.equal(reads, 1, 'rien ne repart pendant l’arrêt');
  await twin.school.refresh(0); assert.equal(reads, 2);
});
