// Connecteur École Directe (API privée de l'application officielle, non documentée par l'éditeur).
import crypto from 'node:crypto';
import { SchoolError, SchoolChallenge, plain, num, nice, b64 } from './common.js';
import { today, addDays, monday } from '../../public/js/dates.js';

const V = '8.1.0';
const UA = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EDMOBILE v${V}`;
const EXPIRED = [401, 520, 525];
// École Directe ferme sa porte à certains hébergeurs : la demande est refusée avant même de regarder le mot de passe.
const refused = (res) => { if (res.status === 403) throw new SchoolError('École Directe refuse les demandes venant du serveur de HOMI. Vos codes ne sont pas en cause : inutile de les changer ou de réessayer.', { wait: 864e5 }); };

export class EcoleDirecte {
  constructor(secret, { base = 'https://api.ecoledirecte.com/v3', fetcher = fetch } = {}) {
    this.s = { uuid: crypto.randomUUID(), ...secret }; this.base = base; this.fetch = fetcher;
  }
  async post(path, body = {}, params = {}) {
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries({ ...params, v: V })) url.searchParams.set(k, v);
    const headers = { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' };
    if (this.s.token) headers['X-Token'] = this.s.token;
    if (this.twofa) headers['2FA-Token'] = this.twofa;
    if (this.gtk) { headers['X-GTK'] = this.gtk; headers.Cookie = `GTK=${this.gtk}`; }
    let res, json;
    try { res = await this.fetch(url, { method: 'POST', headers, body: 'data=' + encodeURIComponent(JSON.stringify(body)), signal: AbortSignal.timeout(20000) }); }
    catch { throw new SchoolError('École Directe ne répond pas pour le moment.'); }
    if (res.status === 429) throw new SchoolError('École Directe demande de ralentir. Prochain essai dans deux heures.', { wait: 72e5 });
    refused(res);
    try { json = await res.json(); } catch { throw new SchoolError('École Directe a renvoyé une réponse illisible.'); }
    this.twofa = res.headers.get('2fa-token') || this.twofa;
    const token = res.headers.get('x-token') || json.token;
    if (token) this.s.token = token;
    return json;
  }
  async login() {
    this.s.token = this.twofa = this.gtk = undefined;
    let door;
    try {
      const r = door = await this.fetch(`${this.base}/login.awp?gtk=1&v=${V}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      this.gtk = r.headers.getSetCookie().map((c) => /^GTK=([^;]+)/.exec(c)?.[1]).find(Boolean);
    } catch { throw new SchoolError('École Directe ne répond pas pour le moment.'); }
    refused(door); // le mot de passe n'est alors pas envoyé
    const { cn = '', cv = '' } = this.s;
    const r = await this.post('/login.awp', { identifiant: this.s.username, motdepasse: this.s.password, isReLogin: false, uuid: this.s.uuid, cn, cv, fa: cn ? [{ cn, cv }] : [] });
    if (r.code === 250) return this.question();
    this.gtk = undefined;
    if (r.code === 200) { this.s.students = this.findStudents(r.data?.accounts || []); return; }
    if (r.code === 505) throw new SchoolError('Identifiant ou mot de passe refusé par École Directe.', { reconnect: true });
    if (r.code === 202 || r.code === 240) throw new SchoolError('École Directe attend une action de votre part : connectez-vous une fois sur ecoledirecte.com, puis revenez ici.', { reconnect: true });
    throw new SchoolError(plain(r.message) || `Connexion refusée par École Directe (code ${r.code}).`, { reconnect: true });
  }
  async question() {
    const r = await this.post('/connexion/doubleauth.awp', {}, { verbe: 'get' });
    if (r.code !== 200) throw new SchoolError('La question de sécurité d’École Directe est indisponible. Réessayez plus tard.');
    const raw = r.data.propositions;
    throw new SchoolChallenge({ type: 'choice', question: plain(b64(r.data.question)), choices: raw.map((c) => plain(b64(c))) }, { raw, twofa: this.twofa, gtk: this.gtk });
  }
  async answer({ raw, twofa, gtk }, n) {
    if (raw[n] === undefined) throw new SchoolError('Réponse invalide.');
    this.twofa = twofa; this.gtk = gtk;
    const a = await this.post('/connexion/doubleauth.awp', { choix: raw[n] }, { verbe: 'post' });
    if (a.code !== 200) throw new SchoolError('Mauvaise réponse à la question de sécurité. Recommencez la connexion.', { reconnect: true });
    this.s.cn = a.data.cn; this.s.cv = a.data.cv;
    try { await this.login(); }
    catch (e) { if (e instanceof SchoolChallenge) throw new SchoolError('École Directe n’a pas validé la vérification. Réessayez dans quelques minutes.', { reconnect: true }); throw e; }
  }
  // Compte famille : les enfants sont dans profile.eleves. Compte élève : c'est lui-même.
  findStudents(accounts) {
    const out = new Map();
    for (const a of accounts) {
      const list = a.typeCompte === 'E' ? [{ ...a, classe: a.profile?.classe, nomEtablissement: a.profile?.nomEtablissement || a.nomEtablissement }] : a.profile?.eleves || [];
      for (const e of list) out.set(String(e.id), { ext: String(e.id), name: [nice(e.prenom), nice(e.nom)].filter(Boolean).join(' '), class: e.classe?.libelle || '', school: e.nomEtablissement || a.nomEtablissement || '' });
    }
    if (!out.size) throw new SchoolError('Aucun élève trouvé sur ce compte École Directe.', { reconnect: true });
    return [...out.values()];
  }
  async connect() { await this.login(); return this.s.students; }
  async call(path, body) {
    let r = await this.post(path, body, { verbe: 'get' });
    if (EXPIRED.includes(r.code)) { await this.login(); r = await this.post(path, body, { verbe: 'get' }); }
    if (r.code === 200) return r.data;
    throw new SchoolError(plain(r.message) || `code ${r.code}`);
  }
  async read(ext, previous) {
    if (!this.s.token) await this.login();
    const out = { ...previous }, missing = [];
    const part = async (label, fn) => {
      try { Object.assign(out, await fn()); }
      catch (e) { if (e instanceof SchoolChallenge || e.reconnect || e.wait) throw e; missing.push(label); }
    };
    const now = today();
    await part('notes', async () => normalizeGrades(await this.call(`/eleves/${ext}/notes.awp`, { anneeScolaire: '' }), now));
    await part('devoirs', async () => {
      const index = await this.call(`/Eleves/${ext}/cahierdetexte.awp`, {}), details = {};
      for (const d of Object.keys(index || {}).filter((d) => d >= now && d <= addDays(now, 21)).sort())
        details[d] = await this.call(`/Eleves/${ext}/cahierdetexte/${d}.awp`, {});
      return { homework: normalizeHomework(index, details) };
    });
    await part('emploi du temps', async () => ({ lessons: normalizeLessons(await this.call(`/E/${ext}/emploidutemps.awp`, { dateDebut: monday(now), dateFin: addDays(monday(now), 13), avecTrous: false })) }));
    await part('vie scolaire', async () => ({ absences: normalizeAbsences(await this.call(`/eleves/${ext}/viescolaire.awp`, {})) }));
    if (missing.length === 4) throw new SchoolError('École Directe n’a renvoyé aucune donnée. Nouvel essai bientôt.');
    out.missing = missing;
    return out;
  }
  secret() { return this.s; }
}

