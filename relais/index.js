// Lancement : programme installé sous Windows, ou « npm run relais ». Avec --discret, la page ne s'ouvre pas.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRelay } from './relais.js';
import { vault } from './coffre.js';
import { VERSION } from './version.js';
// Dans le programme installé, la page est incluse et les accès vont dans le dossier de la personne.
const packed = typeof HOMI_PAGE === 'string', win = process.platform === 'win32';
const root = packed ? '' : fileURLToPath(new URL('..', import.meta.url)), page = packed ? HOMI_PAGE : readFileSync(join(root, 'relais', 'page.html'), 'utf8');
const PORT = 4322, url = `http://localhost:${PORT}/`, site = 'https://bertolis-dev.github.io/homi-famille/';
const api = process.env.HOMI_SERVEUR || 'https://fjomfmijiwkgoxuzosea.supabase.co/functions/v1/homi';
if (!/^https:\/\//.test(api) && !/^http:\/\/(localhost|127\.0\.0\.1):\d+/.test(api)) throw new Error('HOMI_SERVEUR doit commencer par https://');
const show = () => { if (!process.argv.includes('--discret') && win) spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref(); };
// « Démarrer avec Windows ». Programme installé : la liste de démarrage de Windows. Version de travail : un petit lanceur sans fenêtre.
const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', NAME = 'HOMI Relais', reg = (...a) => spawnSync('reg.exe', a, { windowsHide: true, stdio: 'ignore' }).status === 0;
const link = process.env.APPDATA && join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/HOMI Relais.vbs'), q = (s) => `""${s}""`;
const autostart = !win ? null : packed
  ? { on: () => reg('query', KEY, '/v', NAME), set: (v) => { if (v) reg('add', KEY, '/v', NAME, '/t', 'REG_SZ', '/d', `"${process.execPath}" --discret`, '/f'); else reg('delete', KEY, '/v', NAME, '/f'); } }
  : link ? { on: () => existsSync(link), set: (v) => { if (v) writeFileSync(link, `\ufeffCreateObject("WScript.Shell").Run "${q(process.execPath)} ${q(join(root, 'relais', 'index.js'))} --discret", 0, False\r\n`, 'utf16le'); else rmSync(link, { force: true }); } } : null;
// Une fois par jour, on regarde seulement s'il existe un installateur plus récent ; rien n'est téléchargé tout seul.
const latest = async () => { try { return (await (await fetch(`${site}relais.json`, { signal: AbortSignal.timeout(15000) })).json()).version; } catch { return null; } };
const relay = createRelay({ api, page, version: VERSION, latest, site: `${site}ordinateur.html`, box: vault(process.env.HOMI_COFFRE || (packed && win ? join(process.env.LOCALAPPDATA, 'HOMI Relais', 'relais.coffre') : join(root || process.cwd(), 'data', 'relais.coffre'))), autostart });
relay.server.on('error', (e) => { if (e.code === 'EADDRINUSE') { console.log('HOMI Relais est déjà ouvert.'); show(); setTimeout(() => process.exit(), 500); } else throw e; });
relay.server.listen(PORT, '127.0.0.1', () => { console.log(`HOMI Relais est ouvert : ${url}\nLaissez cette fenêtre ouverte, ou choisissez « Démarrer avec Windows » dans la page.`); show(); relay.round(); setInterval(() => relay.round(), 60e3); });
