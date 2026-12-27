// Poubelles : des événements répétés que le serveur accepte tels quels, même s'il n'a pas été réinstallé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, sqlite, pglite, fam } from './outils.js';
import { BIN, binFields, binName, binsOn, isBin, nextBin } from '../public/js/poubelles.js';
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
