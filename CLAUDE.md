# HOMI

- À chaque modification de l'application, ajouter 1 à la version dans `public/js/version.js` : 1.0001, 1.0002, 1.0003… Le « 1. » désigne la première version de HOMI et ne change que si on le demande. Reporter le numéro dans `package.json` et `package-lock.json` sous la forme 1.0.1, 1.0.2 (`npm version 1.0.2 --no-git-tag-version`), car npm refuse les zéros en tête. `npm test` vérifie que tout concorde.
