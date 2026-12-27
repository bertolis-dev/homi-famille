// Famille fictive pour la démonstration (npm run demo). Aucune donnée réelle, base séparée.
// Connexion : parent « claire » / enfant « jules », mot de passe « demo-homi-2026 ».
import { addDays, addMonths, holidays, monday, today } from '../public/js/dates.js';
import { newId } from './crypto.js';
import { scoped } from './scope.js';
import { hashPassword } from './auth.js';

const SUBJ = { Lucie: ['Français', 'Mathématiques', 'Histoire-géographie', 'Anglais', 'SVT', 'Physique-chimie', 'EPS'], Jules: ['Français', 'Mathématiques', 'Histoire-géographie', 'Anglais', 'Technologie', 'Arts plastiques', 'EPS'] };
const LEVEL = { Lucie: [15.5, 12, 14.5, 16.5, 14, 11.5, 17], Jules: [11, 14.5, 12.5, 10.5, 15, 16, 15.5] };
const CLASSMOY = [12.4, 11.8, 12.9, 13.1, 12.6, 11.9, 14.8];
const TITLES = ['Rédaction', 'Contrôle chapitre 3', 'Étude de documents', 'Compréhension orale', 'Travaux pratiques', 'Interrogation', 'Épreuve pratique'];
const TEACH = ['Mme Morel', 'M. Lefort', 'Mme Baron', 'M. Hughes', 'Mme Sanchez', 'M. Petit', 'M. Roche'];
export const demoProvider = (secret) => ({
  connect: async () => {}, secret: () => ({ ...secret, students: [{ ext: '1', name: 'Lucie Martin', class: '3e B', school: 'Collège des Tilleuls' }, { ext: '2', name: 'Jules Martin', class: '5e A', school: 'Collège des Tilleuls' }] }),
  read: async (ext, old) => {
    const who = ext === '1' ? 'Lucie' : 'Jules', now = today(), mon = monday(now), subj = SUBJ[who];
    const grades = Array.from({ length: 21 }, (_, i) => {
      const k = (i * 3) % 7, wob = [0, 1.5, -1, 2, -2, 0.5, -0.5][(i * 5) % 7];
      return { id: `g${i}`, subject: subj[k], title: TITLES[k], date: addDays(now, -3 - i * 4), period: 'T1', value: Math.min(20, LEVEL[who][k] + wob), text: String(Math.min(20, LEVEL[who][k] + wob)).replace('.', ','), out: 20, coef: 1 + (i % 2), counts: true, classAvg: CLASSMOY[k], min: 5, max: 19, comment: i % 6 ? '' : 'Travail sérieux, continuez.' };
    });
    // Au second passage, une nouvelle note arrive : on voit ainsi la partie « Du nouveau ».
    if (old) grades.unshift({ ...grades[1], id: 'neuve', title: 'Évaluation de fin de chapitre', date: now, value: 16, text: '16', comment: 'Très bon travail.' });
    const lessons = [];
    for (let d = 0; d < 12; d++) if (d % 7 < 5 && !holidays(+addDays(mon, d).slice(0, 4))[addDays(mon, d)]) {
      const day = addDays(mon, d), hours = d % 7 === 2 ? [8, 9, 10, 11] : [8, 9, 10, 13, 14, 15];
      hours.forEach((h, i) => { const k = (d + i * 2 + (ext === '1' ? 0 : 3)) % 7, cancelled = d === 8 && i === 0;
        lessons.push({ id: `${day}-${h}`, subject: subj[k], start: `${day}T${String(h).padStart(2, '0')}:00`, end: `${day}T${String(h).padStart(2, '0')}:55`, room: `B${101 + k}`, teacher: TEACH[k], cancelled, changed: d === 3 && i === 2, status: cancelled ? 'Prof. absent' : d === 3 && i === 2 ? 'Salle modifiée' : '' }); });
    }
    const hw = [[1, 1, 'Exercices 12 à 15 page 84, sur le cahier.', false], [1, 0, 'Lire les chapitres 4 et 5 et noter trois questions.', false], [2, 3, 'Apprendre le vocabulaire de la leçon 6.', true], [3, 2, 'Compléter la carte des grandes découvertes.', false], [6, 4, 'Compte rendu du TP à rendre sur feuille.', false], [8, 1, 'Contrôle : théorème de Thalès.', true]];
    return { periods: [{ id: 'T1', name: 'Trimestre 1', start: addDays(now, -100), end: addDays(now, 20) }], current: 'T1',
      averages: subj.map((s, k) => ({ period: 'T1', subject: s, avg: LEVEL[who][k], classAvg: CLASSMOY[k], out: 20 })), overall: [{ period: 'T1', avg: ext === '1' ? 14.4 : 13.6, classAvg: 12.8 }], grades,
      homework: hw.map(([d, k, text, test], i) => ({ id: `h${i}`, subject: subj[k], due: addDays(now, d), given: now, text, test, done: false })), lessons,
      absences: ext === '2' ? [{ id: 'r1', type: 'Retard', date: addDays(now, -9), label: '10 min', reason: 'Transport', justified: true }] : [], missing: [] };
  },
});

