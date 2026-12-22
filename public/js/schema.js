// Une seule description des données : elle génère les formulaires ET la validation du serveur.
// read : all | parents | own (l'enfant ne voit que ce qui le concerne) ; write : all | parents
const REPEAT = [['none', 'Une seule fois'], ['daily', 'Tous les jours'], ['weekly', 'Toutes les semaines'], ['biweekly', 'Une semaine sur deux'], ['monthly', 'Tous les mois'], ['quarterly', 'Tous les trimestres'], ['yearly', 'Tous les ans']];
export const AISLES = ['Fruits et légumes', 'Boulangerie', 'Viandes et poissons', 'Frais', 'Épicerie', 'Boissons', 'Surgelés', 'Hygiène', 'Entretien', 'Bébé', 'Animaux', 'Autre'];
export const SPEND = ['Alimentation', 'Logement', 'Énergie', 'Transport', 'Enfants et école', 'Santé', 'Loisirs', 'Vêtements', 'Abonnements', 'Vacances', 'Impôts', 'Animaux', 'Autre'];
const opt = (a) => a.map((x) => [x, x]);
const f = (key, label, type = 'text', more = {}) => ({ key, label, type, ...more });
const req = { required: true };
const half = { half: true };

export const KINDS = {
  event: { name: 'un rendez-vous', read: 'all', write: 'all', fields: [
    f('title', 'Titre', 'text', req), f('members', 'Pour qui', 'members'),
    f('date', 'Date', 'date', { ...req, ...half }), f('end', 'Jusqu’au (facultatif)', 'date', half),
    f('time', 'Début', 'time', half), f('endTime', 'Fin', 'time', half),
    f('type', 'Type', 'select', { ...half, options: opt(['Rendez-vous', 'Activité', 'Anniversaire', 'Garde', 'École', 'Travail', 'Sortie', 'Autre']) }),
    f('repeat', 'Répétition', 'select', { ...half, options: REPEAT }), f('until', 'Répéter jusqu’au', 'date', { when: (v) => v.repeat && v.repeat !== 'none' }),
    f('place', 'Lieu'), f('driver', 'Qui accompagne', 'member'), f('note', 'Note', 'long')] },
  task: { name: 'une tâche', read: 'all', write: 'parents', fields: [
    f('title', 'À faire', 'text', req), f('member', 'Attribuée à', 'member', { empty: 'À qui peut' }),
    f('due', 'Pour le', 'date', half), f('repeat', 'Répétition', 'select', { ...half, options: REPEAT }),
    f('room', 'Catégorie', 'select', { ...half, options: opt(['Maison', 'Cuisine', 'Jardin', 'Bricolage', 'Administratif', 'École', 'Animaux', 'Autre']) }),
    f('points', 'Points gagnés', 'number', { ...half, max: 100 }), f('priority', 'Prioritaire', 'bool'), f('note', 'Note', 'long')],
    hidden: [f('done', '', 'bool'), f('doneAt', '', 'date')] },
  taskdone: { name: '', read: 'all', write: 'none', fields: [f('task', '', 'text'), f('member', '', 'member'), f('points', '', 'number'), f('date', '', 'date'), f('title', '')] },
  routine: { name: 'une étape de routine', read: 'all', write: 'parents', fields: [
    f('title', 'Étape', 'text', req), f('member', 'Enfant', 'member', req),
    f('moment', 'Moment', 'select', { options: opt(['Matin', 'Retour d’école', 'Soir']) })] },
  check: { name: '', read: 'all', write: 'all', fields: [f('routine', '', 'text', req), f('date', '', 'date', req)] },
  shopping: { name: 'un article', read: 'all', write: 'all', fields: [
    f('title', 'Article', 'text', req), f('qty', 'Quantité', 'text', half), f('aisle', 'Rayon', 'select', { ...half, options: opt(AISLES) })],
    hidden: [f('done', '', 'bool')] },
  meal: { name: 'un repas', read: 'all', write: 'all', fields: [
    f('title', 'Au menu', 'text', req), f('date', 'Jour', 'date', { ...req, ...half }),
    f('slot', 'Repas', 'select', { ...half, options: opt(['Midi', 'Soir']) }), f('recipe', 'Recette', 'ref', { kind: 'recipe' })] },
  recipe: { name: 'une recette', read: 'all', write: 'all', fields: [
    f('title', 'Nom', 'text', req), f('servings', 'Portions', 'number', { ...half, max: 50 }), f('minutes', 'Minutes', 'number', { ...half, max: 1440 }),
    f('ingredients', 'Ingrédients (un par ligne)', 'long'), f('steps', 'Préparation', 'long')] },
  stock: { name: 'un produit', read: 'all', write: 'all', fields: [
    f('title', 'Produit', 'text', req), f('qty', 'Quantité', 'number', half), f('min', 'Racheter à partir de', 'number', half),
    f('spot', 'Emplacement', 'select', { ...half, options: opt(['Placards', 'Réfrigérateur', 'Congélateur', 'Cave', 'Salle de bains', 'Garage']) }), f('expires', 'À consommer avant', 'date', half)] },
  expense: { name: 'une dépense', read: 'parents', write: 'parents', fields: [
    f('title', 'Dépense', 'text', req), f('amount', 'Montant (€)', 'money', { ...req, ...half }), f('date', 'Date', 'date', { ...req, ...half }),
    f('category', 'Catégorie', 'select', { ...half, options: opt(SPEND) }), f('by', 'Payée par', 'member', { ...half, empty: 'Non précisé' })] },
  bill: { name: 'une dépense régulière', read: 'parents', write: 'parents', fields: [
    f('title', 'Nom', 'text', req), f('amount', 'Montant (€)', 'money', { ...req, ...half }),
    f('repeat', 'Fréquence', 'select', { ...half, options: REPEAT.slice(4) }), f('date', 'Première échéance', 'date', { ...req, ...half }),
    f('category', 'Catégorie', 'select', { ...half, options: opt(SPEND) }), f('end', 'Fin d’engagement', 'date'), f('note', 'Note', 'long')] },
  budget: { name: 'un budget', read: 'parents', write: 'parents', fields: [
    f('category', 'Catégorie', 'select', { ...half, options: opt(SPEND) }), f('amount', 'Par mois (€)', 'money', { ...req, ...half })] },
  pocket: { name: 'un mouvement', read: 'own', write: 'parents', fields: [
    f('member', 'Enfant', 'member', req), f('title', 'Motif', 'text', req), f('amount', 'Montant (€)', 'money', { ...req, ...half }), f('date', 'Date', 'date', { ...req, ...half }),
    f('way', 'Sens', 'select', { options: [['in', 'Reçu'], ['out', 'Dépensé']] })] },
  paper: { name: 'un document', read: 'parents', write: 'parents', fields: [
    f('title', 'Document', 'text', req), f('type', 'Type', 'select', { ...half, options: opt(['Identité', 'Assurance', 'Contrat', 'Facture', 'Garantie', 'Impôts', 'Banque', 'École', 'Santé', 'Logement', 'Autre']) }),
    f('member', 'Concerne', 'member', { ...half, empty: 'Toute la famille' }), f('expires', 'Expire le', 'date', half), f('ref', 'Numéro ou référence', 'text', half),
    f('file', 'Fichier (PDF ou photo)', 'file'), f('note', 'Note', 'long')] },
  health: { name: 'une info santé', read: 'own', write: 'parents', fields: [
    f('title', 'Intitulé', 'text', req), f('member', 'Pour', 'member', { ...req, ...half }),
    f('type', 'Type', 'select', { ...half, options: opt(['Vaccin', 'Allergie', 'Traitement', 'Consultation', 'Ordonnance', 'Mesure', 'Autre']) }),
    f('date', 'Date', 'date', half), f('next', 'Prochain rappel', 'date', half), f('file', 'Fichier', 'file'), f('note', 'Note', 'long')] },
  contact: { name: 'un contact', read: 'all', write: 'parents', fields: [
    f('title', 'Nom', 'text', req), f('job', 'Métier', 'text', half), f('type', 'Catégorie', 'select', { ...half, options: opt(['Médecin', 'École', 'Garde', 'Famille', 'Voisin', 'Artisan', 'Activité', 'Commerce', 'Administration', 'Urgence', 'Autre']) }),
    f('phone', 'Téléphone', 'tel', half), f('phone2', 'Autre téléphone', 'tel', half), f('address', 'Adresse'), f('email', 'E-mail', 'email', half), f('hours', 'Horaires', 'text', half),
    f('member', 'Concerne', 'member', { empty: 'Toute la famille' }), f('favorite', 'Garder en haut de la liste', 'bool'), f('note', 'Note', 'long')] },
  vehicle: { name: 'un véhicule', read: 'all', write: 'parents', fields: [
    f('title', 'Nom ou modèle', 'text', req), f('type', 'Type', 'select', { ...half, options: opt(['Voiture', 'Moto', 'Scooter', 'Utilitaire', 'Camping-car', 'Vélo', 'Autre']) }),
    f('plate', 'Immatriculation', 'text', half), f('fuel', 'Énergie', 'select', { ...half, options: [['', 'Non précisée'], ...opt(['Essence', 'Diesel', 'Hybride', 'Électrique', 'GPL', 'Autre'])] }), f('km', 'Kilométrage', 'number', half),
    f('inspection', 'Contrôle technique avant le', 'date', half), f('insurance', 'Assurance jusqu’au', 'date', half),
    f('service', 'Prochaine révision', 'date', half), f('serviceKm', 'Ou révision à (km)', 'number', half),
    f('garage', 'Garage', 'text', half), f('garagePhone', 'Téléphone du garage', 'tel', half), f('insurer', 'Assureur', 'text', half), f('insurerPhone', 'Téléphone d’assistance', 'tel', half),
    f('tyres', 'Taille des pneus', 'text', half), f('pressure', 'Pression des pneus', 'text', half), f('first', 'Mise en circulation', 'date', half),
    f('file', 'Carte grise (PDF ou photo)', 'file'), f('note', 'Note', 'long')] },
  pet: { name: 'un animal', read: 'all', write: 'parents', fields: [
    f('title', 'Nom', 'text', req), f('type', 'Espèce', 'text', half), f('breed', 'Race', 'text', half), f('birth', 'Naissance', 'date', half),
    f('vaccine', 'Prochain vaccin', 'date', half), f('deworm', 'Prochain vermifuge', 'date', half), f('parasite', 'Prochain antiparasitaire', 'date', half),
    f('vet', 'Vétérinaire', 'text', half), f('vetPhone', 'Téléphone du vétérinaire', 'tel', half), f('insurer', 'Assurance santé', 'text', half), f('chip', 'N° de puce', 'text', half),
    f('food', 'Alimentation (marque, quantité)'), f('file', 'Carnet de santé (PDF ou photo)', 'file'), f('note', 'Note', 'long')] },
  // Carnets : une ligne notée met à jour la fiche (server/items.js, LOGS).
  carlog: { name: 'une ligne au carnet', read: 'parents', write: 'parents', hidden: [f('vehicle', '', 'text', req)], fields: [
    f('type', 'Quoi', 'select', { ...half, options: opt(['Plein', 'Révision', 'Vidange', 'Pneus', 'Freins', 'Batterie', 'Contrôle technique', 'Assurance', 'Réparation', 'Nettoyage', 'Autre']) }), f('date', 'Date', 'date', { ...req, ...half }),
    f('title', 'Détail (facultatif)'), f('km', 'Kilométrage', 'number', half), f('amount', 'Montant (€)', 'money', half), f('liters', 'Litres', 'number', { ...half, max: 1000, when: (v) => v.type === 'Plein' }), f('where', 'Garage ou station', 'text', half),
    f('next', 'Prochaine fois le', 'date', { ...half, when: (v) => v.type !== 'Plein' }), f('nextKm', 'Ou prochaine fois à (km)', 'number', { ...half, when: (v) => ['Révision', 'Vidange'].includes(v.type) }),
    f('budget', 'Compter le montant dans le budget', 'bool'), f('file', 'Facture (PDF ou photo)', 'file'), f('note', 'Note', 'long')] },
  petlog: { name: 'une ligne au carnet', read: 'parents', write: 'parents', hidden: [f('pet', '', 'text', req)], fields: [
    f('type', 'Quoi', 'select', { ...half, options: opt(['Visite vétérinaire', 'Vaccin', 'Vermifuge', 'Antiparasitaire', 'Traitement', 'Poids', 'Toilettage', 'Alimentation', 'Autre']) }), f('date', 'Date', 'date', { ...req, ...half }),
    f('title', 'Détail (facultatif)'), f('weight', 'Poids (kg)', 'number', { ...half, max: 2000, when: (v) => ['Poids', 'Visite vétérinaire'].includes(v.type) }), f('amount', 'Montant (€)', 'money', { ...half, when: (v) => v.type !== 'Poids' }), f('where', 'Chez qui', 'text', { ...half, when: (v) => v.type !== 'Poids' }),
    f('next', 'Prochaine fois le', 'date', half), f('budget', 'Compter le montant dans le budget', 'bool', { when: (v) => v.type !== 'Poids' }), f('file', 'Ordonnance ou facture', 'file'), f('note', 'Note', 'long')] },
  trip: { name: 'un voyage', read: 'all', write: 'parents', fields: [
    f('title', 'Destination', 'text', req), f('date', 'Départ', 'date', { ...req, ...half }), f('end', 'Retour', 'date', { ...req, ...half }),
    f('members', 'Voyageurs', 'members'), f('place', 'Hébergement'), f('note', 'Réservations, numéros utiles', 'long')] },
  step: { name: 'une étape', read: 'all', write: 'all', fields: [
    f('title', 'Au programme', 'text', req), f('date', 'Jour', 'date', { ...req, ...half }), f('time', 'Heure', 'time', half), f('place', 'Lieu')], hidden: [f('trip', '', 'text', req)] },
  pack: { name: 'un objet', read: 'all', write: 'all', fields: [f('title', 'Objet', 'text', req), f('member', 'Pour', 'member')], hidden: [f('trip', '', 'text', req), f('done', '', 'bool')] },
  usual: { name: 'un article habituel', read: 'all', write: 'all', fields: [f('title', 'Article', 'text', req), f('qty', 'Quantité', 'text', half), f('aisle', 'Rayon', 'select', { ...half, options: opt(AISLES) })] },
  reward: { name: 'une récompense', read: 'all', write: 'parents', fields: [f('title', 'Récompense', 'text', req), f('points', 'Coût en points', 'number', { ...req, max: 10000 })] },
  spent: { name: 'un échange', read: 'all', write: 'parents', fields: [f('member', 'Enfant', 'member', req), f('title', 'Récompense', 'text', req), f('points', 'Points', 'number', { ...req, ...half, max: 10000 }), f('date', 'Date', 'date', { ...req, ...half })] },
  // « private » : réservé aux parents. Les lignes d'une liste suivent leur liste (server/items.js).
  list: { name: 'une liste', read: 'all', write: 'all', fields: [f('title', 'Nom de la liste', 'text', req), f('private', 'Visible par les parents seulement', 'bool')] },
  entry: { name: 'une ligne', read: 'all', write: 'all', fields: [f('title', 'Texte', 'text', req), f('note', 'Note', 'long')], hidden: [f('list', '', 'text', req), f('done', '', 'bool'), f('private', '', 'bool')] },
  note: { name: 'un mot', read: 'all', write: 'all', fields: [f('title', 'Message', 'long', req), f('pinned', 'Garder en haut', 'bool')] },
};
export const allFields = (k) => [...KINDS[k].fields, ...(KINDS[k].hidden || [])];
export const optionLabel = (kind, key, value) => allFields(kind).find((x) => x.key === key)?.options?.find((o) => o[0] === value)?.[1] ?? value;
