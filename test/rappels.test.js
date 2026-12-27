import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { device, encrypt } from '../server/push.js';
import { clock, addDays, today } from '../public/js/dates.js';
import { start, client, sqlite, pglite, fam, BORN } from './outils.js';
const raw = (s) => Buffer.from(s, 'base64url');
test('Chiffrement conforme à l’exemple de la norme (RFC 8291)', () => {
  const to = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal(encrypt('When I grow up, I want to be a watermelon', to, raw('DGv6ra1nlYgDCS1FRnbzlw'), raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
const phone = (n) => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return { endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') }; };
test('Seuls les services des navigateurs sont acceptés', () => {
  const p = phone('a'); assert.ok(device(p)); assert.ok(device({ ...p, endpoint: 'https://web.push.apple.com/x' }));
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.pirate.fr/x', 'https://fcm.googleapis.com:8443/x', 'https://pirate.fr/?fcm.googleapis.com', '', undefined]) assert.equal(device({ ...p, endpoint }), null, endpoint);
  assert.equal(device({ ...p, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url') }), null); assert.equal(device({ ...p, auth: 'court' }), null);
});
for (const [name, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Rappel des poubelles : ${name}`, async (t) => {
  const real = clock.now, at = (h) => { clock.now = () => { const d = real(); d.setHours(h, 5, 0, 0); return d; }; }; t.after(() => { clock.now = real; });
  const sent = []; let status = 201;
  const { app, base } = await start(t, make, { push: async (url, o) => { sent.push([url.split('/').pop(), o]); return new Response(null, { status }); } }), a = client(base), z = client(base);
  assert.equal((await a('GET', 'rappels')).s, 401); await a('POST', 'setup', fam); at(12);
  const kid = (await a('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-01-01', login: 'zoe', password: 'motdepasse-zoe' })).j; await z('POST', 'login', { login: 'zoe', password: 'motdepasse-zoe' });
  const me = (await a('GET', 'state')).j.me.id, A = phone('ana'), Z = phone('zoe'), key = (await a('GET', 'rappels')).j.key;
  assert.equal((await a('POST', 'rappels', { ...A, endpoint: 'https://pirate.fr' })).s, 400);
  for (const [c, p] of [[a, A], [a, A], [z, Z]]) assert.equal((await c('POST', 'rappels', p)).s, 200);
  const day = addDays(today(), 1), bin = (title, more) => a('POST', 'items/event', { title: `Poubelles : ${title}`, type: 'Autre', date: day, repeat: 'weekly', ...more });
  await bin('Verre', { members: [me] }); await app.alerts.tick(); assert.equal(sent.length, 0, 'pas avant 19 h');
  at(19); await Promise.all([app.alerts.tick(), app.alerts.tick()]); assert.deepEqual(sent.map((s) => s[0]), ['ana'], 'une fois, à la personne chargée');
  const o = sent[0][1], [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(o.headers.Authorization), [h, c, sig] = jwt.split('.'), pub = raw(k); assert.equal(k, key);
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } }), dsaEncoding: 'ieee-p1363' }, raw(sig)));
  assert.equal(JSON.parse(raw(c)).aud, 'https://fcm.googleapis.com'); assert.ok(!o.body.includes('Verre'));
  await a('POST', 'rappels', A); await app.alerts.tick(); assert.equal(sent.length, 1, 'rouvrir HOMI ne renvoie rien');
  await bin('Emballages'); status = 500; await app.alerts.tick(); status = 201; await app.alerts.tick(); assert.deepEqual(sent.slice(1).map((s) => s[0]), ['zoe', 'zoe'], 'nouvel essai après une panne');
  assert.equal((await a('POST', 'rappels/essai', { endpoint: Z.endpoint })).s, 404, 'pas l’appareil d’un autre'); assert.equal((await a('POST', 'rappels/essai', { endpoint: A.endpoint })).s, 200);
  const left = async () => (await app.store.all('SELECT member FROM alerts')).map((r) => r.member);
  await z('POST', 'logout'); assert.deepEqual(await left(), [me], 'la déconnexion arrête le rappel');
  status = 410; assert.equal((await a('POST', 'rappels/essai', { endpoint: A.endpoint })).s, 502); assert.deepEqual(await left(), []);
  assert.ok(kid);
});
test('Une base en ligne déjà installée reçoit la table des rappels', async () => {
  const { PGlite } = await import('@electric-sql/pglite'), { openPg } = await import('../server/pg.js'), db = new PGlite(), d = { query: async (q, a) => (await db.query(q, a)).rows, begin: (fn) => db.transaction((x) => fn({ query: async (q, a) => (await x.query(q, a)).rows })) };
  await openPg(d, 'cle'); await db.exec(`DROP TABLE homi.alerts; UPDATE homi.version SET n=2; INSERT INTO homi.families(id,name) VALUES('f','D')`);
  const s = await openPg(d, 'cle'); assert.deepEqual(await s.all('SELECT * FROM alerts'), []); assert.equal((await s.get('SELECT name FROM families')).name, 'D'); await db.close();
});
test('Une base de la 1.0005 garde ses appareils et reçoit le choix des rappels', async () => {
  const { PGlite } = await import('@electric-sql/pglite'), { openPg } = await import('../server/pg.js'), db = new PGlite(), wrap = (c) => ({ query: async (q, a) => (await c.query(q, a)).rows }), d = { ...wrap(db), begin: (fn) => db.transaction((x) => fn(wrap(x))) };
  await openPg(d, 'cle'); await db.exec(`ALTER TABLE homi.alerts DROP COLUMN bins, DROP COLUMN agenda, DROP COLUMN done; UPDATE homi.version SET n=3; INSERT INTO homi.families(id,name) VALUES('f','D'); INSERT INTO homi.members(id,name,role,color,family) VALUES('m','A','parent',0,'f'); INSERT INTO homi.sessions VALUES('h','m',1); INSERT INTO homi.alerts(id,member,session,endpoint,p256dh,auth,family) VALUES('a','m','h','e','p','x','f')`);
  const s = await openPg(d, 'cle'), r = await s.get('SELECT * FROM alerts'); assert.equal(Number(r.bins), 1); assert.equal(Number(r.agenda), 0); await db.close();
});
for (const [name, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Rappel des rendez-vous : ${name}`, async (t) => {
  const real = clock.now, at = (h, m) => { clock.now = () => { const d = real(); d.setHours(h, m, 0, 0); return d; }; }; t.after(() => { clock.now = real; });
  const sent = []; let status = 201;
  const { app, base } = await start(t, make, { push: async (url) => { sent.push(url.split('/').pop()); return new Response(null, { status }); } }), a = client(base), z = client(base), took = () => sent.splice(0).sort();
  await a('POST', 'setup', fam); at(12, 0); await a('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-01-01', login: 'zoe', password: 'motdepasse-zoe' }); await z('POST', 'login', { login: 'zoe', password: 'motdepasse-zoe' });
  const me = (await a('GET', 'state')).j.me.id, A = phone('ana'), Z = phone('zoe'), add = async (title, more) => (await a('POST', 'items/event', { title, type: 'Autre', date: today(), repeat: 'none', ...more })).j;
  await a('POST', 'rappels', { ...A, bins: false, agenda: true }); await z('POST', 'rappels', Z);
  const rdv = await add('Dentiste', { time: '14:30', members: [me] }); await add('Poubelles : Verre', { time: '14:30' });
  at(13, 29); await app.alerts.tick(); assert.deepEqual(took(), [], 'pas plus d’une heure avant');
  at(13, 45); status = 500; await app.alerts.tick(); assert.deepEqual(took(), ['ana']); status = 201;
  await Promise.all([app.alerts.tick(), app.alerts.tick()]); assert.deepEqual(took(), ['ana'], 'nouvel essai, une seule fois'); await a('POST', 'rappels', A); await app.alerts.tick(); assert.deepEqual(took(), [], 'réglage et envois gardés');
  assert.equal((await a('PATCH', `items/${rdv.id}`, { ...rdv, time: '16:00' })).s, 200); at(15, 5); await app.alerts.tick(); assert.deepEqual(took(), ['ana'], 'rendez-vous déplacé');
  at(16, 0); await app.alerts.tick(); assert.deepEqual(took(), [], 'plus rien une fois commencé');
  await z('POST', 'rappels', { ...Z, bins: false, agenda: true }); const day = addDays(today(), 1); await add('Anniversaire', { date: day }); await add('Minuit', { date: day, time: '00:10' });
  at(18, 50); await app.alerts.tick(); assert.deepEqual(took(), []); at(19, 0); await app.alerts.tick(); assert.deepEqual(took(), ['ana', 'zoe'], 'sans heure : la veille, à tous');
  at(23, 20); await app.alerts.tick(); assert.deepEqual(took(), ['ana', 'zoe'], 'juste après minuit');
});
