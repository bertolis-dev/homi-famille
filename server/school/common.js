// Erreurs communes aux connecteurs. « reconnect » : on arrête d'essayer, un parent doit agir
// (relancer un mot de passe refusé finirait par bloquer le compte de l'école).
export class SchoolError extends Error {
  constructor(message, { reconnect = false, wait = 0 } = {}) { super(message); this.reconnect = reconnect; this.wait = wait; }
}
// Étape intermédiaire : question de sécurité, code PIN… `state` permet de reprendre plus tard,
// éventuellement sur un autre serveur, avec client.answer(state, réponse).
export class SchoolChallenge extends Error {
  constructor(challenge, state) { super('challenge'); this.challenge = challenge; this.state = state; }
}
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ugrave: 'ù', ucirc: 'û', ocirc: 'ô', icirc: 'î', iuml: 'ï', euml: 'ë', Eacute: 'É', Agrave: 'À', oelig: 'œ', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', euro: '€', deg: '°', times: '×', bull: '•' };
export const plain = (html) => String(html ?? '')
  .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<li[^>]*>/gi, '• ').replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? +s : null;
};
export const nice = (s) => { s = String(s ?? '').trim(); return s && s === s.toUpperCase() && s.length > 4 ? s[0] + s.slice(1).toLowerCase() : s; };
export const b64 = (s) => Buffer.from(String(s ?? ''), 'base64').toString('utf8');
