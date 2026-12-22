// Vue d'une seule famille sur la base. Chaque requête doit contenir « :fam », remplacé ici par la famille
// de la personne connectée : une requête qui l'oublie échoue au lieu de montrer les données des autres.
export function scoped(store, family) {
  if (typeof family !== 'string' || !family) throw new Error('Famille inconnue');
  const bind = (sql, a) => {
    if (!sql.includes(':fam')) throw new Error(`Requête sans famille : ${sql.slice(0, 60)}`);
    let i = 0; const out = [];
    const q = sql.replace(/\?|:fam\b/g, (m) => { out.push(m === '?' ? a[i++] : family); return '?'; });
    return [q, ...out];
  };
  const view = (s) => ({ raw: s, get: (sql, ...a) => s.get(...bind(sql, a)), all: (sql, ...a) => s.all(...bind(sql, a)), run: (sql, ...a) => s.run(...bind(sql, a)) });
  const { seal, open, sign, sealJson, openJson, field, getFile, delFile } = store;
  return { family, ...view(store), seal, open, sign, sealJson, openJson, field, getFile, delFile, tx: (fn) => store.tx((t) => fn(view(t))), putFile: (id, buf, t) => store.putFile(id, buf, t?.raw) };
}
