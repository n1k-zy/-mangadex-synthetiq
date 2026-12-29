# Bibliothèque FR pour Synthetiq Books

Deux modules, tout en français :

| Module | Contenu | Source |
|---|---|---|
| BD & Mangas FR | mangas, manhwas, webtoons, manhuas, et la BD libre *Pepper & Carrot* | API publique de MangaDex ; peppercarrot.com |
| Romans FR | romans du domaine public, texte intégral en EPUB | Projet Gutenberg |

## Installer

Dans Synthetiq Books, ajoute l'adresse de ce dépôt aux sources, puis installe les modules dans **Extensions**.

## Ce qui est affiché

- Uniquement des titres classés tout public, avec une couverture et un chapitre 1 lisible en français.
- Les chapitres qui renvoient chez un éditeur, retirés ou sans page ne sont pas listés.
- Tout est lu en direct : un nouveau chapitre apparaît dès sa mise en ligne, sans mise à jour du module.

## Crédits et droits

- MangaDex (https://mangadex.org) et les équipes de traduction, citées dans le titre de chaque chapitre.
- Couvertures : Kitsu (https://kitsu.app) et AniList (https://anilist.co), usage non commercial.
- *Pepper & Carrot* de David Revoy, licence CC BY 4.0 (https://www.peppercarrot.com).
- Projet Gutenberg (https://www.gutenberg.org) : livres du domaine public aux États-Unis ; vérifie la situation dans ton pays.

Les œuvres restent la propriété de leurs auteurs. Ce dépôt n'héberge aucune œuvre, ne contourne aucune protection et n'est affilié ni à ces sites ni à Synthetiq.

## Tests

```sh
node --test modules/bd-fr/test.mjs modules/romans-fr/test.mjs
```
