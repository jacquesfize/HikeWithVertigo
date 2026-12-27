# Un exemple chiffré

Voici un point imaginaire, avec la sensibilité **Vertige marqué** et ses curseurs d’origine. Les nombres de cette page sont calculés par le code de l’application.

## Les mesures

<!-- auto:exemple-mesures -->

| Mesure | À gauche | À droite |
| --- | --- | --- |
| Hauteur du vide | 9 m | 25 m |
| Pente | 33° | 52° |
| Distance au bord | 30 m (aucun bord trouvé) | 12 m |

Le sentier descend de 12° et un câble est indiqué dans OpenStreetMap.

<!-- /auto -->

## Le calcul

<!-- auto:exemple-calcul -->

| Critère | Détail | Intensité | Réglage | Part | Points |
| --- | --- | ---: | ---: | ---: | ---: |
| Câbles, échelles, ponts | câble | 80 % | 60 % | 0,48 | +48 |
| Pente raide à côté | rampe 73,3 % × proximité 87,3 % | 64 % | 70 % | 0,448 | +23 |
| Hauteur du vide | rampe 55,9 % × proximité 87,3 % × raideur 79,2 % | 38,6 % | 80 % | 0,309 | +9 |
| Vide des deux côtés | rampe 4,5 % × côté gauche 10,5 % | 0,5 % | 70 % | 0,003 | 0 |
| Descente raide | 12°, sous le seuil bas de 20° | 0 % | 40 % | 0 | 0 |

```text
note = 100 × (1 − (1 − 0,48) × (1 − 0,448) × (1 − 0,309) × (1 − 0,003) × (1 − 0))
     = 80,2
```

La note est 80 une fois arrondie à l’unité inférieure : le niveau est **Très difficile**.

<!-- /auto -->

## Le même point avec d’autres réglages

<!-- auto:exemple-variantes -->

| Réglages | Note | Niveau |
| --- | ---: | --- |
| Gêne légère | 55 | Difficile |
| Vertige marqué | 80 | Très difficile |
| Vertige fort | 96 | Extrême |
| Vertige marqué, sans le câble | 61 | Difficile |
| Vertige marqué, curseur « Hauteur du vide » à zéro | 71 | Très difficile |

<!-- /auto -->

La mesure du terrain est la même dans tous les cas : seuls les réglages, ou la présence du câble, changent la note.

## Un creux comblé

<!-- auto:exemple-creux -->

Trois points se suivent avec les notes 60, 20, 60. La moyenne du point du milieu est (60 + 2 × 20 + 60) / 4 = 40. Elle dépasse sa note de 20 : le point prend 40 et passe de « Rien de détecté » à « Sensible ».

<!-- /auto -->
