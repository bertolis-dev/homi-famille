// Connecteur Pronote, via la bibliothèque libre Pawnote. Aucun mot de passe n'est conservé :
// Pronote remet un jeton à usage unique, renouvelé à chaque connexion.
import crypto from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import * as P from '@blockshub/pawnote-lts';
import { SchoolError, SchoolChallenge, plain } from './common.js';
import { currentPeriod } from './ecoledirecte.js';
import { iso, isoTime, today, addDays, monday, toDate } from '../../public/js/dates.js';

export function checkUrl(input) {
  let u; try { u = new URL(/^https?:/i.test(input) ? input : `https://${input}`); } catch { throw new SchoolError('Cette adresse Pronote n’est pas valide.'); }
  // Le serveur va ouvrir cette adresse : on refuse tout ce qui viserait le réseau de la maison.
  if (u.protocol !== 'https:' || u.port || u.username || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|lan|home|internal|localhost)$/i.test(u.hostname))
    throw new SchoolError('L’adresse doit ressembler à https://0123456a.index-education.net/pronote/');
  return u.href;
}
function explain(e) {
  if (e instanceof SchoolError || e instanceof SchoolChallenge) return e;
  const is = (...c) => c.some((k) => e instanceof P[k]);
  if (is('BadCredentialsError')) return new SchoolError('Pronote a refusé ces identifiants. Si vous passez par un ENT ou ÉduConnect, utilisez plutôt le QR code.', { reconnect: true });
  if (is('AccessDeniedError', 'AccountDisabledError', 'AuthenticateError')) return new SchoolError('Pronote refuse l’accès à ce compte. Reconnectez-le.', { reconnect: true });
  if (is('SuspendedIPError', 'RateLimitedError')) return new SchoolError('Pronote a suspendu les connexions quelque temps. Prochain essai dans deux heures.', { wait: 72e5 });
  if (is('PageUnavailableError', 'BusyPageError', 'ServerSideError')) return new SchoolError('Le Pronote de l’établissement est indisponible pour le moment.');
  return new SchoolError('Pronote ne répond pas comme prévu. Nouvel essai bientôt.');
}
// Un compte parent doit préciser l'enfant dans chaque demande, sinon Pronote refuse l'accès et ferme la session.
// Pawnote 1.6.4 l'oublie (BlocksHub/Pawnote-LTS, problème nº 5) : on l'ajoute juste avant l'envoi.
const md5 = (b) => crypto.createHash('md5').update(b).digest();
export function nameChild(content, { information: i, userResource: r }) {
  const env = JSON.parse(content), field = 'dataSec' in env ? 'dataSec' : 'donneesSec', key = md5(Buffer.from(i.aesKey, 'latin1')), iv = md5(Buffer.from(i.aesIV, 'latin1'));
  let d = env[field];
  if (!i.skipEncryption) { const c = crypto.createDecipheriv('aes-128-cbc', key, iv); d = Buffer.concat([c.update(d, 'hex'), c.final()]); if (i.skipCompression) d = d.toString('utf8'); }
  if (!i.skipCompression) d = Buffer.from(inflateRawSync(typeof d === 'string' ? Buffer.from(d, 'hex') : d).toString('latin1'), 'hex').toString('utf8');
  const packed = typeof d === 'string'; if (packed) d = JSON.parse(d);
  const sign = d.Signature || d._Signature_; if (!sign) return content;
  sign.membre = { N: r.id, G: r.kind };
  if (!i.skipCompression) d = deflateRawSync(Buffer.from(Buffer.from(JSON.stringify(d), 'utf8').toString('hex'), 'latin1'), { level: 6 }); else if (packed) d = Buffer.from(JSON.stringify(d), 'utf8');
  if (!i.skipEncryption) { const c = crypto.createCipheriv('aes-128-cbc', key, iv); d = Buffer.concat([c.update(d), c.final()]).toString('hex'); } else if (Buffer.isBuffer(d)) d = d.toString('hex');
  env[field] = d; return JSON.stringify(env);
}
function withChild(session) {
  const send = session.fetcher;
  if (send) session.fetcher = (q) => send(session.user && session.userResource && session.information.accountKind === P.AccountKind.PARENT && q.content ? { ...q, content: nameChild(q.content, session) } : q);
  return session;
}
const points = (g) => (g && g.kind === P.GradeKind.Grade && Number.isFinite(g.points) ? g.points : null);
const KIND_TEXT = { 1: 'Absent', 2: 'Dispensé', 3: 'Non noté', 4: 'Inapte', 5: 'Non rendu', 6: 'Absent (0)', 7: 'Non rendu (0)', 8: 'Félicitations' };

