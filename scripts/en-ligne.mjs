// Installe ou met à jour le serveur en ligne : npm run en-ligne -- <référence du projet Supabase>
// Il faut s'être connecté une fois avec « npx supabase login ».
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const ref = process.argv[2] || '', file = 'data/en-ligne.env';
if (!/^[a-z]{20}$/.test(ref)) { console.error('Indiquez la référence du projet : les 20 lettres de https://<référence>.supabase.co'); process.exit(1); }
// Créés une seule fois : changer HOMI_KEY rendrait illisibles les documents et les accès scolaires.
if (!existsSync(file)) { mkdirSync('data', { recursive: true }); writeFileSync(file, `HOMI_KEY=${randomBytes(32).toString('hex')}\nHOMI_CODE=${randomBytes(9).toString('hex')}\n`, { mode: 0o600 }); }
// Tous les arguments sont fixes ou vérifiés ci-dessus : le passage par l'interpréteur est sans risque.
const run = (cmd) => { console.log(`> ${cmd}`); if (spawnSync(cmd, { stdio: 'inherit', shell: true }).status !== 0) process.exit(1); };
run('node scripts/fonction.mjs');
run(`npx supabase@3 secrets set --env-file ${file} --remote=${ref} --yes`);
run(`npx supabase@3 functions deploy homi --no-verify-jwt --use-api --remote=${ref} --yes`);
const url = `https://${ref}.supabase.co/functions/v1/homi`, r = await fetch(`${url}/sante`).catch(() => null);
console.log(r?.ok ? `Le serveur répond : ${url}` : `Le serveur ne répond pas encore (${r?.status ?? 'injoignable'}). Regardez les journaux de la fonction « homi » dans Supabase.`);
console.log(`HOMI_KEY et HOMI_CODE sont dans ${file}. Gardez-en une copie en lieu sûr.`);
