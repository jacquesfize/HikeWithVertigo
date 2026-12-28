# Développer

Tout se passe dans Docker. N’installez pas les dépendances avec `npm` sur votre machine : ce ne sont pas celles que l’application utilise.

| Action | Commande |
|---|---|
| Lancer avec rechargement automatique, sur <http://localhost:5173> | `docker compose up` |
| Vérifier les types et lancer les tests | `docker compose run --rm app npm run check` |
| Lancer un seul fichier de test | `docker compose run --rm app npx vitest run src/core/analysis.test.ts` |
| Après un changement de dépendances | `docker compose down -v && docker compose up --build` |

Le port se change avec `DEV_PORT`, par exemple `DEV_PORT=3000 docker compose up`.

Le mode hors ligne complet n’existe que dans l’image de production : le fichier qui garde l’application sur l’appareil est écrit à la fin de la construction. Testez-le sur <http://localhost:8080>.

## Où se trouve quoi

| Dossier | Contenu |
|---|---|
| `src/core` | Mesures et notes. Tous les seuils sont dans `config.ts`. |
| `src/services` | Relief, cartes et OpenStreetMap |
| `src/workers` | Calculs lancés hors de la page, pour ne pas la bloquer |
| `src/three` | Vues 3D |
| `src/components` | Cadres de la page |
| `src/i18n` | Textes en français et en anglais |

Avant de modifier le code, lisez `CLAUDE.md`, à la racine : il décrit les choix à respecter et les pièges des services de carte.

## Annoncer une nouveauté

Après une mise à jour, l’application présente les changements que la personne n’a pas encore vus. Cette liste s’écrit à la main :

1. Dans `src/news.ts`, ajoutez une version en tête de `RELEASES`, avec le numéro suivant, la date et un nom court par nouveauté.
2. Écrivez le titre et le texte de chaque nom dans `news.items`, dans `src/i18n/fr.ts` et `src/i18n/en.ts`.

Si la dernière version de la liste n’a pas encore été mise en ligne, complétez-la au lieu d’en ajouter une. Ne changez jamais le numéro d’une version déjà en ligne : c’est lui que les navigateurs retiennent. Les tests signalent un texte oublié ou un numéro mal choisi.

## Ajouter un service de carte

Autorisez son adresse dans la ligne `Content-Security-Policy` de `docker/nginx.conf`. Cette règle n’existe que dans l’image de production : faites-y vos essais.
