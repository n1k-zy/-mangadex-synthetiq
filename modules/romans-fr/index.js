// Romans FR : livres du domaine public en français, texte intégral au format EPUB (Projet Gutenberg).
(() => {
  "use strict";

  const SITE = "https://www.gutenberg.org";
  const BASE_QUERY = "l.fr !s.erotic";
  const PAGE_SIZE = 25;
  const REQUEST_GAP = 1000; // le site demande de rester sous une requête par seconde
  const SHELVES = {
    popular: ["Romans populaires", "s.fiction", "downloads"],
    adventure: ["Aventure", "s.adventure", "downloads"],
    detective: ["Policier", "s.detective", "downloads"],
    latest: ["Nouveautés", "s.fiction", "release_date"],
  };
  const GENRES = [
    [/science fiction/i, "Science-fiction"], [/adventure/i, "Aventure"], [/detective|mystery/i, "Policier"], [/love|romance/i, "Romance"],
    [/histor/i, "Historique"], [/short stories/i, "Nouvelles"], [/fairy tales|folklore/i, "Contes"], [/fantas/i, "Fantastique"],
    [/horror|ghost/i, "Horreur"], [/drama|theater/i, "Théâtre"], [/poetry/i, "Poésie"],
  ];
  const ADULT = /erotic|pornograph|sexual/i;
  let nextSlot = 0;

  const sleep = (ms) => new Promise((resolve) => {
    if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(resolve, ms);
    else resolve();
  });
  const decode = (value) => String(value || "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
  const tag = (xml, name) => decode((xml.match(new RegExp(`<${name}(?: [^>]*)?>([^<]*)</${name}>`)) || [])[1]);
  const entriesOf = (xml) => xml.split("<entry>").slice(1);

  async function getFeed(path) {
    if (typeof globalThis.fetchv2 !== "function") throw new Error("Le pont réseau fetchv2 est indisponible.");
    const slot = Math.max(Date.now(), nextSlot);
    nextSlot = slot + REQUEST_GAP;
    if (slot > Date.now()) await sleep(slot - Date.now());
    const response = await globalThis.fetchv2(SITE + path, {
      Accept: "application/atom+xml", "User-Agent": "SynthetiqBooks-RomansFR/1.0 (+https://github.com/nayib-crypto-edilov/-mangadex-synthetiq)",
    }, "GET", null, { followRedirects: true });
    const status = Number(response && response.status);
    if (!(status >= 200 && status < 300)) throw new Error(`Le Projet Gutenberg a répondu HTTP ${status || "inconnu"}.`);
    const xml = (await response.text()).replace(/\s+/g, " ");
    if (!xml.includes("<feed")) throw new Error("Le Projet Gutenberg a renvoyé une page inattendue.");
    return xml;
  }

  const itemOf = (id, title, author) => ({
    id, title: title.replace(/(?: \([A-Z][a-z]+\))+$/, ""), author, href: `${SITE}/ebooks/${id}`,
    image: `${SITE}/cache/epub/${id}/pg${id}.cover.medium.jpg`,
  });

  async function listBooks(terms, sort, page) {
    if (!Number.isInteger(page) || page < 1) throw new Error(`Page invalide : ${page}`);
    const query = encodeURIComponent(`${BASE_QUERY} ${terms}`).replace(/!/g, "%21");
    const xml = await getFeed(`/ebooks/search.opds/?query=${query}&sort_order=${sort}&start_index=${(page - 1) * PAGE_SIZE + 1}`);
    const books = [];
    for (const entry of entriesOf(xml)) {
      const id = (tag(entry, "id").match(/\/ebooks\/(\d+)\.opds$/) || [])[1];
      if (!id || books.some((book) => book.item.id === id)) continue;
      books.push({ icon: (entry.match(/data:image\/png;base64,([^"]*)/) || [])[1], item: itemOf(id, tag(entry, "title"), tag(entry, "content")) });
    }
    // Chaque type de document a son icône ; la plus fréquente est celle des livres, les autres (audio…) sont écartées.
    const count = (icon) => books.filter((book) => book.icon === icon).length;
    const bookIcon = books.map((book) => book.icon).sort((a, b) => count(b) - count(a))[0];
    return { items: books.filter((book) => book.icon === bookIcon).map((book) => book.item), hasMore: /<link rel="next"/.test(xml) };
  }

  async function discoveryFeed(name, page = 1) {
    if (!Object.hasOwn(SHELVES, name)) throw new Error(`Rayon inconnu : ${name}`);
    const [, terms, sort] = SHELVES[name];
    return listBooks(terms, sort, page);
  }

  async function searchResults(query, page = 1) {
    const value = String(query || "").trim();
    if (value.startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    // La ponctuation a un sens spécial dans ce moteur de recherche.
    const words = value.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return words ? listBooks(words, "downloads", page) : discoveryFeed("popular", page);
  }

  async function discoveryHome() {
    const sections = await Promise.all(Object.entries(SHELVES).map(async ([id, [title]]) => ({ id, title, items: (await discoveryFeed(id)).items })));
    return { sections: sections.filter((section) => section.items.length) };
  }

  async function loadBook(id) {
    if (!/^\d{1,7}$/.test(id)) throw new Error(`Identifiant invalide : ${id}`);
    const xml = await getFeed(`/ebooks/${id}.opds`);
    const entry = entriesOf(xml)[0] || "";
    const subjects = [...entry.matchAll(/terms\/LCSH" term="([^"]*)"/g)].map((match) => decode(match[1]));
    if (subjects.some((subject) => ADULT.test(subject))) throw new Error("Ce livre est réservé aux adultes : il n'est pas proposé ici.");
    if (tag(entry, "dcterms:language") !== "fr") throw new Error("Ce livre n'est pas en français.");
    const resources = [["epub3.images", `pg${id}-images-3.epub`], ["epub.images", `pg${id}-images.epub`], ["epub.noimages", `pg${id}.epub`]]
      .flatMap(([kind, fileName]) => {
        const link = xml.match(new RegExp(`length="(\\d+)" href="${SITE}/ebooks/${id}\\.${kind.replace(".", "\\.")}"`));
        return link ? [{ format: "epub", url: `${SITE}/cache/epub/${id}/${fileName}`, fileName, size: Number(link[1]) }] : [];
      });
    if (!resources.length) throw new Error("Ce livre n'a pas de version EPUB lisible.");
    return { entry, subjects, resources };
  }

  async function extractDetails(id) {
    const { entry, subjects } = await loadBook(id);
    const authors = [...entry.matchAll(/<name>([^<]*)<\/name>/g)].map((match) => decode(match[1]).split(", ").slice(0, 2).reverse().join(" "));
    const item = itemOf(id, tag(entry, "title"), authors.join(", "));
    return {
      ...item,
      cover: item.image,
      description: "Livre du domaine public, texte intégral en français. Source : Projet Gutenberg.",
      genres: GENRES.filter(([pattern]) => subjects.some((subject) => pattern.test(subject))).map(([, name]) => name),
      status: "Terminé",
    };
  }

  const extractResources = async (id) => (await loadBook(id)).resources;

  const handlers = { searchResults, extractDetails, extractResources, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
