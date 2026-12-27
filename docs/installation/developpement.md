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

## Ajouter un service de carte

Autorisez son adresse dans la ligne `Content-Security-Policy` de `docker/nginx.conf`. Cette règle n’existe que dans l’image de production : faites-y vos essais.
