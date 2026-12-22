import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '@blockshub/pawnote-lts';
import { EcoleDirecte, normalizeHomework } from '../server/school/ecoledirecte.js';
import { Pronote, checkUrl } from '../server/school/pronote.js';
import { SchoolChallenge, SchoolError, plain, num } from '../server/school/common.js';
import { changes } from '../server/school/sync.js';
import { today, addDays } from '../public/js/dates.js';
const b = (s) => Buffer.from(s).toString('base64');

// Faux École Directe : compte famille, question de sécurité, jeton qui expire.
function fakeED({ twofa = true } = {}) {
  const log = []; let expired = false, logins = 0;
  const fetcher = async (url, o = {}) => {
    const u = new URL(url), p = u.pathname.replace('/v3', ''), verbe = u.searchParams.get('verbe');
    const reply = (j, h = {}) => new Response(JSON.stringify(j), { headers: h });
    if (o.method !== 'POST') { const h = new Headers(); h.append('set-cookie', 'GTK=abc; path=/'); h.append('set-cookie', 'autre=1'); return new Response('', { headers: h }); }
    const body = JSON.parse(decodeURIComponent(o.body.slice(5))); log.push([p, body, o.headers]);
    if (p === '/login.awp') {
      if (o.headers['X-GTK'] !== 'abc') return reply({ code: 403, message: 'gtk' });
      if (body.motdepasse !== 'bon') return reply({ code: 505, message: 'Identifiant et/ou mot de passe invalide !' });
      if (twofa && body.fa[0]?.cv !== 'CV') return reply({ code: 250, token: 'tmp' }, { '2fa-token': 'fa1' });
      logins++; expired = false;
      return reply({ code: 200, token: 'tok', data: { accounts: [{ id: 1, typeCompte: '1', nomEtablissement: 'Collège X', profile: { eleves: [{ id: 77, prenom: 'Zoé', nom: 'DURAND', classe: { libelle: '4e C' } }] } }] } });
    }
    if (p === '/connexion/doubleauth.awp') {
      if (o.headers['2FA-Token'] !== 'fa1') return reply({ code: 520 });
      return verbe === 'get' ? reply({ code: 200, data: { question: b('Année de naissance ?'), propositions: [b('2011'), b('2012')] } }) : reply({ code: body.choix === b('2012') ? 200 : 505, data: { cn: 'CN', cv: 'CV' } });
    }
    if (o.headers['X-Token'] !== 'tok' || expired) return reply({ code: 520, message: 'Token invalide !' });
    if (p === '/eleves/77/notes.awp') return reply({ code: 200, data: { periodes: [{ codePeriode: 'A001', periode: 'Trimestre 1', dateDebut: '2020-09-01', dateFin: '2099-01-01', ensembleMatieres: { moyenneGenerale: '14,25', moyenneClasse: '12', disciplines: [{ discipline: 'MATHEMATIQUES', moyenne: '15,5', moyenneClasse: '11,2' }] } }], notes: [{ id: 5, devoir: 'DS', codePeriode: 'A001R001', libelleMatiere: 'MATHEMATIQUES', valeur: '15,5', noteSur: '20', coef: '2', date: '2026-10-02' }, { id: 6, devoir: 'Oral', codePeriode: 'A001', libelleMatiere: 'ANGLAIS', valeur: 'Abs ', noteSur: '20', coef: '1', date: '2026-10-03' }] } });
    if (p === '/Eleves/77/cahierdetexte.awp') return reply({ code: 200, data: { [addDays(today(), 1)]: [{ idDevoir: 9, matiere: 'ANGLAIS', interrogation: true }] } });
    if (p.startsWith('/Eleves/77/cahierdetexte/')) return reply({ code: 200, data: { matieres: [{ aFaire: { idDevoir: 9, contenu: b('<p>R&eacute;viser l&#39;unit&eacute;&nbsp;3</p><script>x()</script>') } }] } });
    if (p === '/E/77/emploidutemps.awp') return reply({ code: 200, data: [{ id: 1, matiere: 'ANGLAIS', typeCours: 'COURS', start_date: '2026-12-22 08:00', end_date: '2026-12-22 09:00', isAnnule: true }, { id: 2, typeCours: 'CONGE', start_date: '2026-12-22 10:00', end_date: '2026-12-22 11:00' }] });
    return reply({ code: 403, message: 'Module fermé' });
  };
  return { fetcher, log, expire: () => { expired = true; }, get logins() { return logins; } };
}
test('École Directe : question de sécurité, enfants, données et jeton expiré', async () => {
  const ed = fakeED(), c = new EcoleDirecte({ username: 'p', password: 'bon' }, { fetcher: ed.fetcher });
  const ask = await c.connect().then(() => assert.fail('question attendue'), (e) => e);
  assert.ok(ask instanceof SchoolChallenge);
  assert.deepEqual(ask.challenge, { type: 'choice', question: 'Année de naissance ?', choices: ['2011', '2012'] });
  // La réponse arrive plus tard, sur un autre serveur : tout doit passer par du JSON.
  const later = (secret, state) => [new EcoleDirecte(JSON.parse(JSON.stringify(secret)), { fetcher: ed.fetcher }), JSON.parse(JSON.stringify(state))];
  const [c2, state] = later(c.secret(), ask.state); await c2.answer(state, 1);
  assert.deepEqual(c2.secret().students, [{ ext: '77', name: 'Zoé Durand', class: '4e C', school: 'Collège X' }]);
  ed.expire(); // la lecture doit se reconnecter seule, sans reposer la question
  const d = await c2.read('77', { absences: [{ id: 'ancienne' }] });
  assert.equal(ed.logins, 2);
  assert.deepEqual(d.overall, [{ period: 'A001', avg: 14.25, classAvg: 12 }]);
  assert.equal(d.grades[0].value, 15.5); assert.equal(d.grades[0].period, 'A001'); assert.equal(d.grades[1].value, null); assert.equal(d.grades[1].text, 'Abs');
  assert.equal(d.homework[0].text, "Réviser l'unité 3"); assert.equal(d.homework[0].test, true);
  assert.equal(d.lessons.length, 1); assert.equal(d.lessons[0].cancelled, true);
  // Rubrique fermée par l'établissement : signalée, et les anciennes données restent.
  assert.deepEqual(d.missing, ['vie scolaire']); assert.equal(d.absences[0].id, 'ancienne');
});
test('École Directe : mauvais mot de passe et mauvaise réponse demandent une action, sans insister', async () => {
  const ed = fakeED();
  await assert.rejects(new EcoleDirecte({ username: 'p', password: 'faux' }, { fetcher: ed.fetcher }).connect(), (e) => e instanceof SchoolError && e.reconnect);
  assert.equal(ed.log.length, 1);
  const c = new EcoleDirecte({ username: 'p', password: 'bon' }, { fetcher: ed.fetcher }), ask = await c.connect().catch((e) => e);
  await assert.rejects(c.answer(ask.state, 0), (e) => e.reconnect);
});
test('École Directe : serveur refusé, message clair et mot de passe jamais envoyé', async () => {
  const sent = [], fetcher = async (u, o = {}) => { sent.push(o.method || 'GET'); return new Response('<html><h1>403 Forbidden</h1></html>', { status: 403 }); };
  await assert.rejects(new EcoleDirecte({ username: 'p', password: 'bon' }, { fetcher }).connect(), (e) => e instanceof SchoolError && !e.reconnect && /pas en cause/.test(e.message));
  assert.deepEqual(sent, ['GET']);
});
test('École Directe : cahier de textes vide ou inattendu', () => { assert.deepEqual(normalizeHomework([]), []); assert.deepEqual(normalizeHomework(null), []); assert.deepEqual(normalizeHomework({ '2026-12-01': null }), []); });

