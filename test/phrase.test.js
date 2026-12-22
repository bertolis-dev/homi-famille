import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePhrase, toItems } from '../public/js/phrase.js';
import { calendar } from '../server/ics.js';
const M = [{ id: 'j', name: 'Jules' }, { id: 'l', name: 'Lucie' }, { id: 'e', name: 'Éloïse' }], NOW = '2026-12-22'; // un mardi
const p = (s) => { const { kind, title, who, ...d } = parsePhrase(s, M, NOW); return [kind, title, who.join(), d]; };
test('Phrases courantes', () => {
  assert.deepEqual(p('Dentiste Jules mardi 14h30'), ['event', 'Dentiste', 'j', { date: '2026-12-29', time: '14:30' }]);
  assert.deepEqual(p('réunion parents-profs demain de 18h à 19h30'), ['event', 'Réunion parents-profs', '', { date: '2026-12-23', time: '18:00', endTime: '19:30' }]);
  assert.deepEqual(p('judo Jules tous les mercredis 17h'), ['event', 'Judo', 'j', { repeat: 'weekly', date: '2026-12-23', time: '17:00' }]);
  assert.deepEqual(p('Anniversaire de Lucie le 8 mars'), ['event', 'Anniversaire de Lucie', 'l', { date: '2027-03-08' }]);
  assert.deepEqual(p('sortir les poubelles demain Jules'), ['task', 'Sortir les poubelles', 'j', { date: '2026-12-23' }]);
  assert.deepEqual(p('Vétérinaire vendredi'), ['event', 'Vétérinaire', '', { date: '2026-12-25' }]);
  assert.deepEqual(p('24,50 € cinéma avec Éloïse et Lucie'), ['expense', 'Cinéma', 'l,e', { amount: 2450 }]);
  assert.deepEqual(p('12€ boulangerie hier'), ['expense', 'Boulangerie', '', { amount: 1200, date: '2026-12-21' }]);
  assert.deepEqual(p('dîner chez Lucie samedi 20h'), ['event', 'Dîner chez Lucie', 'l', { date: '2026-12-26', time: '20:00' }]);
  assert.deepEqual(p('lait')[0], 'shopping'); assert.deepEqual(p('31/02 visite')[3], {});
  assert.deepEqual(toItems(parsePhrase('acheter 2 L lait, œufs et pain', M, NOW), 'shopping', 'j', NOW).map((x) => [x.qty, x.title, x.aisle]), [['2 L', 'Lait', 'Frais'], [undefined, 'Œufs', 'Frais'], [undefined, 'Pain', 'Boulangerie']]);
  for (const s of ['', ' ', '€', '14h', 'demain', '(Jules', '🎂 fête 🎉 demain']) assert.doesNotThrow(() => toItems(parsePhrase(s, M, NOW), 'event', 'j', NOW));
});
test('Agenda du téléphone', () => {
  const t = calendar('Martin', [{ id: '1', kind: 'event', title: 'Judo, dojo; salle', members: ['j'], date: '2026-12-22', time: '17:30', endTime: '18:45', repeat: 'weekly', until: '2027-06-30', note: 'a\nb' }, { id: '2', kind: 'event', title: 'É'.repeat(80), date: '2026-12-24', end: '2026-12-26' }, { id: '3', kind: 'paper', title: 'Secret' }], [{ id: 'j', name: 'Jules', birth: '2014-01-04' }, { id: 'l', name: 'Lucie' }]);
  for (const x of ['SUMMARY:Judo\\, dojo\\; salle (Jules)', 'DTSTART;TZID=Europe/Paris:20261222T173000', 'RRULE:FREQ=WEEKLY;UNTIL=20270630T235959Z', 'DESCRIPTION:a\\nb', 'DTEND;VALUE=DATE:20261227', 'RRULE:FREQ=YEARLY']) assert.ok(t.includes(x), x);
  assert.ok(!t.includes('Secret')); for (const l of t.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
});
