// Range les accès dans un fichier que seule la session Windows de la personne peut relire (protection DPAPI).
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
const win = process.platform === 'win32';
// Le contenu passe par l'entrée du programme, jamais dans la ligne de commande.
function dpapi(way, text) {
  const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${way}($b,$null,'CurrentUser')))`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { input: text, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.status !== 0 || !r.stdout) throw new Error('Windows n’a pas pu protéger les accès.');
  return r.stdout;
}
export const vault = (file) => ({
  load() {
    if (!existsSync(file)) return {};
    try { const t = readFileSync(file, 'utf8'); return JSON.parse(win ? Buffer.from(dpapi('Unprotect', t), 'base64').toString('utf8') : t); } catch { return {}; }
  },
  save(v) {
    const t = JSON.stringify(v); mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, win ? dpapi('Protect', Buffer.from(t).toString('base64')) : t, { mode: 0o600 }); if (!win) chmodSync(file, 0o600);
  },
  clear() { rmSync(file, { force: true }); },
});
