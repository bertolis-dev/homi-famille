import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/index.js';
const CODE = 'code-installation-123';
let current = {}, gate = Promise.resolve();
const demo = (secret) => ({ secret: () => (secret.students ? secret : { jeton: 'jeton-prive', students: [{ ext: '1', name: 'Zoé D', class: '', school: '' }] }), connect: async () => {}, read: async () => { current = secret; await gate; return { grades: [] }; } });
async function start(t, opts) {
  const dir = mkdtempSync(join(tmpdir(), 'homi-')), app = createApp(dir, { providers: { demo }, ...opts });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); t.after(() => { app.close(); app.server.closeAllConnections(); app.server.close(); });
  let c = ''; const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (m, p, b, h) => { const r = await fetch(`${base}/api/${p}`, { method: m, headers: { 'X-Homi': '1', cookie: c, ...h }, body: b === undefined ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b) }), s = r.headers.get('set-cookie'); if (s) c = s.split(';')[0]; const x = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(x); } catch {} return { s: r.status, j, x, set: s, h: r.headers }; };
  return { app, dir, call };
}
test('En ligne : code obligatoire, cookie sécurisé, essais comptés par visiteur', async (t) => {
  assert.throws(() => createApp(mkdtempSync(join(tmpdir(), 'homi-')), { online: true }), /HOMI_CODE/);
  const { call } = await start(t, { online: true, code: CODE }), who = (ip) => ({ 'cf-connecting-ip': ip }), fam = { family: 'D', name: 'Ana', login: 'ana', password: 'motdepasse-long' };
  assert.equal((await call('GET', 'state')).j.code, true); assert.deepEqual((await call('GET', 'sante')).j, { ok: true });
  assert.equal((await call('POST', 'setup', fam)).s, 403);
  for (let i = 0; i < 10; i++) await call('POST', 'setup', { ...fam, code: 'x' }, who('1.1.1.1'));
  assert.equal((await call('POST', 'setup', { ...fam, code: CODE }, who('1.1.1.1'))).s, 429);
  const ok = await call('POST', 'setup', { ...fam, code: CODE }, who('2.2.2.2'));
  assert.equal(ok.s, 200); assert.match(ok.set, /; Secure/); assert.ok(ok.h.get('strict-transport-security'));
  assert.equal((await call('GET', 'state')).j.code, false);
  for (let i = 0; i < 12; i++) await call('POST', 'login', { login: 'ana', password: 'x' }, who('3.3.3.3'));
  assert.equal((await call('POST', 'login', { login: 'ana', password: 'motdepasse-long' }, who('3.3.3.3'))).s, 429);
  assert.equal((await call('POST', 'login', { login: 'ana', password: 'motdepasse-long' }, who('4.4.4.4'))).s, 200, 'un inconnu ne bloque pas le parent');
});
test('Sauvegarde : tout est repris ailleurs, avec une autre clé', async (t) => {
  const a = await start(t), b = await start(t, { online: true, code: CODE });
  await a.call('POST', 'setup', { family: 'Durand', name: 'Ana', login: 'ana', password: 'motdepasse-long' });
  const pdf = Buffer.from('%PDF-prive'), up = (await a.call('POST', 'files', pdf, { 'Content-Type': 'application/pdf', 'X-Nom': 'p.pdf' })).j;
  await a.call('POST', 'items/paper', { title: 'Passeport', file: up.id }); await a.call('POST', 'school/connect', { provider: 'demo' });
  assert.equal((await a.call('POST', 'backup', { password: 'court' })).s, 400);
  const f = await a.call('POST', 'backup', { password: 'mot de passe é' }); assert.equal(f.s, 200);
  for (const s of ['Passeport', 'Durand', 'jeton-prive', '%PDF', 'SQLite']) assert.ok(!f.x.includes(s), s);
  const h = (code, p) => ({ 'x-code': code, 'x-mot-de-passe': encodeURIComponent(p) });
  assert.equal((await b.call('POST', 'restore', f.x, h('faux', 'mot de passe é'))).s, 403);
  assert.equal((await b.call('POST', 'restore', f.x, h(CODE, 'mauvais mot de passe'))).s, 400);
  const cut = Buffer.from(f.x); cut[cut.length - 40] ^= 1; assert.equal((await b.call('POST', 'restore', cut, h(CODE, 'mot de passe é'))).s, 400);
  assert.equal((await b.call('GET', 'state')).j.setup, true, 'un échec ne laisse rien derrière lui');
  assert.equal((await b.call('POST', 'restore', f.x, h(CODE, 'mot de passe é'))).s, 200);
  assert.equal((await b.call('GET', 'items')).s, 401); assert.equal((await b.call('POST', 'login', { login: 'ana', password: 'motdepasse-long' })).s, 200);
  assert.equal((await b.call('GET', 'items')).j[0].title, 'Passeport'); assert.deepEqual((await b.call('GET', `files/${up.id}`)).x, pdf);
  await new Promise((r) => setTimeout(r, 50)); assert.equal(current.jeton, 'jeton-prive');
  assert.equal((await b.call('POST', 'restore', f.x, h(CODE, 'mot de passe é'))).s, 403);
  for (const d of [a.dir, b.dir]) assert.ok(!readdirSync(d).some((x) => x.startsWith('tmp-')));
  // Arrêt : la synchronisation en cours se termine, aucune autre ne démarre.
  let free; gate = new Promise((r) => { free = r; }); b.app.school.refresh(0); await new Promise((r) => setTimeout(r, 20));
  let done = false; const idle = b.app.school.idle().then(() => { done = true; }); await new Promise((r) => setTimeout(r, 20)); assert.equal(done, false); free(); await idle; assert.equal(done, true);
});
