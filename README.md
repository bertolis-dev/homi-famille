# HOMI

La vie de famille au même endroit : agenda, école (École Directe et Pronote), tâches et routines, courses, repas, budget, échéances, documents, santé, contacts, stocks, véhicules, animaux et voyages.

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
Une sauvegarde complète se télécharge aussi dans l'application (Famille, Sauvegarde).

## Mettre en ligne (Render)

Coût : 7 $ par mois pour le serveur et 0,25 $ par Go de disque, soit environ 7,50 $ (tarifs relevés le 22 décembre 2026).

1. Envoyer ce dossier dans un dépôt GitHub **privé**.
2. Créer un compte sur render.com avec GitHub et y ajouter un moyen de paiement.
3. « New », puis « Blueprint », et choisir le dépôt : `render.yaml` règle tout.
4. Dans le service « homi », onglet « Environment », copier `HOMI_CODE`, et garder `HOMI_KEY` en lieu sûr.
5. Ouvrir l'adresse en onrender.com, saisir le code, puis créer la famille ou reprendre une sauvegarde `.homi`.
6. Sur chaque téléphone, ouvrir l'adresse et choisir « Ajouter à l'écran d'accueil ».

Render garde sept jours d'instantanés du disque. Télécharger de temps en temps une sauvegarde `.homi` reste conseillé.
Après un déménagement, ne laissez pas tourner l'ancienne installation : les jetons Pronote ne servent qu'une fois et les deux se déconnecteraient l'une l'autre.

Autre hébergeur : il faut un seul serveur permanent, un disque, HTTPS, et les variables `HOMI_EN_LIGNE=1`, `HOMI_DATA`, `HOMI_KEY` et `HOMI_CODE`. La limite d'essais de connexion lit l'adresse du visiteur dans `CF-Connecting-IP`, à n'utiliser que derrière un proxy qui l'impose.

## École

- Mise à jour toutes les 15 minutes de 6 h à 23 h, à l'ouverture de l'application, et avec le bouton Actualiser.
- Ni École Directe ni Pronote ne proposent d'interface publique : les connecteurs (`server/school/`) utilisent celles de leurs applications et peuvent casser si elles changent.
- École Directe : le mot de passe est conservé chiffré, car il est nécessaire pour renouveler la session. Pronote : seul un jeton renouvelé à chaque connexion est conservé.
- Après un refus de connexion, HOMI n'insiste pas, pour ne pas bloquer le compte : un parent doit le reconnecter.

## Licence

Pronote passe par Pawnote (`@blockshub/pawnote-lts`), sous GPL-3.0 : si vous distribuez HOMI, son code doit l'être sous la même licence.
