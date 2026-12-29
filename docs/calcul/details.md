# Les formules et les seuils

Cette page décrit le calcul tel qu’il est programmé. Ses tableaux sont produits à partir de `src/core/config.ts`.

## 1. Préparer la trace

- Les points à moins de 2 m du précédent sont retirés : ce sont des tremblements du GPS à l’arrêt.
- La trace est redécoupée avec un point tous les 10 m environ. Le pas est ajusté pour garder les deux extrémités.
- Elle est légèrement lissée, sauf dans les virages de plus de 50°, qui sont de vrais lacets.
- Chaque morceau de la trace est traité à part. Rien n’est mesuré entre deux morceaux.

## 2. Mesurer le relief

Le relief vient du LiDAR HD de l’IGN, chargé avec une maille d’environ 1,4 m. Le modèle RGE ALTI comble ses trous, puis un relief mondial bien moins précis là où l’IGN n’a rien.

### Replacer la trace sur le terrain

À côté d’une falaise, quelques mètres d’erreur GPS suffisent pour placer la trace dans le vide ou en haut de la paroi. L’application cherche donc, dans un rayon de 8 m, le plus petit décalage régulier qui donne un profil praticable, sans pente de plus de 70 % entre deux points quand c’est possible. Les mesures partent de cette position corrigée.

### Regarder de chaque côté

De chaque côté, cinq lignes partent du sentier : une tout droit sur le côté, deux à 15° et deux à 40° vers l’avant et l’arrière. Le terrain y est lu tous les 2 m, jusqu’à 30 m.

Sur chaque ligne :

- la **hauteur du vide** est le plus grand écart de hauteur sous le sentier ;
- la **pente** est la plus forte pente descendante mesurée sur 6 m, sous le niveau du sentier ;
- la **distance au bord** est celle où commence la première pente d’au moins 35°. Sans bord trouvé, elle vaut 30 m ;
- la ligne s’arrête si le terrain monte de plus de 3 m au-dessus du sentier, car il cache la suite ;
- si le sentier descend, sa propre descente est retirée, pour ne pas la prendre pour un vide.

Pour chacune des trois mesures, l’application garde la **deuxième valeur** des cinq lignes : le deuxième vide le plus haut, la deuxième pente la plus forte, le deuxième bord le plus proche. Une seule erreur dans le relief ne peut donc pas créer une falaise.

### La descente du sentier

La pente du sentier est la droite qui suit le mieux ses hauteurs sur environ 60 m. Seule la descente compte, dans le sens de la trace.

### Les cas particuliers

- **Relief inconnu** : aucun vide n’est mesuré.
- **Tunnel indiqué dans OpenStreetMap** : aucun vide n’est mesuré, car le relief est celui de la montagne au-dessus.
- **Passerelle indiquée dans OpenStreetMap** : le relief ne contient que le creux en dessous. Le sentier y va donc en ligne droite d’une rive à l’autre, et le vide est mesuré depuis le tablier. Les garde-corps ne sont pas pris en compte.

## 3. Chercher les équipements

L’application cherche dans OpenStreetMap le chemin que suit la trace : à 15 m au plus, avec un angle de 40° au plus. Elle y lit les câbles, échelles, via ferrata, aménagements pour les mains, passerelles, et la difficulté du sentier sur l’échelle suisse (SAC, de T1 à T6). Les ponts routiers et les caillebotis posés au sol ne comptent pas ; les ponts routiers sont seulement montrés sur la carte.

<!-- auto:equipement -->

| Élément | Intensité |
| --- | ---: |
| Via ferrata | 100 % |
| Échelle | 90 % |
| Câble | 80 % |
| Aménagements pour les mains | 60 % |
| Pont ou passerelle | 40 % |
| Sentier classé T4 | 35 % |
| Sentier classé T5 | 60 % |
| Sentier classé T6 | 85 % |

<!-- /auto -->

Si plusieurs lignes s’appliquent, seule la plus forte compte. Un sentier de T1 à T3 n’ajoute rien.

## 4. Calculer l’intensité de chaque critère

### Du seuil bas au seuil haut

Pour les quatre critères mesurés, l’intensité vaut 0 jusqu’au seuil bas, 100 % à partir du seuil haut, et augmente régulièrement entre les deux :

```text
rampe(mesure) = (mesure − seuil bas) / (seuil haut − seuil bas), entre 0 et 1
```

<!-- auto:seuils -->

| Critère | Gêne légère | Vertige marqué | Vertige fort |
| --- | --- | --- | --- |
| Hauteur du vide | de 12 m à 70 m | de 6 m à 40 m | de 3 m à 20 m |
| Pente raide à côté | de 38° à 65° | de 30° à 60° | de 25° à 50° |
| Vide des deux côtés | de 12 m à 40 m | de 8 m à 30 m | de 5 m à 20 m |
| Descente raide | de 25° à 45° | de 20° à 40° | de 15° à 35° |