const period = { id: 'x', name: 'Trimestre 1', kind: 1, startDate: new Date(2020, 8, 1), endDate: new Date(2090, 0, 1) }, G = (points, kind = 0) => ({ kind, points });
function fakePronote(over = {}) {
  const kid = (id, name) => ({ id, name, className: '6e A', establishmentName: 'Collège Y', tabs: new Map([[P.TabLocation.Grades, { periods: [period], defaultPeriod: period }], [P.TabLocation.Notebook, { periods: [period], defaultPeriod: period }]]) });
  const calls = [], login = (kind) => async (s, a) => { calls.push([kind, a]); s.user = { resources: [kid(`${calls.length}a`, 'DURAND Zoé'), kid(`${calls.length}b`, 'DURAND Max')] }; return { url: 'https://x.index-education.net/pronote', kind: 7, username: 'u', token: `jeton${calls.length}`, navigatorIdentifier: 'n' }; };
  return { calls, createSessionHandle: () => ({}), loginCredentials: login('mdp'), loginToken: login('jeton'), loginQrCode: login('qr'), use: (s, r) => { s.userResource = r; }, parseTimetable: () => {},
    gradesOverview: async (s) => ({ overallAverage: G(13), classAverage: G(12), subjectsAverages: [{ student: G(14), class_average: G(11), outOf: G(20), subject: { name: 'MATHS' } }], grades: [{ subject: { name: 'MATHS' }, date: new Date(2026, 9, 2), value: G(8), outOf: G(10), coefficient: 1, comment: s.userResource.name }, { subject: { name: 'EPS' }, date: new Date(2026, 9, 3), value: G(NaN, 1), outOf: G(20), coefficient: 1, comment: '' }] }),
    assignmentsFromIntervals: async () => [{ subject: { name: 'MATHS' }, deadline: new Date(2026, 11, 23), description: '<div>Contrôle &amp; exercices</div>', done: false }],
    timetableFromIntervals: async () => ({ classes: [{ is: 'lesson', startDate: new Date(2026, 11, 22, 8), endDate: new Date(2026, 11, 22, 9), subject: { name: 'MATHS' }, classrooms: ['12'], teacherNames: ['M. A'], canceled: false }] }),
    notebook: async () => { throw new Error('fermé'); }, ...over };
}
test('Pronote : le mot de passe disparaît, le jeton tourne et chaque enfant garde ses notes', async () => {
  const lib = fakePronote(), c = new Pronote({ url: 'https://x.index-education.net/pronote/', kind: 7, username: 'u', password: 'secret' }, lib);
  const kids = await c.connect(); assert.equal(kids.length, 2); assert.ok(!JSON.stringify(c.secret()).includes('secret'));
  const saved = [], again = new Pronote(c.secret(), lib), save = (s) => saved.push(s.token);
  const d = await again.read(kids[1].ext, { studentName: 'DURAND Max' }, save); // identifiants internes changés entre-temps
  assert.deepEqual(saved, ['jeton2']); assert.equal(lib.calls[1][0], 'jeton'); assert.equal(lib.calls[1][1].token, 'jeton1');
  assert.equal(d.grades[0].title, 'DURAND Max'); assert.equal(d.grades[0].value, 8); assert.equal(d.grades[0].out, 10); assert.equal(d.grades[1].text, 'Absent');
  assert.equal(d.homework[0].text, 'Contrôle & exercices'); assert.equal(d.homework[0].test, true); assert.equal(d.lessons[0].start, '2026-12-22T08:00');
  assert.deepEqual(d.missing, ['vie scolaire']);
  await again.read(kids[0].ext, { studentName: 'DURAND Zoé' }, save); assert.equal(saved.length, 1, 'une seule connexion pour tous les enfants');
});
test('Pronote : erreurs compréhensibles, QR et code PIN', async () => {
  const ko = (E) => async () => { throw new E(); };
  await assert.rejects(new Pronote({ url: 'https://x.fr/pronote', kind: 7, username: 'u', password: 'p' }, fakePronote({ loginCredentials: ko(P.BadCredentialsError) })).connect(), (e) => e.reconnect && /QR code/.test(e.message));
  await assert.rejects(new Pronote({ token: 't', url: 'https://x.fr' }, fakePronote({ loginToken: ko(P.SuspendedIPError) })).connect(), (e) => e.wait > 0 && !e.reconnect);
  const qr = { url: 'https://x.index-education.net/pronote/mobile.parent.html', login: 'a', jeton: 'b' };
  await assert.rejects(new Pronote({ qr, pin: '1234' }, fakePronote({ loginQrCode: async () => { throw new Error('déchiffrement'); } })).connect(), (e) => /QR code refusé/.test(e.message));
  await assert.rejects(new Pronote({ qr, pin: '1234' }, fakePronote({ loginQrCode: async () => { throw new TypeError('fetch failed'); } })).connect(), (e) => !e.reconnect);
  const sec = Object.assign(Object.create(P.SecurityError.prototype), { handle: { shouldEnterPIN: true, context: { authentication: {}, identity: {} } } });
  const lib = fakePronote({ loginToken: async (s) => { s.information = { aesIV: '\u00ff\u0000é' }; s.instance = { day: new Date(2026, 8, 1) }; throw sec; }, securityCheckPIN: async (s, pin) => pin === '9999', securitySave: async () => {} });
  lib.finishLoginManually = async (s) => { s.user = { resources: [] }; return { token: 'final' }; };
  const c = new Pronote({ token: 't', url: 'https://x.fr' }, lib), ask = await c.connect().catch((e) => e);
  assert.equal(ask.challenge.type, 'pin'); const state = JSON.parse(JSON.stringify(ask.state)), next = () => new Pronote(c.secret(), lib);
  await assert.rejects(next().answer(state, '0000'), /PIN/); const end = next(); await end.answer(state, '9999'); assert.equal(end.secret().token, 'final'); assert.ok(end.session.instance.day instanceof Date); assert.equal(end.session.information.aesIV, '\u00ff\u0000é');
});
test('Pronote : une adresse visant le réseau local est refusée', () => {
  for (const u of ['http://ecole.fr/pronote', 'https://localhost/', 'https://192.168.1.1/pronote', 'https://[::1]/', 'https://box.lan/', 'https://ecole.fr:8443/', 'file:///etc']) assert.throws(() => checkUrl(u), SchoolError, u);
  assert.ok(checkUrl('0123456a.index-education.net/pronote/parent.html'));
});
test('Nouveautés : seules les vraies nouveautés sont annoncées', () => {
  const g = { id: '1', text: '15', value: 15, out: 20, subject: 'Maths', title: 'DS' }, l = { id: 'l', subject: 'EPS', start: `${addDays(today(), 1)}T08:00`, cancelled: false };
  assert.equal(changes({ grades: [g], lessons: [l] }, { grades: [g], lessons: [l] }).length, 0);
  assert.deepEqual(changes({ grades: [g], lessons: [l] }, { grades: [g, { ...g, id: '2' }], lessons: [{ ...l, cancelled: true }] }).map((n) => n.type), ['grade', 'cancelled']);
  assert.equal(changes({}, { grades: [g] }).length, 0);
});
test('Texte et nombres', () => { assert.equal(plain('a<br>b &lt;c&gt; &#x2019;'), 'a\nb <c> ’'); assert.equal(num('12,50'), 12.5); assert.equal(num('Disp'), null); assert.equal(num(''), null); });