export class Pronote {
  constructor(secret, lib = P) { this.s = { device: crypto.randomUUID(), ...secret }; this.lib = lib; }
  // `save` est appelé dès que le nouveau jeton arrive : le perdre obligerait à tout reconnecter.
  async start(save) {
    const L = this.lib, session = withChild(L.createSessionHandle());
    let r;
    try {
      const deviceUUID = this.s.device;
      if (this.s.qr) {
        checkUrl(this.s.qr.url);
        try { r = await L.loginQrCode(session, { deviceUUID, pin: this.s.pin, qr: this.s.qr }); }
        catch (e) {
          // Un mauvais code à 4 chiffres fait échouer le déchiffrement avec des erreurs variées.
          if (['SecurityError', 'SuspendedIPError', 'RateLimitedError', 'PageUnavailableError', 'BusyPageError'].some((k) => e instanceof P[k]) || e instanceof TypeError) throw e;
          throw new SchoolError('QR code refusé : il expire au bout de dix minutes et le code à 4 chiffres doit être le bon. Générez-en un nouveau.', { reconnect: true });
        }
      } else if (this.s.token) r = await L.loginToken(session, { url: checkUrl(this.s.url).replace(/\/$/, ''), kind: this.s.kind, username: this.s.username, token: this.s.token, deviceUUID, navigatorIdentifier: this.s.navigator });
      else r = await L.loginCredentials(session, { url: checkUrl(this.s.url), kind: this.s.kind, username: this.s.username, password: this.s.password, deviceUUID });
    } catch (e) {
      if (e instanceof P.SecurityError) return this.security(session, e.handle, save);
      throw explain(e);
    }
    await this.keep(session, r, save);
  }
  async keep(session, r, save) {
    this.session = session;
    this.s = { device: this.s.device, url: r.url, kind: r.kind, username: r.username, token: r.token, navigator: r.navigatorIdentifier };
    await save?.(this.s);
  }
  security(session, handle, save) {
    if (handle.shouldCustomPassword || handle.shouldCustomDoubleAuth)
      throw new SchoolError('Pronote attend que vous choisissiez votre mode de sécurité. Connectez-vous une fois sur le site Pronote, puis revenez ici.', { reconnect: true });
    if (!handle.shouldEnterPIN) return this.finish(session, handle, undefined, save);
    throw new SchoolChallenge({ type: 'pin', question: 'Saisissez le code PIN de sécurité de votre compte Pronote.' },
      pack({ information: session.information, instance: session.instance, handle: { shouldEnterPIN: true, context: handle.context } }));
  }
  async answer(state, pin) {
    const { handle, ...rest } = unpack(state);
    await this.finish(withChild(Object.assign(this.lib.createSessionHandle(), rest)), handle, String(pin ?? ''));
  }
  async finish(session, handle, pin, save) {
    const L = this.lib;
    try {
      if (handle.shouldEnterPIN && !(await L.securityCheckPIN(session, pin))) throw new SchoolError('Code PIN Pronote incorrect.', { reconnect: true });
      await L.securitySave(session, handle, { pin, deviceName: 'HOMI' });
      const { authentication, identity, initialUsername } = handle.context;
      await this.keep(session, await L.finishLoginManually(session, authentication, identity, initialUsername), save);
    } catch (e) { throw explain(e); }
  }
  async connect(save) { await this.start(save); return this.students(); }
  students() { return this.session.user.resources.map((r) => ({ ext: String(r.id), name: r.name, class: r.className || '', school: r.establishmentName || '' })); }
  async read(ext, previous, save) {
    if (!this.session) await this.start(save);
    const L = this.lib, s = this.session;
    // L'identifiant interne d'un élève peut changer d'une session à l'autre : le nom prend le relais.
    const res = s.user.resources.find((r) => String(r.id) === ext) || s.user.resources.find((r) => r.name === previous?.studentName) || (s.user.resources.length === 1 && s.user.resources[0]);
    if (!res) throw new SchoolError('Cet enfant n’apparaît plus sur le compte Pronote.');
    L.use(s, res);
    const out = { ...previous, studentName: res.name }, missing = [], now = today();
    const part = async (label, fn) => { try { Object.assign(out, await fn()); } catch (e) { const x = explain(e); if (x.reconnect || x.wait) throw x; missing.push(label); } };
    const tab = res.tabs.get(P.TabLocation.Grades);
    await part('notes', async () => {
      const all = tab?.periods || [];
      const used = all.filter((p) => /trimestre|semestre/i.test(p.name));
      const list = used.length ? used : tab?.defaultPeriod ? [tab.defaultPeriod] : all.slice(0, 1);
      const periods = list.map((p) => ({ id: p.name, name: p.name, start: iso(p.startDate), end: iso(p.endDate) }));
      const r = { periods, current: currentPeriod(periods, now), averages: [], overall: [], grades: [] };
      for (const p of list.filter((p) => iso(p.startDate) <= now)) addOverview(r, p.name, await L.gradesOverview(s, p));
      return r;
    });
    await part('devoirs', async () => ({ homework: (await L.assignmentsFromIntervals(s, toDate(addDays(now, -7)), toDate(addDays(now, 21)))).map((h) => ({
      // Pas d'identifiant stable d'une session à l'autre : on en dérive un du contenu.
      id: digest(h.subject.name, iso(h.deadline), h.description), subject: h.subject.name, due: iso(h.deadline), given: '', text: plain(h.description), test: /contrôle|évaluation|interro|\bDS\b/i.test(plain(h.description)), done: !!h.done })) }));
    await part('emploi du temps', async () => {
      const t = await L.timetableFromIntervals(s, toDate(monday(now)), toDate(addDays(monday(now), 13)));
      L.parseTimetable(s, t, { withSuperposedCanceledClasses: false, withCanceledClasses: true, withPlannedClasses: true });
      return { lessons: t.classes.filter((c) => c.is === 'lesson').map((c) => ({
        id: digest(isoTime(c.startDate), c.subject?.name), subject: c.subject?.name || 'Cours', start: isoTime(c.startDate), end: isoTime(c.endDate), room: c.classrooms.join(', '), teacher: c.teacherNames.join(', '),
        cancelled: !!c.canceled, changed: !!c.status && !c.canceled, status: c.status || (c.canceled ? 'Annulé' : '') })) };
    });
    const nb = res.tabs.get(P.TabLocation.Notebook);
    await part('vie scolaire', async () => {
      const list = (nb?.periods || []).filter((p) => iso(p.startDate) <= now), p = nb?.defaultPeriod || list.at(-1);
      if (!p) return { absences: [] };
      const n = await L.notebook(s, p);
      return { absences: [
        ...n.absences.map((a) => ({ id: digest('a', isoTime(a.startDate)), type: 'Absence', date: iso(a.startDate), label: a.hoursMissed || a.minutesMissed ? `${a.hoursMissed} h ${String(a.minutesMissed || 0).padStart(2, '0')} de cours` : '', reason: a.reason || '', justified: !!a.justified })),
        ...n.delays.map((a) => ({ id: digest('r', isoTime(a.date)), type: 'Retard', date: iso(a.date), label: `${a.minutes} min`, reason: a.reason || '', justified: !!a.justified })),
        ...n.punishments.map((a) => ({ id: digest('p', isoTime(a.dateGiven), a.title), type: 'Sanction', date: iso(a.dateGiven), label: a.title, reason: (a.reasons || []).join(', '), justified: true }))] };
    });
    if (missing.length === 4) { this.session = null; throw new SchoolError('Pronote n’a renvoyé aucune donnée. Nouvel essai bientôt.'); }
    out.missing = missing;
    return out;
  }
  secret() { return this.s; }
}
// La session en attente contient des dates, que JSON ne sait pas relire seul.
const pack = (o) => JSON.stringify(o, function (k, v) { return this[k] instanceof Date ? { $date: +this[k] } : v; });
const unpack = (s) => JSON.parse(s, (k, v) => (v && typeof v === 'object' && '$date' in v ? new Date(v.$date) : v));
const digest = (...a) => crypto.createHash('sha1').update(a.join('|')).digest('base64url').slice(0, 16);
function addOverview(r, period, o) {
  if (points(o.overallAverage) !== null) r.overall.push({ period, avg: points(o.overallAverage), classAvg: points(o.classAverage) });
  for (const a of o.subjectsAverages) if (points(a.student) !== null)
    r.averages.push({ period, subject: a.subject.name, avg: points(a.student), classAvg: points(a.class_average), out: points(a.outOf) || 20 });
  for (const g of o.grades) r.grades.push({
    id: digest(period, g.subject.name, iso(g.date), g.comment, g.coefficient, g.outOf?.points), subject: g.subject.name, title: plain(g.comment) || 'Évaluation', date: iso(g.date), period,
    value: points(g.value), text: points(g.value) !== null ? String(g.value.points).replace('.', ',') : KIND_TEXT[g.value?.kind] || '—', out: points(g.outOf) || 20, coef: g.coefficient ?? 1,
    counts: !g.isOptional && !g.isBonus, classAvg: points(g.average), min: points(g.min), max: points(g.max), comment: plain(g.commentaireSurNote || '') });
}
