# Comment la difficulté est calculée

Cette page explique la méthode sans formule. Les valeurs exactes sont dans [Les formules et les seuils](details.md), et [Un exemple chiffré](exemple.md) suit le calcul pas à pas.

## L’idée

L’application avance le long de la trace et s’arrête tous les 10 m. À chaque arrêt, elle regarde le terrain à gauche et à droite, jusqu’à 30 m, et se pose cinq questions :

1. **Quelle est la hauteur du vide** sous le sentier ?
2. **Le terrain plonge-t-il** à côté ?
3. **Y a-t-il du vide des deux côtés**, comme sur une crête ?
4. **Le sentier lui-même descend-il** fort ?
5. **Y a-t-il un câble, une échelle, un pont**, ou le sentier est-il classé alpin dans OpenStreetMap ?

Chaque réponse devient une **intensité** de 0 à 100 %. Elle est ensuite multipliée par **votre réglage** pour ce critère. Les cinq résultats se combinent en une **note sur 100**.

## Ce qui rend un vide plus ou moins impressionnant

Un même vide ne compte pas toujours autant :

- **S’il est loin**, il compte moins. Un bord à moins de 8 m est considéré comme tout proche, car une trace GPS peut être décalée d’autant.
- **Si le terrain est peu raide**, il compte moins. Descendre de 20 m dans une prairie en pente n’est pas être au bord d’une falaise de 20 m.
- **S’il est derrière une bosse**, il ne compte pas : on ne le voit pas depuis le sentier.

## De la note au niveau

Un seul critère fort suffit pour une note élevée. Les autres critères la font monter, sans jamais dépasser 100.

<!-- auto:niveaux -->

| Note | Niveau |
| --- | --- |
| moins de 30 | Rien de détecté |
| de 30 à moins de 50 | Sensible |
| de 50 à moins de 70 | Difficile |
| de 70 à moins de 85 | Très difficile |
| 85 et plus | Extrême |

<!-- /auto -->

Les points signalés et proches les uns des autres forment un **passage**. Le passage prend le niveau de son point le plus haut. Un long passage « Extrême » peut donc contenir des parties plus faciles : la couleur du trait montre le niveau point par point.

## D’où viennent les seuils

**De travaux publiés.** Un article de synthèse sur la peur des hauteurs ([Huppert, Wuehr et Brandt, 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7718183)) rapporte que le corps se raidit et oscille de plus en plus jusqu’à environ 20 m de hauteur. L’anxiété, elle, augmente jusqu’à environ 40 m, et jusqu’à environ 70 m chez les personnes acrophobes. Au-delà, l’effet n’augmente plus. Les hauteurs de vide auxquelles nos trois sensibilités atteignent leur maximum reprennent ces trois valeurs : 20, 40 et 70 m.

**De nos propres réglages.** Tout le reste est un choix de notre part :

- l’association de ces trois hauteurs aux trois sensibilités. Ce n’est pas une conclusion de l’article : nous supposons que plus on est sensible, plus vite on est gêné ;
- la hauteur à partir de laquelle un vide commence à compter ;
- toutes les pentes, tous les poids, l’effet de la distance et les notes de chaque niveau ;
- les valeurs données aux câbles, échelles, ponts et sentiers alpins.

Ces études ont été faites depuis des balcons ou en réalité virtuelle, pas sur des sentiers. Nos réglages n’ont pas été validés auprès de patients ou de randonneurs.

!!! warning "Une note basse ne veut pas dire sans danger"
    La note estime la gêne liée au vide, pas le risque de chute. Elle ignore la largeur du sentier, son état et la météo. Voir [les limites](../guide/limites.md).
