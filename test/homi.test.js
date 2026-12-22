import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, sqlite, pglite, fam, BORN } from './outils.js';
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
for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Serveur (${where}) : installation, droits des enfants, fichiers chiffrés, école`, async (t) => {
  const school = { secret: () => ({ students: [{ ext: '1', name: 'Zoé Durand', class: '', school: '' }, { ext: '2', name: 'Max Durand', class: '', school: '' }], motdepasse: 'tres-secret' }), connect: async () => {}, read: async (ext) => ({ grades: [{ id: ext, text: '15', value: 15, out: 20, subject: 'M' }], homework: [{ id: 'h', due: today(), done: false }] }) };
  const { app, base, raw } = await start(t, make, { providers: { demo: () => school } }), online = where !== 'ordinateur';
  const mum = client(base), zoe = client(base), nobody = client(base);
  assert.equal((await mum('POST', 'setup', { ...fam, password: 'court' })).s, 400);
  for (const birth of [undefined, '2020-01-01', '1985-02-30', '2999-01-01']) assert.equal((await mum('POST', 'setup', { ...fam, birth })).s, 400, String(birth));
  assert.equal((await mum('POST', 'setup', { ...fam, login: 'Ana' })).s, 200);
  if (!online) assert.equal((await nobody('POST', 'setup', { ...fam, login: 'x' })).s, 403);
  for (const bad of [{ role: 'chef' }, { role: undefined }, { birth: '' }]) assert.equal((await mum('POST', 'members', { name: 'Y', role: 'enfant', birth: '2015-01-01', ...bad })).s, 400);
  assert.equal((await nobody('GET', 'items')).s, 401);
  assert.equal((await mum('POST', 'items/note', { title: 'x' }, { 'X-Homi': '' })).s, 403);
  await mum('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-02-29', color: 2, login: 'zoe', password: 'motdepasse-zoe' });
  await mum('POST', 'members', { name: 'Max', role: 'enfant', birth: '2015-06-01', color: 3 });
  assert.equal((await zoe('POST', 'login', { login: 'zoe', password: 'mauvais' })).s, 401);
  assert.equal((await zoe('POST', 'login', { login: ' ZOE ', password: 'motdepasse-zoe' })).s, 200);
  const ms = (await mum('GET', 'state')).j.members, Z = ms.find((m) => m.name === 'Zoé').id, M = ms.find((m) => m.name === 'Max').id;

  await mum('POST', 'items/expense', { title: 'Loyer', amount: 90000, date: today() });
  await mum('POST', 'items/health', { title: 'Vaccin Max', member: M }); await mum('POST', 'items/health', { title: 'Vaccin Zoé', member: Z });
  const seen = (await zoe('GET', 'items')).j.map((i) => i.title); assert.deepEqual(seen, ['Loyer', 'Vaccin Max', 'Vaccin Zoé']); // les enfants voient et font tout
  for (const k of ['expense', 'task', 'health', 'paper', 'contact', 'trip', 'reward']) { const r = await zoe('POST', `items/${k}`, { title: 'x', member: Z, date: today(), end: today(), amount: 1, points: 1 }); assert.equal(r.s, 200, k); assert.equal((await zoe('DELETE', `items/${r.j.id}`)).s, 200, k); }
  assert.equal((await zoe('POST', 'items/taskdone', { title: 'x', member: Z, points: 99 })).s, 403);
  // Listes : celle des parents reste invisible, ses lignes aussi, et un enfant ne peut pas y toucher.
  const L = (await mum('POST', 'items/list', { title: 'Cadeaux', private: true })).j, E = (await mum('POST', 'items/entry', { list: L.id, title: 'Vélo' })).j, F = (await zoe('POST', 'items/list', { title: 'Films', private: true })).j;
  assert.equal(E.private, true); assert.ok(!F.private); const both = async () => (await zoe('GET', 'items')).j.map((i) => i.title).filter((x) => ['Cadeaux', 'Vélo', 'Films'].includes(x)).sort();
  assert.deepEqual(await both(), ['Films']);
  for (const [m, x, b] of [['PATCH', `items/${L.id}`, { private: false }], ['PATCH', `items/${E.id}`, { title: 'x' }], ['DELETE', `items/${E.id}`], ['DELETE', `items/${L.id}`], ['POST', 'items/entry', { list: L.id, title: 'x' }]]) assert.equal((await zoe(m, x, b)).s, 404, m + x);
  await mum('PATCH', `items/${L.id}`, { private: false }); assert.deepEqual(await both(), ['Cadeaux', 'Films', 'Vélo']);
  await mum('PATCH', `items/${L.id}`, { private: true }); assert.deepEqual(await both(), ['Films']);
  await mum('DELETE', `items/${L.id}`); assert.ok(!(await mum('GET', 'items')).j.some((i) => i.kind === 'entry')); await mum('DELETE', `items/${F.id}`);
  // Agenda du téléphone : lisible sans session avec la bonne adresse, seulement.
  const { path } = (await zoe('POST', 'calendrier')).j, cal = await nobody('GET', path);
  assert.equal(cal.s, 200); assert.match(cal.x.toString(), /BEGIN:VCALENDAR[\s\S]*Anniversaire de Max/); assert.doesNotMatch(cal.x.toString(), /Loyer/);
  assert.equal((await nobody('GET', path.replace(/.\.ics$/, (m) => (m[0] === 'A' ? 'B' : 'A') + '.ics'))).s, 404); assert.equal((await nobody('GET', path.replace(Z, M))).s, 404); assert.equal((await nobody('POST', 'calendrier')).s, 401);
  assert.equal((await zoe('POST', 'items/constructor', {})).s, 404);
  // Un enfant ajoute et corrige un membre, sans jamais toucher aux rôles ni aux accès.
  assert.equal((await zoe('POST', 'members', { name: 'Y', role: 'parent', birth: BORN })).s, 200); const Y = (await mum('GET', 'state')).j.members.find((m) => m.name === 'Y'); assert.equal(Y.role, 'enfant');
  assert.equal((await zoe('PATCH', `members/${ms[0].id}`, { name: 'Anna', role: 'enfant', birth: BORN, login: 'vol', password: 'nouveau-mot-de-passe' })).s, 200); const A = (await mum('GET', 'state')).j.members.find((m) => m.id === ms[0].id); assert.deepEqual([A.name, A.role, A.login], ['Anna', 'parent', 'ana']);
  assert.equal((await client(base)('POST', 'login', { login: 'ana', password: fam.password })).s, 200);
  assert.equal((await zoe('PATCH', `members/${Z}`, { name: 'Zoé', role: 'parent', birth: '2012-02-29', color: 2 })).s, 200); assert.equal((await zoe('GET', 'state')).j.me.role, 'enfant');
  assert.equal((await zoe('DELETE', `members/${Y.id}`)).s, 403); assert.equal((await zoe('POST', 'backup', { password: 'motdepasse-long' })).s, 403); assert.equal((await mum('DELETE', `members/${Y.id}`)).s, 200);
  assert.equal((await mum('PATCH', `members/${ms[0].id}`, { name: 'Ana', role: 'enfant', birth: BORN, login: 'ana' })).s, 400);
  assert.equal((await mum('POST', 'items/event', { title: 'x', date: '2026-13-01' })).s, 400);
  assert.equal((await mum('POST', 'items/expense', { title: 'x', date: today(), amount: -5 })).s, 400);

  const task = (await mum('POST', 'items/task', { title: 'Poubelles', member: Z, due: addDays(today(), -10), repeat: 'weekly', points: 5 })).j;
  await zoe('POST', `tasks/${task.id}/toggle`);
  let items = (await mum('GET', 'items')).j; const next = items.find((i) => i.id === task.id);
  assert.ok(!next.done && next.due > today()); assert.equal((7000 + (new Date(next.due) - new Date(task.due)) / 864e5) % 7, 0); assert.equal(items.find((i) => i.kind === 'taskdone').points, 5);

  const pdf = Buffer.from('%PDF-contenu-prive'), up = await mum('POST', 'files', pdf, { 'Content-Type': 'application/pdf', 'X-Nom': 'pi%C3%A8ce.pdf' });
  await mum('POST', 'items/paper', { title: 'Passeport', file: up.j.id });
  const { url } = (await mum('POST', `files/${up.j.id}`)).j; assert.deepEqual((await nobody('GET', url)).x, pdf); assert.equal((await zoe('POST', `files/${up.j.id}`)).s, 200); assert.equal((await nobody('POST', `files/${up.j.id}`)).s, 401);
  assert.equal((await mum('GET', `files/${up.j.id}`)).s, 404); assert.equal((await nobody('GET', url.replace(/e=\d+/, `e=${Date.now() + 9e9}`))).s, 404);
  assert.ok(!(await raw(up.j.id)).includes('contenu-prive'));
  assert.equal((await mum('POST', 'files', Buffer.from('<script>'), { 'Content-Type': 'text/html' })).s, 415);

  assert.equal((await zoe('POST', 'school/connect', { provider: 'demo' })).s, 200); await new Promise((r) => setTimeout(r, 100));
  const all = (await mum('GET', 'school')).j, hers = (await zoe('GET', 'school')).j;
  assert.equal(all.students.length, 2); assert.equal(hers.students.length, 2); assert.equal(hers.accounts.length, 1);
  assert.ok(!JSON.stringify(all).includes('tres-secret')); assert.ok(!(await app.store.get('SELECT secret FROM school_accounts')).secret.includes('tres-secret'));
  const max = all.students.find((s) => s.name.startsWith('Max'));
  await zoe('POST', 'school/homework', { student: max.id, id: 'h', done: true }); assert.equal((await zoe('GET', 'school')).j.students.find((s) => s.id === max.id).data.homework[0].done, true);

  const before = (await mum('GET', 'rev')).j.items; await mum('POST', 'items/shopping', { title: 'Lait', done: true }); await mum('POST', 'items/shopping', { title: 'Pain' }); await mum('POST', 'shopping/clear');
  assert.equal((await mum('GET', 'rev')).j.items, before + 3); assert.deepEqual((await mum('GET', 'items')).j.filter((i) => i.kind === 'shopping').map((i) => i.title), ['Pain']);
  const once = (await mum('POST', 'items/task', { title: 'Une fois', points: 2 })).j.id; await Promise.all([mum('POST', `tasks/${once}/toggle`), mum('POST', `tasks/${once}/toggle`)]);
  const last = (await mum('GET', 'items')).j; assert.ok(!last.find((i) => i.id === once).done); assert.equal(last.filter((i) => i.task === once).length, 0);

  if (!online) for (const p of ['/../server/db.js', '/%2e%2e/package.json', '/..%5cpackage.json']) assert.notEqual((await fetch(base + p).then(async (r) => r.ok && /"name": "homi"|createApi/.test(await r.text()))), true);
  assert.equal((await mum('DELETE', `members/${Z}`)).s, 200); assert.equal((await zoe('GET', 'items')).s, 401);
  for (let i = 0; i < 10; i++) await nobody('POST', 'login', { login: 'ana', password: 'x' });
  assert.equal((await nobody('POST', 'login', { login: 'ana', password: 'motdepasse-long' })).s, 429);
});
