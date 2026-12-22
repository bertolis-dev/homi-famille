// Relais de la maison : lit École Directe depuis la connexion de la famille et envoie notes et devoirs à HOMI.
// Les codes École Directe restent sur cet ordinateur ; HOMI ne reçoit que les informations scolaires.
import http from 'node:http';
import { EcoleDirecte } from '../server/school/ecoledirecte.js';
import { SchoolChallenge, SchoolError } from '../server/school/common.js';
const EVERY = 15 * 60e3, DAY = 864e5;

export function createRelay({ api, box, page = '', version = '', latest = async () => null, site = '', client = (s) => new EcoleDirecte(s), autostart = null, now = () => new Date() }) {
  let cfg = box.load(), ed = null, ask = null, busy = false, retry = 0, stop = '', message = '', last = 0, seen = 0, newer = false; const kept = {};
  const online = async (path, body) => {
    let r, j; try { r = await fetch(`${api}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Homi': '1', ...(cfg.token && { 'X-Relais': cfg.token }) }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); } catch { throw new Error('HOMI est injoignable. Vérifiez la connexion Internet.'); }
    j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'HOMI a refusé la demande.'), { status: r.status }); return j;
  };
  const keep = () => { const { username, password, uuid, cn, cv, students } = ed.secret(); cfg.school = { username, password, uuid, cn, cv, students }; box.save(cfg); };
  const forget = () => { cfg = {}; ed = ask = null; stop = message = ''; last = retry = 0; for (const k in kept) delete kept[k]; box.clear(); };
  // Un refus d'École Directe arrête les essais : insister ferait bloquer le compte.
  async function trouble(e) {
    if (e instanceof SchoolChallenge) { ask = e; stop = 'École Directe pose à nouveau sa question de sécurité.'; } else if (e.reconnect) stop = e.message;
    message = stop || (e instanceof SchoolError || e.status ? e.message : 'Lecture impossible pour le moment. Nouvel essai bientôt.');
    retry = Date.now() + (e.wait || EVERY);
    await online('relais/envoi', { status: stop ? 'reconnect' : 'error', message: stop ? `À régler sur l’ordinateur de la maison : ${stop}` : message }).catch(() => {});
  }
  async function round(force) {
    if (Date.now() - seen > DAY) { seen = Date.now(); latest().then((v) => { newer = !!v && v !== version; }); }
    if (busy || !cfg.token || !cfg.school || stop || ask) return;
    const h = now().getHours(); if (!force && (h < 6 || h >= 23 || Date.now() < retry || Date.now() - last < EVERY - 30e3)) return;
    busy = true;
    try {
      ed ??= client({ ...cfg.school });
      const students = [];
      for (const s of cfg.school.students || []) students.push({ ...s, data: kept[s.ext] = await ed.read(s.ext, kept[s.ext]) });
      await online('relais/envoi', { status: 'ok', students }); last = Date.now(); message = ''; retry = 0;
    } catch (e) { if (e.status === 401) { forget(); message = 'Ce relais a été retiré dans HOMI. Entrez un nouveau code pour le relier.'; } else await trouble(e); }
    busy = false;
  }
  const done = () => { ask = null; stop = message = ''; retry = 0; keep(); round(true); return {}; };
  const enter = async (run) => { try { await run(); } catch (e) { if (e instanceof SchoolChallenge) { ask = e; return {}; } throw e; } return done(); };
  const routes = {
    etat: () => ({ version, newer: newer ? site : null, paired: !!cfg.token, family: cfg.family, connected: !!cfg.school, students: (cfg.school?.students || []).map((s) => s.name), question: ask && { text: ask.challenge.question, choices: ask.challenge.choices }, busy, stop, message, last, autostart: autostart?.on() ?? null }),
    lier: async (b) => { const r = await online('relais/lier', { code: String(b.code || '') }); cfg = { ...cfg, token: r.token, family: r.family }; box.save(cfg); message = ''; round(true); return {}; },
    connexion: async (b) => {
      if (!cfg.token) throw new Error('Reliez d’abord ce relais à HOMI.'); if (!b.username || !b.password) throw new Error('Indiquez l’identifiant et le mot de passe.');
      ask = null; ed = client({ username: String(b.username).trim(), password: String(b.password), ...(cfg.school?.username === String(b.username).trim() && { uuid: cfg.school.uuid, cn: cfg.school.cn, cv: cfg.school.cv }) }); return enter(() => ed.connect());
    },
    reponse: async (b) => { if (!ask) throw new Error('La question a expiré. Recommencez la connexion.'); const { state } = ask; ask = null; return enter(() => ed.answer(state, b.n)); },
    maintenant: async () => { if (Date.now() - last < 60e3) return {}; await round(true); return {}; },
    demarrage: (b) => { autostart?.set(!!b.on); return {}; },
    oublier: async () => { await online('relais/oublier', {}).catch(() => {}); forget(); return {}; },
  };
  const server = http.createServer(async (req, res) => {
    const send = (s, body, type = 'application/json') => { res.writeHead(s, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" }); res.end(body); };
    // Réservé à cet ordinateur : ni un autre site ouvert dans le navigateur, ni un autre appareil ne peut parler au relais.
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host || '')) return send(403, '{}');
    if (req.method === 'GET' && req.url === '/') return send(200, page, 'text/html');
    const name = req.url.slice(1); if (req.method !== 'POST' || req.headers['x-homi'] !== '1' || !Object.hasOwn(routes, name)) return send(404, '{}');
    try { let t = ''; for await (const c of req) if ((t += c).length > 5000) throw new Error('Demande trop longue.'); send(200, JSON.stringify(await routes[name](JSON.parse(t || '{}')))); }
    catch (e) { if (!e.status && !(e instanceof SchoolError) && !(e.constructor === Error)) console.error('[relais]', e.name); send(422, JSON.stringify({ error: e instanceof SyntaxError ? 'Demande illisible.' : e.message })); }
  });
  return { server, round, state: routes.etat };
}
