"use strict";

(() => {
  // À MODIFIER : l'adresse Tailscale de ton ordinateur (la même que dans manifest.json).
  const SERVEUR = "https://MON-PC.tailXXXX.ts.net";
  const API = `${SERVEUR}/api/v1`;
  const PAR_PAGE = 24;
  const STATUTS = { ONGOING: "En cours", ENDED: "Terminé", HIATUS: "En pause", ABANDONED: "Abandonné" };

  async function komga(chemin, corps) {
    if (SERVEUR.includes("XXXX")) throw new Error("Ma bibliothèque n'est pas encore reliée à ton serveur Komga : il manque son adresse.");
    const entetes = { Accept: "application/json" };
    if (corps) entetes["Content-Type"] = "application/json";
    const reponse = await globalThis.fetchv2(API + chemin, entetes, corps ? "POST" : "GET", corps ? JSON.stringify(corps) : null, {
      followRedirects: true, maxBytesHint: 8 * 1024 * 1024, responseClass: "json",
    });
    if (!reponse || reponse.status !== 200 || reponse.bodyDropped) {
      throw new Error(`Komga ne répond pas correctement (HTTP ${reponse ? reponse.status : "inconnu"}).`);
    }
    return reponse.json();
  }

  function verifier(id) {
    if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error(`Identifiant invalide : ${id}`);
    return id;
  }

  const couverture = (id) => `${API}/series/${id}/thumbnail`;
  const carte = ({ id, metadata }) => ({ id, href: `${API}/series/${id}`, title: metadata.title, image: couverture(id) });
  const liste = ({ content, last }) => ({ items: content.map(carte), hasMore: !last });
  // Komga compte les pages à partir de 0, l'app à partir de 1.
  const pagination = (page) => `page=${page - 1}&size=${PAR_PAGE}`;

  async function discoveryFeed(rayon, page = 1) {
    if (rayon === "latest") return liste(await komga(`/series/latest?${pagination(page)}`));
    return liste(await komga(`/series/list?${pagination(page)}&sort=metadata.titleSort,asc`, {}));
  }

  async function searchResults(recherche, page = 1) {
    const texte = String(recherche || "").trim();
    if (!texte || texte.startsWith("__feed:")) return discoveryFeed(texte.slice(7), page);
    return liste(await komga(`/series/list?${pagination(page)}`, { fullTextSearch: texte }));
  }

  async function extractDetails(id) {
    const serie = await komga(`/series/${verifier(id)}`);
    const { metadata, booksMetadata } = serie;
    return {
      ...carte(serie),
      cover: couverture(id),
      description: metadata.summary || booksMetadata.summary || "Pas de résumé.",
      author: [...new Set(booksMetadata.authors.map(({ name }) => name))].join(", "),
      status: STATUTS[metadata.status] || "",
      genres: metadata.genres,
    };
  }

  async function extractChapters(id) {
    const { content } = await komga("/books/list?unpaged=true&sort=metadata.numberSort,asc", {
      condition: { seriesId: { operator: "is", value: verifier(id) } },
    });
    return content.filter(({ media }) => media.status === "READY").map((tome) => ({
      id: tome.id, href: `${API}/books/${tome.id}`, title: tome.metadata.title, number: tome.metadata.numberSort,
      releaseDate: tome.metadata.releaseDate || tome.created, language: "fr",
    }));
  }

  async function extractImages(id) {
    const pages = await komga(`/books/${verifier(id)}/pages`);
    if (!pages.length) throw new Error("Ce tome n'a aucune page lisible.");
    return pages.map(({ number }) => ({ url: `${API}/books/${id}/pages/${number}`, headers: {} }));
  }

  async function discoveryHome() {
    const [tous, recents] = await Promise.all([discoveryFeed("popular"), discoveryFeed("latest")]);
    return { sections: [
      { id: "latest", title: "Ajouts récents", items: recents.items },
      { id: "popular", title: "Tous mes mangas", items: tous.items },
    ] };
  }

  const fonctions = { searchResults, extractDetails, extractChapters, extractImages, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = fonctions;
  Object.assign(globalThis, fonctions);
})();
