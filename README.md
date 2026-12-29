# Bibliothèque FR pour Synthetiq Books

Trois modules, tout en français :

| Module | Contenu | Source |
|---|---|---|
| Webtoons FR | webtoons coréens traduits en français | API publique de MangaDex |
| Light Novels FR | isekai, vie scolaire, shōnen et réincarnation, écrits par des auteurs francophones | NovelFrance, « Créations originales » |
| Web Novels FR | tous les autres genres : action, fantasy, romance, horreur, science-fiction… | NovelFrance, « Créations originales » |

## Installer

Dans Synthetiq Books, ajoute l'adresse de ce dépôt aux sources, puis installe les modules dans **Extensions**.

## Ce qui est affiché

- Chaque titre a une couverture. Un webtoon n'est listé que si son chapitre 1 est lisible en français ; un roman, que s'il a au moins un chapitre.
- Les titres pour adultes sont écartés, les chapitres payants ou réservés aussi.
- NovelFrance ne sépare pas light novels et web novels dans les créations originales : le tri se fait ici, d'après le genre.
- Les traductions de romans vendus dans le commerce ne sont pas reprises.
- Chaque liste va du plus connu au moins connu : nombre de lecteurs abonnés sur MangaDex, nombre de vues sur NovelFrance.
- Tout est lu en direct : un nouveau titre ou chapitre apparaît sans mise à jour du module.

## Crédits et droits

- MangaDex (https://mangadex.org) et les équipes de traduction, citées dans le titre de chaque chapitre.
- NovelFrance (https://novelfrance.fr) et les auteurs, cités sur la fiche de chaque roman.
- Couvertures des webtoons : Kitsu (https://kitsu.app) et AniList (https://anilist.co), usage non commercial.

Les œuvres restent la propriété de leurs auteurs. Ce dépôt n'héberge aucune œuvre, ne contourne aucune protection et n'est affilié ni à ces sites ni à Synthetiq.

## Modifier

`src/novels.js` est la source commune des deux modules de romans. Après un changement, augmente la version dans le manifeste, puis :

```sh
node tools/build.mjs
node --test
```
