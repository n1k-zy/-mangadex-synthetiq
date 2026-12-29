# Bibliothèque FR pour Synthetiq Books

Trois modules, tout en français :

| Module | Contenu | Source |
|---|---|---|
| Manga FR | mangas japonais traduits en français, rangés par catégorie : shōnen, romance, action, isekai, seinen, shōjo… | API publique de MangaDex |
| Webtoons FR | webtoons coréens traduits en français | API publique de MangaDex |
| Ma bibliothèque | les mangas de ton propre serveur Komga | ton serveur, à relier dans `modules/ma-bibliotheque` |

## Installer

Dans Synthetiq Books, ajoute l'adresse de ce dépôt aux sources, puis installe les modules dans **Extensions**.

## Ce qui est affiché

- Uniquement des titres classés tout public, avec une couverture et lisibles en français depuis le début (chapitre 0 ou 1, ou histoire courte). Manga FR ajoute quelques grands titres choisis à la main (`PICKED` dans `src/comics.js`), dont certains sont classés « suggestive » par MangaDex. Les chapitres qui renvoient chez un éditeur, retirés ou sans page ne sont pas listés.
- Chaque liste va du plus connu au moins connu, d'après AniList. Manga FR s'ouvre sur les titres adaptés en anime, puis sur les séries terminées et lisibles en français à 95 % au moins. Les mangas dont la traduction commence plus tard sont listés à partir de cinq chapitres. Les mangas auxquels il manque des chapitres français portent la mention « Incomplet », avec le compte sur leur fiche.
- Les chapitres sont lus en direct : un nouveau chapitre apparaît sans mise à jour du module.
- La liste des titres est préparée d'avance dans `catalogue/`, refaite toutes les 6 heures par GitHub Actions. Sans elle, le module la demande en direct : ça marche, mais plus lentement.

## Crédits et droits

- MangaDex (https://mangadex.org) et les équipes de traduction, citées dans le titre de chaque chapitre.
- Couvertures : Kitsu (https://kitsu.app) et AniList (https://anilist.co), usage non commercial.

Les œuvres restent la propriété de leurs auteurs. Ce dépôt n'héberge aucune œuvre, ne contourne aucune protection et n'est affilié ni à ces sites ni à Synthetiq.

## Modifier

`src/comics.js` est la source commune de Manga FR et Webtoons FR. Après un changement, augmente la version dans les manifestes, puis :

```sh
node tools/build.mjs
node --test
```

Icône : `python3 tools/icon.py manga-fr "MANGA FR"`, puis `node tools/build.mjs`.
