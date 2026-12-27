# HOMI

La vie de famille au même endroit : agenda, école (École Directe et Pronote), tâches et routines, récompenses, courses, repas, listes, budget, échéances, urgences, documents, santé, contacts, stocks, voiture (entretien, frais, rappels), animaux et voyages.

## Lancer

Il faut Node.js 24 ou plus récent.

    npm install --ignore-scripts
    npm start          # http://localhost:4310, sur cet ordinateur seulement
    npm run maison     # ouvert aussi aux téléphones du même Wi-Fi
    npm run demo       # famille fictive, base séparée, http://localhost:4311
    npm test

Les identifiants de la démonstration sont en tête de `server/demo.js`.

## Données

Tout est dans `data/` : base SQLite, fichiers joints chiffrés et `cle-secrete.txt`, qui déchiffre les accès scolaires et les documents. Sauvegardez le dossier entier ; sans la clé, ces éléments sont perdus. Toute personne qui a accès au dossier `data/` peut les lire.
Une sauvegarde complète se télécharge aussi dans l'application (Paramètres, Données).

## Mettre en ligne gratuitement (GitHub et Supabase)

GitHub Pages affiche l'application, une fonction Supabase fait tourner le serveur et Postgres garde les données.

1. Sur supabase.com, créer un projet « homi » dans la région de Paris (offre gratuite : deux projets actifs au plus).
2. `npx supabase login`, puis `npm run en-ligne -- <référence du projet>`. Cela crée `HOMI_KEY` dans `data/en-ligne.env` et installe le serveur.
3. Rendre le dépôt GitHub public (nécessaire à GitHub Pages sans abonnement), choisir « GitHub Actions » dans Settings, Pages, et créer la variable de dépôt `HOMI_API` : `https://<référence>.supabase.co/functions/v1/homi`.
4. Lancer l'action « Pages », ouvrir l'adresse en github.io, puis créer la famille ou reprendre une sauvegarde `.homi`.

Ne changez jamais `HOMI_KEY` : elle déchiffre les documents et les accès scolaires. `data/` n'est jamais envoyé sur GitHub.

- Écrans mis à jour toutes les 20 secondes. L'école est relevée tous les quarts d'heure par la base elle-même (`pg_cron`).
- Inscription ouverte à tous : 200 familles au plus, 5 créations par jour et par adresse.
- Documents limités à 10 Mo chacun, 20 Mo par famille et 300 Mo au total. Ces limites sont dans `server/supabase.js`.
- L'offre gratuite de Supabase ne fait pas de sauvegarde : téléchargez-en une régulièrement (Paramètres, Données). Elle met en pause un projet inutilisé pendant une semaine, après un courriel.
- Après un déménagement, ne laissez pas tourner l'ancienne installation : les jetons Pronote ne servent qu'une fois et les deux se déconnecteraient l'une l'autre.
- Après une modification du serveur, lancer `npm run fonction` et envoyer le fichier produit : l'action « Serveur » l'installe si le secret de dépôt `SUPABASE_ACCESS_TOKEN` existe (jeton créé sur supabase.com, Account, Access Tokens ; le droit `edge_functions_write` suffit). Sinon, relancer l'étape 2. Les pages se republient à chaque envoi sur `main`.

## Plusieurs familles

En ligne, une même installation accueille plusieurs familles ; sur un ordinateur, une seule. Chaque ligne de la base appartient à une famille et les requêtes passent par `server/scope.js`, qui refuse toute requête sans famille. `test/familles.test.js` vérifie qu'une famille ne peut ni voir ni modifier les données d'une autre.
Un parent qui perd son mot de passe utilise le code de secours reçu à l'inscription : HOMI n'envoie pas de courriel. Un parent peut supprimer sa famille et toutes ses données (Paramètres, Données).

## Sur le téléphone

- « Rechercher ou ajouter » comprend une phrase (`public/js/phrase.js`) : « judo Jules tous les mercredis 17h ».
- HOMI s'ouvre sans réseau, en lecture : `public/sw.js` garde les pages et l'appareil garde la dernière copie des données jusqu'à la déconnexion.
- Paramètres, « Agenda du téléphone » : chaque personne crée une adresse iCalendar en lecture seule. Elle contient ce que cette personne peut voir et cesse de fonctionner quand son mot de passe change.

## Poubelles

Maison, Poubelles : chaque collecte est un événement répété, reconnu à son titre « Poubelles : … » (`public/js/poubelles.js`). Elle suit donc l'agenda, y compris celui du téléphone, et l'accueil prévient la veille. Dans l'agenda, le filtre « Poubelles » n'affiche qu'elles. Les jours fériés sont signalés, mais HOMI ne décale pas la collecte : la règle dépend de la commune. Chaque type de déchets a sa couleur (`.b0` à `.b6`). Les calendriers officiels à importer en un geste sont dans `public/js/collectes.js`, à compléter chaque année.

## Notifications

Deux rappels s'activent appareil par appareil (Paramètres ; Maison, Poubelles) : les poubelles, la veille à partir de 19 h, et les rendez-vous, dans l'heure qui précède, ou la veille à partir de 19 h s'ils n'ont pas d'heure. Le serveur les envoie au passage du quart d'heure (`server/alerts.js`), aux personnes concernées ou à tous si personne n'est désigné. `server/push.js` chiffre le message et le signe avec une clé tirée de `HOMI_KEY` : la changer obligerait à réactiver chaque appareil. Sur iPhone et iPad, HOMI doit être installé sur l'écran d'accueil (iOS 16.4 ou plus récent).

## Version

Le numéro affiché à côté du titre est dans `public/js/version.js`. Ajouter 1 à chaque modification (1.0001, 1.0002…) ; `package.json` et `package-lock.json` suivent sous la forme 1.0.1, 1.0.2.

## École

- Mise à jour toutes les 15 minutes de 6 h à 23 h, à l'ouverture de l'application, et avec le bouton Actualiser.
- Ni École Directe ni Pronote ne proposent d'interface publique : les connecteurs (`server/school/`) utilisent celles de leurs applications et peuvent casser si elles changent.
- École Directe : le mot de passe est conservé chiffré, car il est nécessaire pour renouveler la session. Pronote : seul un jeton renouvelé à chaque connexion est conservé.
- Après un refus de connexion, HOMI n'insiste pas, pour ne pas bloquer le compte : un parent doit le reconnecter.

## Licence

Pronote passe par Pawnote (`@blockshub/pawnote-lts`), sous GPL-3.0 : si vous distribuez HOMI, son code doit l'être sous la même licence.

## HOMI Relais (École Directe en ligne)

École Directe refuse les demandes des serveurs hébergés. Un ordinateur de la famille lit donc les notes et les envoie à HOMI :
installer HOMI Relais depuis la page `ordinateur.html` du site (ou, pour travailler dessus, `npm run relais`), entrer le code créé dans HOMI (École, École Directe), puis les codes École Directe.
Ils restent sur cet ordinateur, protégés par la session Windows. L'installateur est fabriqué et essayé par GitHub (`.github/workflows/relais.yml`) ;
une étiquette `relais-v1.0` le publie.
