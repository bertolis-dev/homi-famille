// Réunit le serveur en un seul fichier pour Supabase : npm run fonction
import { build } from 'esbuild';
import { builtinModules } from 'node:module';
// Deno exige « node:net » là où les bibliothèques écrivent « net ».
const prefix = { name: 'node', setup: (b) => b.onResolve({ filter: /^[a-z_]+(\/promises)?$/ }, (a) => (builtinModules.includes(a.path) ? { path: `node:${a.path}`, external: true } : undefined)) };
await build({ entryPoints: ['server/supabase.js'], outfile: 'supabase/functions/homi/index.js', bundle: true, plugins: [prefix], format: 'esm', platform: 'node', target: 'es2023', define: { global: 'globalThis' }, charset: 'utf8', legalComments: 'inline', inject: ['scripts/globales.js'],
  banner: { js: '// Fichier généré par « npm run fonction » à partir de server/. Ne pas modifier ici. Licence : GPL-3.0-or-later.\nimport { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } });
