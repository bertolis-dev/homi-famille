import test from 'node:test';
import assert from 'node:assert/strict';
import { fromLink, toLink } from '../public/js/fiches.js';
test('Fiches par lien : aller-retour, champs inconnus et liens abîmés écartés', () => {
  const c = { title: 'Dr É. Test', phone: '01 99 00 11 22', address: '2 rue A/B', type: 'Médecin', favorite: true };
  assert.deepEqual(fromLink(toLink([c])), [c]);
  assert.deepEqual(fromLink(toLink([{ ...c, member: 'x', intrus: 'y', note: { a: 1 }, favorite: 'oui' }, { phone: '1' }, null])), [{ title: c.title, phone: c.phone, address: c.address, type: c.type }]);
  for (const h of ['#/contacts/nouveaux', '#/contacts/nouveaux/%7B', '#/contacts/nouveaux/%', toLink({})]) assert.deepEqual(fromLink(h), []);
});
