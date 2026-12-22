// Prépare les pages pour GitHub Pages : node scripts/pages.mjs https://<projet>.supabase.co/functions/v1/homi [dossier]
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
const api = (process.argv[2] || '').replace(/\/$/, ''), out = process.argv[3] || '_site';
if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/homi$/.test(api) && !/^http:\/\/localhost:\d+\/homi$/.test(api)) throw new Error('Adresse du serveur attendue : https://<projet>.supabase.co/functions/v1/homi');
await rm(out, { recursive: true, force: true }); await cp('public', out, { recursive: true });
await writeFile(`${out}/js/config.js`, `export const API = ${JSON.stringify(api)};\n`);
const csp = `default-src 'self'; connect-src ${new URL(api).origin}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'`;
const page = await readFile(`${out}/index.html`, 'utf8');
await writeFile(`${out}/index.html`, page.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="no-referrer">\n<meta name="robots" content="noindex">`));
await writeFile(`${out}/.nojekyll`, '');
console.log(`Pages prêtes dans ${out}`);
