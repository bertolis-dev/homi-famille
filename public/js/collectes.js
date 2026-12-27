// Calendriers officiels prêts à importer, relevés à la main sur le document publié par le syndicat de collecte.
// À compléter chaque année : une entrée par commune.
import { BIN, BIN_PRE } from './poubelles.js';
const day = (what, date, repeat, until, note) => ({ ...BIN, title: BIN_PRE + what, date, repeat, ...(until && { until }), note });
export const CALENDARS = [{
  town: 'Saint-Cyr-sur-Morin', year: 2027, from: 'COVALTRI 77', url: 'https://covaltri77.fr/storage/calendriers/calendriers-2027/2026-07-calendrier-2027-saint-cyr-sur-morin.pdf',
  items: [
    day('Ordures ménagères', '2027-01-06', 'weekly', '2027-12-31', 'Mercredi matin : sortir le bac la veille au soir.\nCalendrier officiel COVALTRI 77.'),
    // Deux semaines de suite en janvier, puis une sur deux.
    day('Emballages', '2027-01-08', 'none', null, 'Passage exceptionnel, l’après-midi : sortir le bac avant 11 h.\nCalendrier officiel COVALTRI 77.'),
    day('Emballages', '2027-01-15', 'biweekly', '2027-12-31', 'Vendredi après-midi : sortir le bac avant 11 h.\nCalendrier officiel COVALTRI 77.'),
    day('Déchets verts', '2027-04-01', 'weekly', '2027-11-25', 'Jeudi matin : sortir le bac la veille au soir. Le 30 septembre n’est pas coché sur le calendrier : à vérifier.\nCalendrier officiel COVALTRI 77.'),
  ],
}];
// Ce qui manque encore : importer deux fois, ou après une saisie à la main, ne crée pas de doublon.
export const missing = (cal, items) => cal.items.filter((c) => !items.some((i) => i.kind === 'event' && i.title === c.title && i.date === c.date && (i.repeat || 'none') === c.repeat));
