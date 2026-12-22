import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, sqlite, pglite, fam } from './outils.js';
import { createRelay } from '../relais/relais.js';
import { readFileSync } from 'node:fs';
import { VERSION } from '../relais/version.js';
import { tidy } from '../server/school/sync.js';
import { SchoolChallenge, SchoolError } from '../server/school/common.js';

test('Relais : la version annoncée est celle du programme', () => assert.equal(JSON.parse(readFileSync('public/relais.json')).version, VERSION));
test('Relais : seules des valeurs simples et connues sont gardées', () => {
  assert.deepEqual(tidy({ grades: [{ date: '2026-12-01', text: '15', plus: { x: 1 } }, { text: 'sans date' }, null], autre: [1], current: 'T1', lessons: 'non' }), { grades: [{ date: '2026-12-01', text: '15' }], current: 'T1' });
  assert.deepEqual(tidy(null), {});
});
for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Relais (${where}) : code, question de sécurité, envoi, nouveautés, arrêt et retrait`, async (t) => {
  const { base, app } = await start(t, make), mum = client(base), now = new Date(2026, 11, 1, 10); let saved = {}, notes = [{ id: '1', date: '2026-12-01', subject: 'Maths', title: 'DS', text: '15', value: 15, out: 20, coef: 1, counts: true }], refuse = false, logins = 0;
  await mum('POST', 'setup', fam); await mum('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-02-29', color: 2 });
  const students = [{ ext: '7', name: 'Zoé Durand', class: '4e C', school: 'Collège X' }];
  const fake = (s) => ({ secret: () => s, connect: async () => { logins++; if (s.password !== 'bon') throw new SchoolError('Identifiant ou mot de passe refusé.', { reconnect: true }); throw new SchoolChallenge({ type: 'choice', question: 'Année ?', choices: ['2011', '2012'] }, { ok: 1 }); }, answer: async (st, n) => { if (n !== 1) throw new SchoolError('Mauvaise réponse.', { reconnect: true }); s.cn = 'CN'; s.students = students; }, read: async () => { if (refuse) throw new SchoolError('Mot de passe changé.', { reconnect: true }); return { grades: notes, current: 'T1' }; } });
  const relay = createRelay({ api: `${base}/api`, box: { load: () => saved, save: (v) => { saved = structuredClone(v); }, clear: () => { saved = {}; } }, page: '<p>', version: '1', latest: async () => '2', site: 'x', client: fake, now: () => now });
  await new Promise((r) => relay.server.listen(0, '127.0.0.1', r)); t.after(() => { relay.server.closeAllConnections(); relay.server.close(); });
  const at = `http://127.0.0.1:${relay.server.address().port}/`, ask = async (n, b, h = { 'X-Homi': '1' }) => { const r = await fetch(at + n, { method: 'POST', headers: h, body: JSON.stringify(b || {}) }); return { s: r.status, j: await r.json().catch(() => ({})) }; }, calm = async () => { for (let i = 0; i < 100 && relay.state().busy; i++) await new Promise((r) => setTimeout(r, 20)); };
  assert.equal((await fetch(at)).status, 200); assert.equal((await ask('etat', {}, {})).s, 404, 'un autre site ne peut pas parler au relais');
  assert.equal((await ask('lier', { code: 'FAUX' })).s, 422); assert.equal((await ask('connexion', { username: 'p', password: 'bon' })).s, 422);
  const { code } = (await mum('POST', 'school/relais')).j; assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.equal((await ask('lier', { code: code.toLowerCase() })).s, 200); assert.equal((await ask('lier', { code })).s, 422, 'un code ne sert qu’une fois');
  assert.equal((await ask('connexion', { username: 'p', password: 'faux' })).s, 422);
  assert.equal((await ask('connexion', { username: 'p', password: 'bon' })).s, 200); assert.equal(relay.state().question.text, 'Année ?');
  assert.equal((await ask('reponse', { n: 1 })).s, 200); await calm(); assert.equal(relay.state().message, ''); assert.equal(relay.state().newer, 'x');
  let school = (await mum('GET', 'school')).j; const zoe = (await mum('GET', 'state')).j.members.find((m) => m.name === 'Zoé').id;
  assert.equal(school.students[0].data.grades[0].text, '15'); assert.equal(school.students[0].member, zoe); assert.equal(school.accounts[0].status, 'ok'); assert.equal(school.news.length, 0);
  assert.ok(!JSON.stringify([school, await app.store.all('SELECT * FROM school_accounts')]).includes('bon"'), 'le mot de passe ne quitte pas l’ordinateur');
  // Une nouvelle note est annoncée ; l'actualisation de HOMI ne touche pas à ce compte.
  notes = [...notes, { ...notes[0], id: '2', text: '18', value: 18 }]; await relay.round(true); await mum('POST', 'school/sync', { force: true });
  school = (await mum('GET', 'school')).j; assert.equal(school.news.length, 1); assert.equal(school.students.length, 1); assert.equal(school.accounts[0].status, 'ok');
  // Après un refus, plus aucun essai tant que la personne n'a rien fait ; HOMI garde les notes et affiche la raison.
  refuse = true; await relay.round(true); const n = logins; await relay.round(true); assert.equal(logins, n); assert.match(relay.state().stop, /changé/);
  school = (await mum('GET', 'school')).j; assert.equal(school.accounts[0].status, 'reconnect'); assert.match(school.accounts[0].message, /ordinateur de la maison/); assert.equal(school.students[0].data.grades.length, 2);
  const again = await fetch(`${base}/api/relais/envoi`, { method: 'POST', headers: { 'X-Homi': '1', 'X-Relais': `${school.accounts[0].id}.faux` }, body: '{}' }); assert.equal(again.status, 401);
  // Compte retiré dans HOMI : le relais oublie tout.
  await mum('DELETE', `school/accounts/${school.accounts[0].id}`); refuse = false; await ask('connexion', { username: 'p', password: 'bon' }); await ask('reponse', { n: 1 }); await calm();
  assert.equal(relay.state().paired, false); assert.deepEqual(saved, {});
});
