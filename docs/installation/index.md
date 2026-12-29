# Installer

L’application est un site statique servi par nginx dans une image Docker. Il n’y a ni base de données, ni clé d’accès, ni donnée à sauvegarder.

## Prérequis

- Docker avec Docker Compose, version 2 ;
- le code source du projet ;
- un accès à Internet pendant la construction de l’image ;
- pour le mode hors ligne et l’installation sur téléphone, un nom de domaine en [HTTPS](https.md).

Le serveur ne fait que distribuer des fichiers. C’est le navigateur de chaque personne qui télécharge les cartes et fait les calculs.

## Lancer

Depuis le dossier du projet :

```bash
docker compose -f compose.prod.yaml up -d --build
```

L’application est disponible sur <http://localhost:8080>. La construction vérifie le code et lance les tests : si l’un d’eux échoue, l’image n’est pas créée.

Pour vérifier que le serveur répond :

```bash
curl http://localhost:8080/healthz
```

La réponse est `ok`.

## Changer le port

```bash
PORT=9000 docker compose -f compose.prod.yaml up -d
```

Pour que l’application ne soit joignable que depuis la machine elle-même, par exemple derrière un serveur mandataire (reverse proxy) :

```bash
PORT=127.0.0.1:8080 docker compose -f compose.prod.yaml up -d
```

Pour garder ce choix, écrivez `PORT=127.0.0.1:8080` dans un fichier `.env` à la racine du projet.

## Mettre à jour

Récupérez la nouvelle version du code, puis relancez la même commande :

```bash
docker compose -f compose.prod.yaml up -d --build
```

Un navigateur qui a déjà ouvert l’application garde l’ancienne version jusqu’à la fermeture de toutes ses pages. Il utilise la nouvelle à l’ouverture suivante, et une fenêtre présente alors une fois ce qui a changé. **Nouveautés**, dans le menu en haut de la page, permet de la relire.

![Fenêtre « L’application a été mise à jour », avec la liste des nouveautés](../images/nouveautes.webp){ .medium }

## Arrêter

```bash
docker compose -f compose.prod.yaml down
```
