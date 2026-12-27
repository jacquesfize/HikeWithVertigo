# Tenir la documentation à jour

Les pages sont des fichiers Markdown dans `docs/`. Le menu est dans `mkdocs.yml`. Tout se lance dans Docker, depuis la racine du projet.

## Lire et modifier

```bash
docker compose -f compose.docs.yaml up docs
```

Le site est sur <http://localhost:8000> et se recharge à chaque modification. Changez le port avec `DOCS_PORT`.

## Construire le site

```bash
docker compose -f compose.docs.yaml run --rm docs build --strict
```

Le résultat est dans `site/`, à déposer sur n’importe quel serveur web. Avec `--strict`, un lien cassé ou une image absente arrête la construction.

## Refaire les captures d’écran

Toutes les images :

```bash
docker compose -f compose.docs.yaml run --rm screenshots
```

Seulement certaines, par leur nom :

```bash
docker compose -f compose.docs.yaml run --rm screenshots carte reglages
```

La liste des noms :

```bash
docker compose -f compose.docs.yaml run --rm screenshots --list
```

La commande reconstruit d’abord l’application à partir du code présent dans le dossier, puis la lance sans ouvrir de port sur votre machine. Elle reste active ensuite. Pour l’arrêter :

```bash
docker compose -f compose.docs.yaml --profile tools down
```

Bon à savoir :

- les images sont écrites dans `docs/images/`. Si une capture échoue, l’ancienne image est gardée et la commande se termine en erreur ;
- les captures utilisent la randonnée d’exemple et les vrais services de carte. Il faut donc une connexion, et un peu de patience si l’IGN est occupé ;
- regardez chaque image avant de la garder : une capture réussie peut montrer un défaut.

Pour ajouter une image, ajoutez une entrée dans `tools/screenshots/shots.js`.

Pour photographier une application déjà lancée ailleurs, donnez son adresse avec `BASE_URL` :

```bash
docker compose -f compose.docs.yaml run --rm -e BASE_URL=https://rando.example.org screenshots carte
```

### Changer la version de Playwright

Le même numéro doit figurer dans `tools/screenshots/Dockerfile` et dans `tools/screenshots/package.json`.

## Vérifier la page de calcul

Les tableaux de [Comment la difficulté est calculée](../calcul/index.md) sont produits à partir du code. Après un changement de seuil ou de formule :

```bash
docker compose -f compose.docs.yaml run --rm tables
```

La commande échoue si un tableau ou une valeur citée dans le texte ne correspond plus au code. Pour mettre à jour les tableaux :

```bash
docker compose -f compose.docs.yaml run --rm tables --write
```

Les valeurs citées dans les phrases se corrigent à la main : la commande indique lesquelles. Elle vérifie les nombres, pas les explications. Si une formule change, relisez les pages.