export function normalizeGrades(d, now) {
  const periods = (d.periodes || []).filter((p) => !p.annuel && !p.examenBlanc).map((p) => ({ id: p.codePeriode || p.idPeriode, name: p.periode, start: p.dateDebut, end: p.dateFin }));
  const known = new Set(periods.map((p) => p.id));
  const averages = [], overall = [];
  for (const p of d.periodes || []) {
    const id = p.codePeriode || p.idPeriode, e = p.ensembleMatieres;
    if (!known.has(id) || !e) continue;
    if (num(e.moyenneGenerale) !== null) overall.push({ period: id, avg: num(e.moyenneGenerale), classAvg: num(e.moyenneClasse) });
    for (const m of e.disciplines || []) if (!m.groupeMatiere && num(m.moyenne) !== null)
      averages.push({ period: id, subject: nice(m.discipline), avg: num(m.moyenne), classAvg: num(m.moyenneClasse), out: 20 });
  }
  const grades = (d.notes || []).map((n) => ({
    id: String(n.id), subject: nice(n.libelleMatiere), title: plain(n.devoir), date: String(n.date || '').slice(0, 10),
    // Le code de période porte parfois un suffixe (A001R001 = relevé de la période A001).
    period: known.has(n.codePeriode) ? n.codePeriode : periods.find((p) => String(n.codePeriode).startsWith(p.id))?.id,
    value: n.enLettre ? null : num(n.valeur), text: String(n.valeur ?? '').trim(), out: num(n.noteSur) || 20, coef: num(n.coef) || 1, counts: !n.nonSignificatif,
    classAvg: num(n.moyenneClasse), min: num(n.minClasse), max: num(n.maxClasse), comment: plain(n.commentaire),
  }));
  return { periods, current: currentPeriod(periods, now), averages, overall, grades };
}
export const currentPeriod = (periods, now) => (periods.find((p) => p.start <= now && p.end >= now) || periods.filter((p) => p.start <= now).at(-1) || periods[0])?.id;
export function normalizeHomework(index, details = {}) {
  const out = [];
  for (const [due, list] of Object.entries(index || {})) {
    const full = new Map((details[due]?.matieres || []).filter((m) => m.aFaire).map((m) => [String(m.aFaire.idDevoir), m]));
    for (const h of Array.isArray(list) ? list : []) {
      if (h.aFaire === false) continue;
      const m = full.get(String(h.idDevoir));
      out.push({ id: String(h.idDevoir), subject: nice(h.matiere), due, given: h.donneLe || '', text: m ? plain(b64(m.aFaire.contenu)) : '', test: !!h.interrogation, done: !!h.effectue });
    }
  }
  return out;
}
export const normalizeLessons = (list) => (Array.isArray(list) ? list : []).filter((c) => !['CONGE', 'PERMANENCE'].includes(c.typeCours) && c.start_date).map((c) => ({
  id: String(c.id), subject: nice(c.matiere || c.text), start: c.start_date.replace(' ', 'T').slice(0, 16), end: c.end_date.replace(' ', 'T').slice(0, 16),
  room: c.salle || '', teacher: c.prof || '', cancelled: !!c.isAnnule, changed: !!c.isModifie && !c.isAnnule, status: c.isAnnule ? 'Annulé' : c.isModifie ? 'Modifié' : '',
}));
export const normalizeAbsences = (d) => [
  ...(d?.absencesRetards || []).map((a) => ({ id: `a${a.id}`, type: /retard/i.test(a.typeElement) ? 'Retard' : 'Absence', date: String(a.date).slice(0, 10), label: plain(a.displayDate || a.libelle), reason: plain(a.motif), justified: !!a.justifie })),
  ...(d?.sanctionsEncouragements || []).map((a) => ({ id: `s${a.id}`, type: /encourag/i.test(a.typeElement) ? 'Encouragement' : 'Sanction', date: String(a.date).slice(0, 10), label: plain(a.libelle), reason: plain(a.motif), justified: true })),
];
