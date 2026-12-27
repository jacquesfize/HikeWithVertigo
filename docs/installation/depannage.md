# Dépannage

## Sur le serveur

**Le port est déjà utilisé** (`port is already allocated`). Choisissez-en un autre avec `PORT`, voir [Changer le port](index.md#changer-le-port).

**La construction échoue.** Les vérifications ou les tests ont échoué : leur message est affiché au-dessus de l’erreur. Si le message parle de réseau, relancez la commande.

**Voir l’état et les journaux :**

```bash
docker compose -f compose.prod.yaml ps
docker compose -f compose.prod.yaml logs
```

## Dans le navigateur

**Le relief ou la carte ne s’affiche pas.** Les cartes sont téléchargées par le navigateur, pas par le serveur. Un pare-feu ou un bloqueur de contenu doit laisser passer :

- `data.geopf.fr` (IGN) ;
- `s3.amazonaws.com` (relief mondial) ;
- `tile.openstreetmap.org` (fond OpenStreetMap) ;
- `overpass-api.de` et `overpass.private.coffee` (câbles, échelles et ponts).

**L’analyse est lente.** Les serveurs de l’IGN mettent parfois 20 secondes à répondre pour chaque zone. Réessayez plus tard.

**« OpenStreetMap n’a pas répondu ».** Ce service est souvent surchargé. L’analyse du relief reste valable, mais sans les câbles, échelles et ponts. Rouvrez la trace plus tard.

**« Votre navigateur ne peut pas afficher la 3D ».** Activez l’accélération matérielle dans ses réglages, mettez-le à jour ou essayez-en un autre. Le profil et la liste restent utilisables.

**L’enregistrement hors ligne n’est pas proposé.** L’adresse n’est pas en `https://`, voir [HTTPS](https.md). La navigation privée peut aussi le bloquer.

**L’ancienne version s’affiche encore.** Fermez toutes les pages de l’application, puis rouvrez-la.

L’application a été essayée surtout avec Chrome. Safari, Firefox et les téléphones ont été peu ou pas testés.
