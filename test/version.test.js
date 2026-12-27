import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../public/js/version.js';
test('La version affichée est celle du projet', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), lock = read('package-lock.json');
  assert.match(VERSION, /^\d+\.\d{4}$/);
  const [main, step] = VERSION.split('.'), npm = `${main}.0.${+step}`; assert.deepEqual([read('package.json').version, lock.version, lock.packages[''].version], [npm, npm, npm]);
});
