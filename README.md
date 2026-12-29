# Bibliothèque FR pour Synthetiq Books

Deux modules, tout en français :

| Module | Contenu | Source |
|---|---|---|
| Manga FR | mangas japonais traduits en français, rangés par catégorie : shōnen, romance, action, isekai, seinen, shōjo… | API publique de MangaDex |
| Webtoons FR | webtoons coréens traduits en français | API publique de MangaDex |

## Installer

Dans Synthetiq Books, ajoute l'adresse de ce dépôt aux sources, puis installe les modules dans **Extensions**.

## Ce qui est affiché

- Uniquement des titres classés tout public, avec une couverture et lisibles en français depuis le début (chapitre 0 ou 1, ou histoire courte). Les chapitres qui renvoient chez un éditeur, retirés ou sans page ne sont pas listés.
- Chaque liste va du plus connu au moins connu, d'après le nombre de lecteurs abonnés sur MangaDex.
- Les chapitres sont lus en direct : un nouveau chapitre apparaît sans mise à jour du module.
- La liste des titres est préparée d'avance dans `catalogue/`, refaite toutes les 6 heures par GitHub Actions. Sans elle, le module la demande en direct : ça marche, mais plus lentement.

## Crédits et droits

- MangaDex (https://mangadex.org) et les équipes de traduction, citées dans le titre de chaque chapitre.
- Couvertures : Kitsu (https://kitsu.app) et AniList (https://anilist.co), usage non commercial.

Les œuvres restent la propriété de leurs auteurs. Ce dépôt n'héberge aucune œuvre, ne contourne aucune protection et n'est affilié ni à ces sites ni à Synthetiq.

## Modifier

`src/comics.js` est la source commune des deux modules. Après un changement, augmente la version dans les manifestes, puis :

```sh
node tools/build.mjs
node --test
```

Icône : `python3 tools/icon.py manga-fr "MANGA FR"`, puis `node tools/build.mjs`.

## Manga FR 1.3.0 • Fiches VF

Les fiches VF sont un index bibliographique séparé des chapitres lisibles. Le premier rayon est une sélection éditoriale. Les autres rayons de fiches regroupent les séries par genre ou lectorat. Une fiche utilise l’icône du module et renvoie à [l’index des tomes](TOMES.md). Les liens sont des recherches Fnac générées, pas des offres vérifiées. Les numéros varient selon les rééditions. Le signe + dans src/editions.txt signale les listes partielles. Les fiches sont mises à jour manuellement puis intégrées avec node tools/build.mjs.

Repères des éditeurs pour [Naruto](https://www.kana.fr/produit/naruto-t72/), [Dragon Ball](https://www.glenat.com/glenat-manga/dragon-ball-edition-originale-tome-42-9782723449397/) et [Tokyo Ghoul](https://www.glenat.com/glenat-manga/tokyo-ghoul-tome-14-9782344010266/).
