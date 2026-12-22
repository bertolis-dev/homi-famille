import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, sqlite, pglite, fam } from './outils.js';
import { today, addDays, addMonths } from '../public/js/dates.js';

for (const [where, make] of [['ordinateur', sqlite], ['en ligne', pglite]]) test(`Carnets (${where}) : la fiche suit, les enfants ne voient pas les frais`, async (t) => {
  const { base } = await start(t, make), mum = client(base), zoe = client(base), now = today();
  await mum('POST', 'setup', fam); await mum('POST', 'members', { name: 'Zoé', role: 'enfant', birth: '2012-02-29', color: 2, login: 'zoe', password: 'motdepasse-zoe' }); await zoe('POST', 'login', { login: 'zoe', password: 'motdepasse-zoe' });
  const items = async (who = mum) => (await who('GET', 'items')).j, all = async (who) => { const r = await items(who); return Array.isArray(r) ? r : r.items; };
  const car = (await mum('POST', 'items/vehicle', { title: 'Clio', km: 50000, inspection: addDays(now, 10), service: addDays(now, 5), serviceKm: 51000 })).j.id, pet = (await mum('POST', 'items/pet', { title: 'Rex', type: 'Chien', vaccine: addDays(now, 3) })).j.id;
  const read = async (id) => (await all()).find((i) => i.id === id), log = async (b) => { const r = await mum('POST', 'items/carlog', { vehicle: car, date: now, ...b }); assert.equal(r.s, 200, JSON.stringify(r.j)); return r.j; };
  await log({ type: 'Contrôle technique', km: 50400, amount: 8000, next: addMonths(now, 24) });
  let v = await read(car); assert.equal(v.inspection, addMonths(now, 24)); assert.equal(v.km, 50400);
  await log({ type: 'Contrôle technique', date: '2020-01-01', km: 9000, next: '2022-01-01' }); // vieille facture
  v = await read(car); assert.equal(v.inspection, addMonths(now, 24)); assert.equal(v.km, 50400);
  const rev = await log({ type: 'Révision', km: 50500 }); v = await read(car); assert.equal(v.service, undefined); assert.equal(v.serviceKm, undefined);
  await mum('PATCH', `items/${rev.id}`, { next: addMonths(now, 12), nextKm: 65000 }); v = await read(car); assert.equal(v.service, addMonths(now, 12)); assert.equal(v.serviceKm, 65000);
  await mum('POST', 'items/petlog', { pet, type: 'Vaccin', date: now, next: addMonths(now, 12) }); assert.equal((await read(pet)).vaccine, addMonths(now, 12));
  assert.equal((await mum('POST', 'items/carlog', { vehicle: 'absent', type: 'Plein', date: now })).s, 404);
  assert.equal((await zoe('POST', 'items/carlog', { vehicle: car, type: 'Plein', date: now })).s, 403);
  const seen = await all(zoe); assert.ok(seen.some((i) => i.id === car)); assert.ok(!seen.some((i) => ['carlog', 'petlog'].includes(i.kind)));
  await mum('DELETE', `items/${car}`); const rest = await all(); assert.ok(!rest.some((i) => i.kind === 'carlog')); assert.equal(rest.filter((i) => i.kind === 'petlog').length, 1);
});
