# Bibliothèque graphique « Crée ton clan »

Un élément = un fichier PNG. Dépose-le dans le bon dossier de `public/clan/` : il apparaît tout seul dans le configurateur
au prochain déploiement (aucun code à modifier).

| Dossier | Noms de fichier attendus |
|---|---|
| `animaux/` | `loup.png`, `corbeau.png`, `ours.png`, `cerf.png` |
| `symboles/` | `hache.png`, `bouclier.png`, `drakkar.png`, `arbre.png` |

Format : PNG, **fond transparent**, trait **sombre** (noir) sur transparent (le configurateur le teinte
à la couleur de la palette), carré ou presque, **1600 px minimum** (1100 px acceptable pour un symbole).
Un fichier plus petit que sa taille d'impression déclenche un avertissement de qualité : le configurateur
n'agrandit jamais artificiellement et ne déforme jamais une illustration.

Les ornements (anneau, filets) et la typographie sont dessinés par le code : `src/clan/ornaments.ts`
et `src/clan/engine.ts`. Un ornement se remplace en modifiant une seule fonction.
