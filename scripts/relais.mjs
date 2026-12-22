// Fabrique « HOMI Relais.exe » (Windows), qui contient tout le nécessaire : node scripts/relais.mjs [dossier]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { VERSION } from '../relais/version.js';
if (process.platform !== 'win32') throw new Error('À lancer sous Windows.');
const out = process.argv[2] || '_relais', at = (f) => join(out, f), exe = at('HOMI Relais.exe'); mkdirSync(out, { recursive: true });
await build({ entryPoints: ['relais/index.js'], outfile: at('relais.cjs'), bundle: true, format: 'cjs', platform: 'node', target: 'node24', charset: 'utf8', logOverride: { 'empty-import-meta': 'silent' }, define: { HOMI_PAGE: JSON.stringify(readFileSync('relais/page.html', 'utf8')) } });
writeFileSync(at('sea.json'), JSON.stringify({ main: at('relais.cjs'), output: at('relais.blob'), disableExperimentalSEAWarning: true }));
const run = (...a) => { const r = spawnSync(process.execPath, a, { stdio: 'inherit' }); if (r.status !== 0) process.exit(1); };
run('--experimental-sea-config', at('sea.json'));
const b = readFileSync(process.execPath), opt = b.readUInt32LE(0x3c) + 24, sec = opt + 112 + 4 * 8;
if (b.readUInt16LE(opt) !== 0x20b) throw new Error('Node 64 bits attendu.');
b.writeUInt16LE(2, opt + 68); // programme sans fenêtre noire
const pos = b.readUInt32LE(sec), size = b.readUInt32LE(sec + 4); b.writeUInt32LE(0, sec); b.writeUInt32LE(0, sec + 4); // l'ancienne signature ne vaut plus
writeFileSync(exe, pos && pos + size >= b.length ? b.subarray(0, pos) : b);
run(join(createRequire(import.meta.url).resolve('postject'), '../cli.js'), exe, 'NODE_SEA_BLOB', at('relais.blob'), '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2');
// Icône : une image PNG derrière un en-tête d'icône Windows.
const png = readFileSync('public/icone-192.png'), h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h[6] = h[7] = 192; h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
writeFileSync(at('homi.ico'), Buffer.concat([h, png])); writeFileSync(at('version.iss'), `#define Version "${VERSION}"\n`);
console.log(`Prêt : ${exe} (version ${VERSION})`);
