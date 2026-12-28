# Limites et confidentialité

## Ce que l’analyse ne voit pas

Elle connaît la forme du terrain, pas le sentier lui-même.

**Elle peut manquer :**

- un sentier étroit, glissant, effondré ou enneigé ;
- une petite vire ou une marche dans le rocher ;
- un vide situé droit devant, par exemple à un belvédère ;
- un câble, une échelle ou un pont absent d’OpenStreetMap ;
- le vide sous un pont de route ou de piste.

**Elle peut signaler à tort :**

- une pente raide et boisée, où les arbres cachent le vide ;
- un chemin large et confortable au-dessus d’une pente.

**Le résultat dépend aussi des données :**

- la trace GPS peut être décalée de quelques mètres, ce qui compte beaucoup près d’une falaise ;
- hors de France, le relief est bien moins précis et des falaises peuvent manquer. Un message le signale ;
- si OpenStreetMap ne répond pas, les câbles, échelles et ponts ne sont pas pris en compte. Un message le signale aussi.

!!! warning "Rien de détecté ne veut pas dire sans danger"
    Renseignez-vous aussi auprès de personnes qui connaissent le sentier, d’un office de tourisme ou d’un gardien de refuge. Vérifiez la météo et l’état du terrain. En cas de vertige fort, un médecin peut vous aider.

## Vos données

Votre fichier GPX et le tracé exact **ne quittent pas votre navigateur**. Il n’y a ni compte, ni base de données, ni outil de mesure d’audience.

Pour afficher la carte et mesurer le relief, votre navigateur demande des zones de carte à ces services :

| Service | Ce qu’il reçoit |
|---|---|
| IGN (Géoplateforme) | Des blocs de relief entiers, d’environ 300 m ou plus, et des tuiles de carte |
| Terrain Tiles, chez Amazon Web Services | Des tuiles de relief, quand l’IGN ne couvre pas tout le parcours |
| OpenStreetMap | Des tuiles de carte, seulement si vous choisissez ce fond |
| Overpass, qui interroge OpenStreetMap | Des carrés d’environ 2 km |

Ces services voient donc le **secteur approximatif** de la randonnée et, comme tout site web, votre adresse IP. Les zones ne sont pas découpées autour de la trace, pour ne pas révéler où elle commence et où elle finit.

Une randonnée [enregistrée hors ligne](hors-ligne.md) reste sur votre appareil jusqu’à ce que vous la supprimiez. Évitez de le faire sur un ordinateur partagé.
