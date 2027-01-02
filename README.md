# IA Circuit

Une foule de voitures pilotées par des réseaux de neurones apprend à conduire en direct, génération après génération, en partant de zéro. On peut construire ses circuits pièce par pièce dans un éditeur en plein écran, régler ou importer sa voiture, modifier le script de l'IA et faire courir les IA entre elles.

**Le site : https://etienne-lelievre.github.io/TrackMan-IA/**

La case « Stade », en bas de la vue, affiche ou cache le stade autour du circuit.

Le site marche aussi sur téléphone, avec des boutons à l'écran pour conduire. Le mode performance (en bas de la vue) simplifie l'image pour les appareils peu puissants : il se met tout seul sur téléphone ou quand l'image rame, et ne change ni les IA ni les temps.

Tout tourne dans le navigateur, sans serveur. Les circuits, les IA et l'entraînement sont gardés dans le navigateur de chaque visiteur : le bouton Exporter (onglet Progrès) en fait un fichier, à reprendre avec Importer.

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css` | La page et son apparence |
| `sim.js` | La piste, la voiture, le cerveau et l'évolution, sans affichage |
| `editeur.js` | Les pièces et les opérations de l'éditeur de circuit, sans affichage |
| `circuits.js` | Les circuits tout faits, écrits pièce après pièce |
| `circuits-reels.js` | Les 40 vrais circuits, à l'échelle 1. Tracés : [f1-circuits](https://github.com/bacinger/f1-circuits) de Tomislav Bacinger, licence MIT |
| `scene.js` | La 3D : stade, circuit, voitures |
| `voitures.js` | Les formes des trois voitures (Formule, GT, camion), triangle par triangle, et leur version allégée |
| `effets.js` | Fumée, traces de pneus, poussière et couleur des pneus selon le sol |
| `app.js` | L'interface : apprentissage, éditeur, réglages, courses |
| `aide.js` | Les points d'interrogation : tous les textes d'explication sont en haut du fichier |
| `ouvrier.js` | Les vitesses Max+ et Turbo, à cocher dans l'onglet IA : les générations calculées sur les autres cœurs du processeur |
| `sauvegarde.js` | Le fichier d'export et sa relecture |
| `ciel.jpg`, `ciel-leger.jpg` | L'image du ciel, et la même en plus petit pour le mode performance. Nuages d'après [Kloppenheim 06](https://polyhaven.com/a/kloppenheim_06_puresky) de Poly Haven, licence CC0 |
| `three.min.js`, `GLTFLoader.js` | [three.js](https://threejs.org), licence MIT |

## Essayer et vérifier

Aucune installation : il suffit d'ouvrir `index.html` dans un navigateur. Les vitesses Max+ et Turbo, et l'image du ciel, demandent en plus un petit serveur local, par exemple `python3 -m http.server`. Avec Node :

```
node test-sauvegarde.js     # l'export se relit à l'identique
node test-editeur.js        # pièces, loopings, dévers, sols, turbos, blocs, murs, circuits ouverts, types de route, blocs cubiques
node test-separateur.js    # séparateur, réunion de deux routes, routes creuses
node test-circuits.js       # circuits tout faits et vrais circuits : virages, sauts et croisements
node test-tours.js          # nombre de tours des IA
node test-aide.js           # chaque point d'interrogation a son texte
node test-turbo.js          # en Turbo, les résultats sont exactement ceux du calcul normal
node test-conduite.js       # dérapage, marche arrière, glace, sol magnétique, routes à plat, marches trop hautes
node test-physique.js       # suspension, loopings, chocs, atterrissages, ponts, piliers, tunnels, décors, barrières, routes bombées, blocs cubiques
node test-vol.js            # les IA sentent leur rotation en l'air et apprennent à freiner pour retomber à plat
node test-obstacles.js      # obstacles d'équerre sur les routes en pente, penchées ou verticales, et chocs comptés pour la punition
node test-effets.js        # couleur des pneus selon le sol, fondu, fumée en dérapage seulement
node test-voitures.js      # les trois voitures : taille, poids, roues, version allégée
node test-herbe.js          # rouler dans l'herbe, checkpoints, anciennes IA
node test-portes.js         # les arches : passage compté dessous, poteaux et bandeau solides
node test-zones.js          # zones de points sur des routes superposées
node test-commandes.js      # volant progressif ou touches tout ou rien
node test-sim.js            # les IA apprennent chaque circuit (long)
node test-sim.js 20 300 0.35 1 0     # un seul circuit, une seule graine
node test-sim.js 20 300 0.35 1 0 touches     # le même, conduit aux touches
```

## Modifier le site

Après l'ajout d'un circuit fourni, `node faire-vignettes.js` (avec Playwright) prépare sa photo en 3D dans `vignettes/`. Sans photo, sa carte montre le tracé vu de haut.

Chaque changement passe par une pull request. Une fois fusionnée dans `main`, le site se met à jour tout seul en quelques minutes.

La version affichée au-dessus du titre (`#version` dans `index.html`) s'écrit `v.1.N`, où N est le numéro de la pull request : chaque pull request la met à jour.
