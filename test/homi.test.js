import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/index.js';
import { addMonths, occurrencesBetween, nextAfter, expandEvents, holidays, today, addDays } from '../public/js/dates.js';
import { parseItem } from '../public/js/courses.js';

test('Dates : fin de mois, répétitions, jours fériés', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.deepEqual(occurrencesBetween('2026-01-31', 'monthly', '2026-02-01', '2026-04-30'), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(occurrencesBetween('2026-03-20', 'weekly', '2026-03-25', '2026-04-04'), ['2026-03-27', '2026-04-03']); // changement d'heure
  assert.deepEqual(occurrencesBetween('2024-02-29', 'yearly', '2025-01-01', '2028-12-31'), ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  assert.deepEqual(occurrencesBetween('2026-01-01', 'daily', '2026-02-01', '2026-02-09', '2026-02-02'), ['2026-02-01', '2026-02-02']);
  assert.equal(nextAfter('2026-01-05', 'biweekly', '2026-01-19'), '2026-02-02');
  assert.equal(expandEvents([{ date: '2026-07-01', end: '2026-07-10' }], '2026-07-05', '2026-07-06').length, 2);
  assert.equal(holidays(2027)['2027-03-29'], 'Lundi de Pâques'); assert.equal(holidays(2026)['2026-05-14'], 'Ascension');
});
test('Courses : quantité et rayon', () => {
  const p = (s) => { const r = parseItem(s); return [r.title, r.qty, r.aisle]; };
  assert.deepEqual(p('2 L lait'), ['Lait', '2 L', 'Frais']); assert.deepEqual(p('500 g de pâtes'), ['Pâtes', '500 g', 'Épicerie']); assert.deepEqual(p('3 œufs'), ['Œufs', '3', 'Frais']);
  assert.deepEqual(p('Pommes'), ['Pommes', undefined, 'Fruits et légumes']); assert.deepEqual(p('papier toilette'), ['Papier toilette', undefined, 'Hygiène']);
  assert.equal(p('ail')[2], 'Fruits et légumes'); assert.equal(p('volaille')[2], 'Autre'); assert.equal(p('pommes de terre')[2], 'Fruits et légumes'); assert.equal(p('eau')[2], 'Boissons');
});
test('Serveur : installation, droits des enfants, fichiers chiffrés, école', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'homi-'));
  const school = { secret: () => ({ students: [{ ext: '1', name: 'Zoé Durand', class: '', school: '' }, { ext: '2', name: 'Max Durand', class: '', school: '' }], motdepasse: 'tres-secret' }), connect: async () => {}, read: async (ext) => ({ grades: [{ id: ext, text: '15', value: 15, out: 20, subject: 'M' }], homework: [{ id: 'h', due: today(), done: false }] }) };
  const app = createApp(dir, { providers: { demo: () => school } });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); t.after(() => { app.close(); app.server.closeAllConnections(); app.server.close(); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const client = () => { let c = ''; return async (m, p, b, h) => { const r = await fetch(`${base}/api/${p}`, { method: m, headers: { 'X-Homi': '1', cookie: c, ...h }, body: b === undefined ? undefined : Buffer.isBuffer(b) ? b : JSON.stringify(b) }); const s = r.headers.get('set-cookie'); if (s) c = s.split(';')[0]; const x = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(x); } catch {} return { s: r.status, j, x }; }; };
  const mum = client(), zoe = client(), nobody = client();
  assert.equal((await mum('POST', 'setup', { family: 'D', name: 'Ana', login: 'Ana', password: 'court' })).s, 400);
  assert.equal((await mum('POST', 'setup', { family: 'D', name: 'Ana', login: 'Ana', password: 'motdepasse-long' })).s, 200);
  assert.equal((await nobody('POST', 'setup', { family: 'X', name: 'X', login: 'x', password: 'motdepasse-long' })).s, 403);
  assert.equal((await nobody('GET', 'items')).s, 401);
  assert.equal((await mum('POST', 'items/note', { title: 'x' }, { 'X-Homi': '' })).s, 403);
  await mum('POST', 'members', { name: 'Zoé', role: 'enfant', color: 2, login: 'zoe', password: 'motdepasse-zoe' });
  await mum('POST', 'members', { name: 'Max', role: 'enfant', color: 3 });
  assert.equal((await zoe('POST', 'login', { login: 'zoe', password: 'mauvais' })).s, 401);
  assert.equal((await zoe('POST', 'login', { login: ' ZOE ', password: 'motdepasse-zoe' })).s, 200);
  const ms = (await mum('GET', 'state')).j.members, Z = ms.find((m) => m.name === 'Zoé').id, M = ms.find((m) => m.name === 'Max').id;

  await mum('POST', 'items/expense', { title: 'Loyer', amount: 90000, date: today() });
  await mum('POST', 'items/health', { title: 'Vaccin Max', member: M }); await mum('POST', 'items/health', { title: 'Vaccin Zoé', member: Z });
  const seen = (await zoe('GET', 'items')).j.map((i) => i.title); assert.deepEqual(seen, ['Vaccin Zoé']);
  for (const k of ['expense', 'task', 'health', 'paper', 'taskdone']) assert.equal((await zoe('POST', `items/${k}`, { title: 'x', member: Z, date: today(), amount: 1 })).s, 403, k);
  assert.equal((await zoe('POST', 'items/constructor', {})).s, 404);
  assert.equal((await zoe('POST', 'members', { name: 'Y', role: 'parent' })).s, 403);
  assert.equal((await mum('PATCH', `members/${ms[0].id}`, { name: 'Ana', role: 'enfant', login: 'ana' })).s, 400);
  assert.equal((await mum('POST', 'items/event', { title: 'x', date: '2026-13-01' })).s, 400);
  assert.equal((await mum('POST', 'items/expense', { title: 'x', date: today(), amount: -5 })).s, 400);

  const task = (await mum('POST', 'items/task', { title: 'Poubelles', member: Z, due: addDays(today(), -10), repeat: 'weekly', points: 5 })).j;
  await zoe('POST', `tasks/${task.id}/toggle`);
  let items = (await mum('GET', 'items')).j; const next = items.find((i) => i.id === task.id);
  assert.ok(!next.done && next.due > today()); assert.equal((7000 + (new Date(next.due) - new Date(task.due)) / 864e5) % 7, 0); assert.equal(items.find((i) => i.kind === 'taskdone').points, 5);

  const pdf = Buffer.from('%PDF-contenu-prive'), up = await mum('POST', 'files', pdf, { 'Content-Type': 'application/pdf', 'X-Nom': 'pi%C3%A8ce.pdf' });
  await mum('POST', 'items/paper', { title: 'Passeport', file: up.j.id });
  assert.deepEqual((await mum('GET', `files/${up.j.id}`)).x, pdf); assert.equal((await zoe('GET', `files/${up.j.id}`)).s, 404);
  assert.ok(!readFileSync(join(dir, 'fichiers', readdirSync(join(dir, 'fichiers'))[0])).includes('contenu-prive'));
  assert.equal((await mum('POST', 'files', Buffer.from('<script>'), { 'Content-Type': 'text/html' })).s, 415);

  assert.equal((await zoe('POST', 'school/connect', { provider: 'demo' })).s, 403);
  assert.equal((await mum('POST', 'school/connect', { provider: 'demo' })).s, 200); await new Promise((r) => setTimeout(r, 100));
  const all = (await mum('GET', 'school')).j, hers = (await zoe('GET', 'school')).j;
  assert.equal(all.students.length, 2); assert.deepEqual(hers.students.map((s) => s.name), ['Zoé Durand']); assert.deepEqual(hers.accounts, []);
  assert.ok(!JSON.stringify(all).includes('tres-secret')); assert.ok(!app.store.get('SELECT secret FROM school_accounts').secret.includes('tres-secret'));
  const max = all.students.find((s) => s.name.startsWith('Max'));
  assert.equal((await zoe('POST', 'school/homework', { student: max.id, id: 'h', done: true })).s, 404);
  await zoe('POST', 'school/homework', { student: hers.students[0].id, id: 'h', done: true }); assert.equal((await zoe('GET', 'school')).j.students[0].data.homework[0].done, true);

  for (const p of ['/../server/db.js', '/%2e%2e/package.json', '/..%5cpackage.json']) assert.notEqual((await fetch(base + p).then(async (r) => r.ok && /"name": "homi"|DatabaseSync/.test(await r.text()))), true);
  assert.equal((await mum('DELETE', `members/${Z}`)).s, 200); assert.equal((await zoe('GET', 'items')).s, 401);
  for (let i = 0; i < 10; i++) await nobody('POST', 'login', { login: 'ana', password: 'x' });
  assert.equal((await nobody('POST', 'login', { login: 'ana', password: 'motdepasse-long' })).s, 429);
});