<!-- /auto -->

### La proximité du bord

```text
proximité = 1                                   si le bord est à 8 m ou moins
proximité = 1 − 0,7 × (distance − 8) / 22       entre 8 m et 30 m
```

<!-- auto:proximite -->

| Distance au bord | Proximité |
| --- | ---: |
| 8 m ou moins | 100 % |
| 12 m | 87,3 % |
| 16 m | 74,5 % |
| 20 m | 61,8 % |
| 25 m | 45,9 % |
| 30 m | 30 % |

<!-- /auto -->

### La raideur de la pente

Les études portent sur des vides verticaux. Une hauteur compte donc entièrement à partir de 60° de pente à côté du sentier, et pour 35 % seulement jusqu’à 35° :

```text
raideur = 0,35 + 0,65 × (pente − 35) / 25, entre 0,35 et 1
```

<!-- auto:raideur -->

| Pente à côté | Raideur |
| --- | ---: |
| 35° ou moins | 35 % |
| 40° | 48 % |
| 45° | 61 % |
| 50° | 74 % |
| 55° | 87 % |
| 60° ou plus | 100 % |

<!-- /auto -->

### Les cinq intensités

| Critère | Intensité |
|---|---|
| Hauteur du vide | rampe(hauteur) × proximité × raideur, du côté où le résultat est le plus fort |
| Pente raide à côté | rampe(pente) × proximité, du côté où le résultat est le plus fort |
| Vide des deux côtés | rampe(hauteur du côté le moins haut) × la plus petite valeur de proximité × raideur des deux côtés |
| Descente raide | rampe(descente du sentier) |
| Câbles, échelles, ponts | valeur du tableau des équipements |

## 5. Appliquer vos réglages

Chaque intensité est multipliée par le curseur du critère, de 0 à 100 %. Voici la position des curseurs prévue pour chaque sensibilité :

<!-- auto:poids -->

| Critère | Gêne légère | Vertige marqué | Vertige fort |
| --- | ---: | ---: | ---: |
| Hauteur du vide | 70 % | 80 % | 95 % |
| Pente raide à côté | 60 % | 70 % | 85 % |
| Vide des deux côtés | 60 % | 70 % | 85 % |
| Descente raide | 30 % | 40 % | 60 % |
| Câbles, échelles, ponts | 40 % | 60 % | 80 % |

<!-- /auto -->

Changer un curseur ne change pas les seuils : ils dépendent seulement de la sensibilité choisie.

## 6. Combiner en une note

La **part** d’un critère est son intensité multipliée par votre réglage. La note est :

```text
note = 100 × (1 − (1 − part 1) × (1 − part 2) × … × (1 − part 5))
```

Le critère le plus fort compte entièrement. Chacun des suivants prend sa part de ce qui reste jusqu’à 100. La note monte donc avec chaque critère, sans pouvoir dépasser 100.

La fenêtre ouverte par l’icône d’information d’un passage présente ce même calcul sous forme de points qui s’additionnent, arrondis à l’unité inférieure.

### Lisser les creux

Chaque note est comparée à une moyenne avec ses deux voisines, où elle compte double :

```text
note finale = le plus grand de : note, (note d’avant + 2 × note + note d’après) / 4
```

Un creux isolé entre deux points exposés est ainsi en partie comblé, et un point très exposé garde toute sa note. Pour un point qui n’est pas le sommet d’un passage, la note finale peut donc dépasser un peu celle du calcul direct.

## 7. Donner un niveau

<!-- auto:niveaux -->

| Note | Niveau |
| --- | --- |
| moins de 30 | Rien de détecté |
| de 30 à moins de 50 | Sensible |
| de 50 à moins de 70 | Difficile |
| de 70 à moins de 85 | Très difficile |
| 85 et plus | Extrême |

<!-- /auto -->

## 8. Former les passages

1. Les points dont la note atteint 30 sont retenus.
2. Deux points retenus à moins de 40 m l’un de l’autre rejoignent le même passage. Les points situés entre eux prennent au moins le niveau « Sensible ».
3. Un passage de moins de 20 m est écarté, sauf si sa note atteint 70, ou s’il comporte un équipement et que votre curseur pour ce critère n’est pas à zéro.
4. Un point isolé qui est gardé est prolongé d’un point de chaque côté, pour rester visible.
5. Le passage prend le niveau de sa note la plus haute.

La longueur des **passages exposés** est la somme des longueurs de ces passages.

### Les raisons affichées

La raison principale est le critère le plus fort du passage. Les autres sont citées si leur part atteint 0,1 et au moins un quart de celle du premier. Les valeurs affichées dans la liste, comme « jusqu’à 34 m de vide », sont les plus fortes de **tout le passage**. La fenêtre du calcul montre celles d’**un seul point** : elles peuvent être plus petites.
