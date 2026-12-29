# Bibliothèque FR pour Synthetiq Books

Quatre modules, tout en français :

| Module | Contenu | Source |
|---|---|---|
| Webtoons FR | webtoons coréens traduits en français | API publique de MangaDex |
| Manga FR | mangas japonais traduits en français | API publique de MangaDex |
| Light Novels FR | isekai, vie scolaire, shōnen et réincarnation, écrits par des auteurs francophones | NovelFrance, « Créations originales » |
| Web Novels FR | tous les autres genres : action, fantasy, romance, horreur, science-fiction… | NovelFrance, « Créations originales » |

## Installer

Dans Synthetiq Books, ajoute l'adresse de ce dépôt aux sources, puis installe les modules dans **Extensions**.

## Ce qui est affiché

- Chaque titre a une couverture. Un webtoon ou un manga n'est listé que si son chapitre 1 est lisible en français ; un roman, que s'il a au moins un chapitre.
- Les titres pour adultes sont écartés, les chapitres payants ou réservés aussi.
- NovelFrance ne sépare pas light novels et web novels dans les créations originales : le tri se fait ici, d'après le genre.
- Les traductions de romans vendus dans le commerce ne sont pas reprises.
- Chaque liste va du plus connu au moins connu : nombre de lecteurs abonnés sur MangaDex, nombre de vues sur NovelFrance.
- Les chapitres sont lus en direct : un nouveau chapitre apparaît sans mise à jour du module.
- La liste des webtoons et mangas est préparée d'avance dans `catalogue/`, refaite toutes les 6 heures par GitHub Actions. Sans elle, le module la demande en direct : ça marche, mais plus lentement.

## Crédits et droits

- MangaDex (https://mangadex.org) et les équipes de traduction, citées dans le titre de chaque chapitre.
- NovelFrance (https://novelfrance.fr) et les auteurs, cités sur la fiche de chaque roman.
- Couvertures des webtoons et mangas : Kitsu (https://kitsu.app) et AniList (https://anilist.co), usage non commercial.

Les œuvres restent la propriété de leurs auteurs. Ce dépôt n'héberge aucune œuvre, ne contourne aucune protection et n'est affilié ni à ces sites ni à Synthetiq.

## Modifier

`src/comics.js` est la source commune de Webtoons FR et Manga FR, `src/novels.js` celle des deux modules de romans. Après un changement, augmente la version dans le manifeste, puis :

```sh
node tools/build.mjs
node --test
```

Icône : `python3 tools/icon.py manga-fr "MANGA FR"`, puis `node tools/build.mjs`.