export async function seed({ store: base, school }) {
  if (await base.get('SELECT 1 FROM families')) return;
  const store = scoped(base, newId());
  const pass = await hashPassword('demo-homi-2026'), id = {}, d = (n) => addDays(today(), n), mon = monday(today());
  await store.run('INSERT INTO families(id,name,created,seen) VALUES(:fam,?,?,?)', 'Martin', Date.now(), Date.now());
  for (const [i, [n, r, c, b, l]] of [['Claire', 'parent', 0, '1984-05-12', 'claire'], ['Thomas', 'parent', 1, '1982-09-30', 'thomas'], ['Lucie', 'enfant', 2, '2012-03-08', 'lucie'], ['Jules', 'enfant', 3, '2014-01-04', 'jules']].entries()) {
    id[n] = newId(); await store.run('INSERT INTO members(family,id,name,role,color,birth,login,pass,created) VALUES(:fam,?,?,?,?,?,?,?,?)', id[n], n, r, c, b, l, pass, `2026-01-0${i + 1}`);
  }
  const { Claire: C, Thomas: T, Lucie: L, Jules: J } = id;
  const todo = [], add = (kind, data) => { const k = newId(); todo.push([k, kind, JSON.stringify(data), C, Date.now(), Date.now()]); return k; };
  add('event', { title: 'Réunion d’équipe', members: [C], date: today(), time: '09:30', endTime: '11:00', type: 'Travail' });
  add('event', { title: 'Judo', members: [J], date: addDays(mon, 1), time: '17:30', endTime: '18:45', type: 'Activité', repeat: 'weekly', place: 'Dojo municipal', driver: T });
  add('event', { title: 'Danse', members: [L], date: addDays(mon, 2), time: '16:00', endTime: '17:30', type: 'Activité', repeat: 'weekly', place: 'Conservatoire', driver: C });
  add('event', { title: 'Orthodontiste', members: [L], date: d(2), time: '17:00', endTime: '17:30', type: 'Rendez-vous', driver: C });
  add('event', { title: 'Chez les grands-parents', members: [C, T, L, J], date: d(4), end: d(6), type: 'Sortie' });
  add('event', { title: 'Déplacement à Lyon', members: [T], date: today(), time: '14:00', endTime: '18:00', type: 'Travail' });
  add('event', { title: 'Poubelles : Emballages', type: 'Autre', date: d(1), repeat: 'biweekly', members: [J], note: 'Bac jaune' });
  add('event', { title: 'Poubelles : Ordures ménagères', type: 'Autre', date: d(3), repeat: 'weekly' });
  add('task', { title: 'Sortir les poubelles', member: J, due: today(), repeat: 'weekly', points: 5, room: 'Maison' });
  add('task', { title: 'Vider le lave-vaisselle', member: L, due: today(), repeat: 'daily', points: 3, room: 'Cuisine' });
  add('task', { title: 'Renvoyer le dossier de cantine', member: C, due: d(-1), priority: true, room: 'Administratif' });
  add('task', { title: 'Changer le joint du robinet', member: T, due: d(4), room: 'Bricolage' });
  ['Faire son lit', 'Préparer son sac', 'Se brosser les dents'].forEach((t, i) => add('routine', { title: t, member: J, moment: i ? (i === 1 ? 'Soir' : 'Matin') : 'Matin' }));
  [['Pommes', '1 kg', 'Fruits et légumes'], ['Carottes', '6', 'Fruits et légumes'], ['Lait', '2 L', 'Frais'], ['Yaourts', '', 'Frais'], ['Baguette', '2', 'Boulangerie'], ['Pâtes', '500 g', 'Épicerie'], ['Lessive', '', 'Entretien', true]].forEach(([title, qty, aisle, done]) => add('shopping', { title, qty, aisle, done }));
  const curry = add('recipe', { title: 'Curry de pois chiches', servings: 4, minutes: 30, ingredients: '400 g pois chiches\n40 cl lait de coco\n1 oignon\n2 carottes\n250 g riz', steps: 'Faire revenir l’oignon et les carottes.\nAjouter les pois chiches et le lait de coco.\nLaisser mijoter 20 minutes, servir avec le riz.' });
  add('recipe', { title: 'Quiche aux poireaux', servings: 4, minutes: 50, ingredients: '1 pâte brisée\n3 poireaux\n3 œufs\n20 cl crème', steps: 'Fondre les poireaux.\nMélanger œufs et crème.\nCuire 35 minutes à 180 °C.' });
  add('meal', { title: 'Curry de pois chiches', date: today(), slot: 'Soir', recipe: curry }); add('meal', { title: 'Soupe et croque-monsieur', date: d(1), slot: 'Soir' }); add('meal', { title: 'Poisson, riz, épinards', date: d(2), slot: 'Soir' });
  [['Riz', 1, 1, 'Placards'], ['Œufs', 10, 4, 'Réfrigérateur', d(5)], ['Petits pois', 2, 1, 'Congélateur'], ['Papier toilette', 9, 4, 'Placards']].forEach(([title, qty, min, spot, expires]) => add('stock', { title, qty, min, spot, expires }));
  const m0 = today().slice(0, 8) + '01';
  [['Supermarché', 13240, 'Alimentation', C], ['Marché', 3180, 'Alimentation', T], ['Plein d’essence', 7120, 'Transport', T], ['Chaussures Jules', 5490, 'Vêtements', C], ['Cinéma', 3600, 'Loisirs', C]].forEach(([title, amount, category, by], i) => { const day = addDays(m0, i * 2); add('expense', { title, amount, category, by, date: day > today() ? today() : day }); });
  [['Alimentation', 65000], ['Transport', 20000], ['Loisirs', 15000], ['Vêtements', 8000]].forEach(([category, amount]) => add('budget', { category, amount }));
  add('bill', { title: 'Crédit immobilier', amount: 112000, repeat: 'monthly', date: '2024-01-05', category: 'Logement' }); add('bill', { title: 'Électricité', amount: 9800, repeat: 'monthly', date: '2024-01-12', category: 'Énergie' });
  add('bill', { title: 'Assurance habitation', amount: 31000, repeat: 'yearly', date: addDays(d(12), -365), category: 'Logement' }); add('bill', { title: 'Musique en ligne', amount: 1799, repeat: 'monthly', date: '2025-02-24', category: 'Abonnements' });
  add('paper', { title: 'Passeport de Lucie', type: 'Identité', member: L, expires: d(48) }); add('paper', { title: 'Garantie lave-linge', type: 'Garantie', expires: d(400) });
  add('health', { title: 'Rappel DTP', type: 'Vaccin', member: J, date: d(-1400), next: d(25) }); add('health', { title: 'Arachides', type: 'Allergie', member: L, note: 'Trousse d’urgence dans le sac.' });
  add('contact', { title: 'Dr Nadia Kessler', job: 'Médecin généraliste', type: 'Médecin', phone: '01 99 00 12 34', address: '4 rue des Tilleuls, 74000 Annecy', hours: 'Lundi au vendredi, 9h à 18h', favorite: true }); add('contact', { title: 'Marc Vasseur', job: 'Plombier', type: 'Artisan', phone: '06 39 98 11 22', email: 'marc@example.org' }); add('contact', { title: 'Collège des Tilleuls', type: 'École', phone: '01 99 00 56 78' });
  const car = add('vehicle', { title: 'Peugeot 308', type: 'Voiture', plate: 'AA-000-AA', fuel: 'Essence', km: 84200, inspection: d(33), insurance: d(200), service: d(90), serviceKm: 90000, garage: 'Garage des Tilleuls', garagePhone: '01 99 00 22 11', tyres: '205/55 R16', pressure: '2,3 bars' });
  [['Plein', -4, 84100, 6980, { liters: 38 }], ['Plein', -22, 83470, 7240, { liters: 40 }], ['Plein', -41, 82800, 7110, { liters: 39 }], ['Révision', -275, 74900, 28900, { where: 'Garage des Tilleuls', next: d(90) }], ['Pneus', -160, 79300, 31600, { title: 'Deux pneus avant' }]].forEach(([type, n, km, amount, more]) => add('carlog', { vehicle: car, type, date: d(n), km, amount, ...more }));
  const cat = add('pet', { title: 'Biscuit', type: 'Chat', breed: 'Européen', birth: '2021-06-01', vaccine: d(18), deworm: d(50), parasite: d(6), vet: 'Clinique du Parc', vetPhone: '01 99 00 33 44', food: 'Croquettes, 60 g par jour' });
  [['Poids', -9, { weight: 4.6 }], ['Poids', -120, { weight: 4.3 }], ['Vaccin', -347, { amount: 6800, where: 'Clinique du Parc', next: d(18) }], ['Antiparasitaire', -24, { amount: 1250, next: d(6) }], ['Alimentation', -15, { title: 'Croquettes 4 kg', amount: 3290, budget: true }]].forEach(([type, n, more]) => add('petlog', { pet: cat, type, date: d(n), ...more }));
  const trip = add('trip', { title: 'Annecy', date: d(55), end: d(61), members: [C, T, L, J], place: 'Gîte du lac' });
  ['Bottes', 'Gants', 'Carte d’identité', 'Chargeurs'].forEach((title, i) => add('pack', { trip, title, done: i === 3 })); add('step', { trip, title: 'Tour du lac en bateau', date: d(56), time: '14:30' });
  [['Lait', '2 L', 'Frais'], ['Pain', '', 'Boulangerie'], ['Bananes', '', 'Fruits et légumes'], ['Café', '', 'Épicerie'], ['Beurre', '', 'Frais'], ['Jus d’orange', '1 L', 'Boissons']].forEach(([title, qty, aisle]) => add('usual', { title, qty, aisle }));
  add('reward', { title: 'Choisir le film du soir', points: 15 }); add('reward', { title: 'Sortie à la patinoire', points: 60 });
  [[J, 'Sortir les poubelles', 5, -7], [J, 'Ranger le garage', 15, -4], [L, 'Vider le lave-vaisselle', 3, -1], [L, 'Garder Jules', 20, -3]].forEach(([member, title, points, n]) => add('taskdone', { task: 'x', member, title, points, date: d(n) }));
  const films = add('list', { title: 'Films à voir' }), gifts = add('list', { title: 'Idées de cadeaux', private: true });
  ['Le Voyage de Chihiro', 'Paddington', 'Azur et Asmar'].forEach((title, i) => add('entry', { list: films, title, done: i === 1 })); add('entry', { list: gifts, title: 'Appareil photo instantané', note: 'Pour Lucie', private: true });
  for (let k = 1; k < 6; k++) { const mk = addMonths(m0, -k); add('expense', { title: 'Supermarché', amount: 41000 + ((k * 7919) % 160) * 100, category: 'Alimentation', by: C, date: addDays(mk, 6) }); add('expense', { title: 'Plein d’essence', amount: 6800 + k * 310, category: 'Transport', by: T, date: addDays(mk, 12) }); }
  add('note', { title: 'Le plombier passe jeudi matin, laisser le portail ouvert.', pinned: true });
  add('pocket', { member: J, title: 'Argent de poche', amount: 1500, date: m0, way: 'in' }); add('pocket', { member: J, title: 'Bande dessinée', amount: 690, date: today(), way: 'out' });
  for (const x of todo) await store.run('INSERT INTO items(family,id,kind,data,author,created,updated) VALUES(:fam,?,?,?,?,?,?)', ...x);
  const { account } = await school.connect(store, C, 'demo', {}, 'École de démonstration');
  await school.sync(account); await school.sync(account);
}
