// Lancement : npm run relais (ou « HOMI Relais.cmd »). Avec --discret, la page ne s'ouvre pas.
import { spawn } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRelay } from './relais.js';
import { vault } from './coffre.js';
const PORT = 4322, url = `http://localhost:${PORT}/`, root = fileURLToPath(new URL('..', import.meta.url));
const api = process.env.HOMI_SERVEUR || 'https://fjomfmijiwkgoxuzosea.supabase.co/functions/v1/homi';
if (!/^https:\/\//.test(api) && !/^http:\/\/(localhost|127\.0\.0\.1):\d+/.test(api)) throw new Error('HOMI_SERVEUR doit commencer par https://');
const show = () => { if (!process.argv.includes('--discret') && process.platform === 'win32') spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref(); };
// « Démarrer avec Windows » : un petit lanceur sans fenêtre dans le dossier Démarrage, créé seulement sur demande.
const link = process.env.APPDATA && join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/HOMI Relais.vbs'), q = (s) => `""${s}""`;
const autostart = process.platform === 'win32' && link ? { on: () => existsSync(link), set: (v) => { if (v) writeFileSync(link, `\ufeffCreateObject("WScript.Shell").Run "${q(process.execPath)} ${q(join(root, 'relais', 'index.js'))} --discret", 0, False\r\n`, 'utf16le'); else rmSync(link, { force: true }); } } : null;
const relay = createRelay({ api, box: vault(join(root, 'data', 'relais.coffre')), autostart });
relay.server.on('error', (e) => { if (e.code === 'EADDRINUSE') { console.log('HOMI Relais est déjà ouvert.'); show(); setTimeout(() => process.exit(), 500); } else throw e; });
relay.server.listen(PORT, '127.0.0.1', () => { console.log(`HOMI Relais est ouvert : ${url}\nLaissez cette fenêtre ouverte, ou choisissez « Démarrer avec Windows » dans la page.`); show(); relay.round(); setInterval(() => relay.round(), 60e3); });
