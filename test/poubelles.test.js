// Poubelles : des événements répétés que le serveur accepte tels quels, même s'il n'a pas été réinstallé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, sqlite, pglite, fam } from './outils.js';
import { CALENDARS, missing } from '../public/js/collectes.js';
import { addDays } from '../public/js/dates.js';
import { BIN, binColor, binFields, binName, binsOn, isBin, isOfficial, nextBin } from '../public/js/poubelles.js';
import { calendar } from '../server/ics.js';
const bin = (x) => ({ kind: 'event', title: 'Poubelles : Verre', date: '2026-12-01', repeat: 'biweekly', ...x });

test('Prochain passage et veille de collecte', () => {
  const b = bin();
  assert.equal(nextBin(b, '2026-12-15'), '2026-12-15'); assert.equal(nextBin(b, '2026-12-16'), '2026-12-29'); assert.equal(nextBin(b, '2026-11-20'), '2026-12-01');
  assert.equal(nextBin(bin({ until: '2026-12-20' }), '2026-12-16'), null);
  assert.equal(nextBin(bin({ repeat: 'none' }), '2026-12-02'), null); assert.equal(nextBin(bin({ repeat: 'none' }), '2026-12-01'), '2026-12-01');
  assert.deepEqual(binsOn([b, bin({ title: 'Dentiste' })], '2026-12-29'), [b]); assert.deepEqual(binsOn([b], '2026-12-22'), []);
  assert.equal(binName(b), 'Verre'); assert.ok(!isBin({ kind: 'task', title: 'Poubelles : Verre' }));
});
for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Le serveur garde chaque collecte (${where})`, async (t) => {
  const { base } = await start(t, make), mum = client(base); await mum('POST', 'setup', fam);
  for (const [title] of binFields[0].options) for (const [repeat] of binFields[2].options) {
    const r = await mum('POST', 'items/event', { ...BIN, title, date: '2026-12-01', repeat, note: 'Bac' }); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(isBin(r.j)); assert.equal(r.j.repeat, repeat);
  }
});
test('Agenda du téléphone', () => { const c = calendar('Test', [{ ...bin(), id: 'x' }], []); assert.match(c, /SUMMARY:Poubelles : Verre/); assert.match(c, /RRULE:FREQ=WEEKLY;INTERVAL=2/); });
test('Saint-Cyr-sur-Morin 2027 : mêmes dates que le calendrier officiel, sans doublon', async (t) => {
  const [cal] = CALENDARS, { base } = await start(t, pglite), mum = client(base); await mum('POST', 'setup', fam);
  const days = (what) => { const out = []; for (let d = '2027-01-01'; d <= '2027-12-31'; d = addDays(d, 1)) out.push(...binsOn(cal.items.map((i) => ({ ...i, kind: 'event' })), d).filter((i) => binName(i) === what).map(() => d)); return out; };
  assert.deepEqual(days('Emballages'), ['01-08', '01-15', '01-29', '02-12', '02-26', '03-12', '03-26', '04-09', '04-23', '05-07', '05-21', '06-04', '06-18', '07-02', '07-16', '07-30', '08-13', '08-27', '09-10', '09-24', '10-08', '10-22', '11-05', '11-19', '12-03', '12-17', '12-31'].map((d) => `2027-${d}`));
  const om = days('Ordures ménagères'), dv = days('Déchets verts'); assert.deepEqual([om.length, om[0], om.at(-1)], [52, '2027-01-06', '2027-12-29']); assert.deepEqual([dv.length, dv[0], dv.at(-1)], [35, '2027-04-01', '2027-11-25']);
  const items = async () => (await mum('GET', 'items')).j; assert.equal(missing(cal, await items()).length, 4);
  for (const x of cal.items) { const r = await mum('POST', 'items/event', x); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(isOfficial(r.j)); assert.match(binColor(r.j), /^b\d$/); }
  assert.deepEqual(missing(cal, await items()), []);
});
