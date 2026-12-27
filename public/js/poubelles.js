// Collectes de déchets : de simples événements répétés, reconnus à leur titre. Elles suivent donc l'agenda partout
// (accueil, mois, recherche, agenda du téléphone) sans rien demander de plus au serveur.
import { addDays, nextAfter, occurrencesBetween } from './dates.js';
export const BIN_PRE = 'Poubelles : ';
const SORTS = ['Ordures ménagères', 'Emballages', 'Verre', 'Papier', 'Biodéchets', 'Déchets verts', 'Encombrants'];
export const isBin = (i) => i?.kind === 'event' && !!i.title?.startsWith(BIN_PRE);
export const binName = (i) => i.title.slice(BIN_PRE.length);
// Une couleur par poubelle (.b0 à .b6 dans app.css), dans l'ordre de SORTS.
export const binColor = (i) => { const n = SORTS.indexOf(binName(i)); return n < 0 ? 'mx' : `b${n}`; };
export const BIN = { type: 'Autre' };
export const binFields = [
  { key: 'title', label: 'Quoi', type: 'select', required: true, options: SORTS.map((s) => [BIN_PRE + s, s]) },
  { key: 'date', label: 'Date d’un passage', type: 'date', required: true, half: true },
  { key: 'repeat', label: 'Répétition', type: 'select', half: true, options: [['weekly', 'Toutes les semaines'], ['biweekly', 'Une semaine sur deux'], ['monthly', 'Tous les mois, à la même date'], ['none', 'Une seule fois']] },
  { key: 'until', label: 'Répéter jusqu’au (facultatif)', type: 'date', when: (v) => v.repeat !== 'none' },
  { key: 'members', label: 'Qui s’en charge', type: 'members' },
  { key: 'note', label: 'Note (couleur du bac, heure…)', type: 'long' },
];
export const binsOn = (items, day) => items.filter((i) => isBin(i) && occurrencesBetween(i.date, i.repeat, day, day, i.until).length > 0);
// Prochain passage, aujourd'hui compris ; rien si la collecte est terminée.
export const nextBin = (i, from) => { const d = nextAfter(i.date, i.repeat, addDays(from, -1)); return d < from || (i.until && i.repeat !== 'none' && d > i.until) ? null : d; };
// Un calendrier officiel tient déjà compte des jours fériés : pas d'alerte pour ses collectes.
export const isOfficial = (i) => !!i.note?.includes('Calendrier officiel');
