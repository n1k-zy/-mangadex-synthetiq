// Webtoons FR : webtoons coréens traduits en français (API publique de MangaDex). Seuls sont listés
// les titres tout public qui ont un chapitre 1 lisible et une couverture. Tout est lu en direct :
// un nouveau webtoon ou chapitre apparaît sans mise à jour du module.
(() => {
  "use strict";

  const API = "https://api.mangadex.org";
  // MangaDex refuse les programmes qui se font passer pour un navigateur.
  const USER_AGENT = "SynthetiqBooks-WebtoonsFR/1.0 (+https://github.com/nayib-crypto-edilov/-mangadex-synthetiq)";
  const READABLE = {
    "translatedLanguage[]": ["fr"], "contentRating[]": ["safe"], "originalLanguage[]": ["ko"],
    includeExternalUrl: 0, includeUnavailable: 0, includeEmptyPages: 0, includeFuturePublishAt: 0,
  };
  const BATCH = 100;
  const PAGE_SIZE = 24;
  const HOME_SIZE = 15;
  const LATEST_SIZE = 60;
  const TTL = 10 * 60 * 1000;
  const BURST = 5; // MangaDex accepte 5 requêtes par seconde
  const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const STATUS = { ongoing: "En cours", completed: "Terminé", hiatus: "En pause", cancelled: "Arrêté" };
  const GENRES = {
    Action: "Action", Adventure: "Aventure", Comedy: "Comédie", Crime: "Crime", Drama: "Drame", Fantasy: "Fantastique",
    Historical: "Historique", Horror: "Horreur", Isekai: "Isekai", "Magical Girls": "Magical girl", Mecha: "Mecha",
    Medical: "Médical", Mystery: "Mystère", Philosophical: "Philosophique", Psychological: "Psychologique",
    Romance: "Romance", "Sci-Fi": "Science-fiction", "Slice of Life": "Tranche de vie", Sports: "Sport",
    Superhero: "Super-héros", Thriller: "Thriller", Tragedy: "Tragédie", Wuxia: "Wuxia", Animals: "Animaux",
    Cooking: "Cuisine", Magic: "Magie", "Martial Arts": "Arts martiaux", Military: "Militaire", Monsters: "Monstres",
    Music: "Musique", Ninja: "Ninja", Police: "Police", Reincarnation: "Réincarnation", Samurai: "Samouraï",
    "School Life": "Vie scolaire", Supernatural: "Surnaturel", Survival: "Survie", "Time Travel": "Voyage dans le temps",
    "Video Games": "Jeux vidéo", "Virtual Reality": "Réalité virtuelle",
  };
  const SHELVES = [
    ["romance", "Romance", ["Romance"]], ["action", "Action", ["Action", "Martial Arts"]], ["fantasy", "Fantastique", ["Fantasy", "Magic", "Isekai"]],
    ["ecole", "Vie scolaire", ["School Life"]], ["comedie", "Comédie", ["Comedy", "Slice of Life"]], ["drame", "Drame", ["Drama", "Tragedy"]],
    ["mystere", "Mystère et thriller", ["Mystery", "Thriller", "Psychological", "Crime"]], ["horreur", "Horreur et surnaturel", ["Horror", "Supernatural"]],
    ["sf", "Science-fiction", ["Sci-Fi"]],
  ];

  const covers = new Map();
  const slots = [];
  let index = null;
  let indexDate = 0;

  const sleep = (ms) => new Promise((resolve) => {
    if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(resolve, ms);
    else resolve();
  });
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const plain = (value) => text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const range = (count) => Array.from({ length: count }, (_, i) => i);
  const related = (entity, type) => (entity.relationships || []).filter((r) => r.type === type && r.attributes);

  function address(base, params) {
    const query = Object.entries(params).flatMap(([key, value]) => [].concat(value)
      .map((entry) => `${encodeURIComponent(key)}=${encodeURIComponent(entry)}`)).join("&");
    return query ? `${base}?${query}` : base;
  }

  async function request(url, body) {
    if (typeof globalThis.fetchv2 !== "function") throw new Error("Le pont réseau fetchv2 est indisponible.");
    const headers = { "User-Agent": USER_AGENT, Accept: "application/json, application/vnd.api+json, */*;q=0.8" };
    if (body) headers["Content-Type"] = "application/json";
    const response = await globalThis.fetchv2(url, headers, body ? "POST" : "GET", body || null, { followRedirects: true });
    const status = Number(response && response.status);
    if (!(status >= 200 && status < 300)) {
      const error = new Error(`${url.split("/")[2]} a répondu HTTP ${status || "inconnu"}.`);
      error.status = status;
      throw error;
    }
    return response;
  }

  const getJSON = async (url, body) => (await request(url, body)).json();

  async function mangadex(path, params = {}) {
    for (let attempt = 1; ; attempt += 1) {
      const now = Date.now();
      const slot = slots.length < BURST ? now : Math.max(now, slots[slots.length - BURST] + 1100);
      slots.push(slot);
      if (slot > now) await sleep(slot - now);
      try {
        return await getJSON(address(API + path, params));
      } catch (error) {
        if (attempt >= 3 || !(error.status === 429 || error.status >= 500)) throw error;
        await sleep(1500 * attempt);
      }
    }
  }

  // ---- Couvertures : les images de MangaDex refusent l'app, on utilise Kitsu et AniList ----

  const linkID = (manga, key) => {
    const id = ((manga.attributes || {}).links || {})[key];
    return /^\d+$/.test(id) ? id : "";
  };
  const chunks = (list, size) => range(Math.ceil(list.length / size)).map((i) => list.slice(i * size, (i + 1) * size));

  async function kitsuCovers(ids) {
    const payload = await getJSON(address("https://kitsu.app/api/edge/manga", {
      "filter[id]": ids.join(","), "fields[manga]": "posterImage", "page[limit]": 20,
    }));
    return payload.data.map((entry) => [entry.id, text((entry.attributes.posterImage || {}).small)]);
  }

  async function anilistCovers(ids) {
    const payload = await getJSON("https://graphql.anilist.co", JSON.stringify({
      query: "query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: MANGA) { id coverImage { large } } } }",
      variables: { ids: ids.map(Number) },
    }));
    return payload.data.Page.media.map((media) => [String(media.id), text((media.coverImage || {}).large)]);
  }

  // Les deux sources sont interrogées en même temps, pour ne pas attendre l'une après l'autre.
  async function addCovers(mangas) {
    const missing = mangas.filter((manga) => !covers.has(manga.id));
    if (!missing.length) return;
    const sources = [
      { key: "kt", size: 20, load: kitsuCovers, host: "https://media.kitsu.app/" },
      { key: "al", size: 50, load: anilistCovers, host: "https://s4.anilist.co/" },
    ];
    const results = await Promise.allSettled(sources.map(async ({ key, size, load, host }) => {
      const ids = [...new Set(missing.map((manga) => linkID(manga, key)).filter(Boolean))];
      const found = new Map((await Promise.all(chunks(ids, size).map(load))).flat());
      return missing.map((manga) => found.get(linkID(manga, key)) || "").map((url) => (url.startsWith(host) && !url.includes("/default.") ? url : ""));
    }));
    if (results.every((result) => result.status === "rejected")) throw new Error("Les couvertures sont momentanément indisponibles. Réessaie dans une minute.");
    const complete = results.every((result) => result.status === "fulfilled");
    missing.forEach((manga, i) => {
      const url = results.map((result) => (result.value || [])[i]).find(Boolean) || "";
      if (url || complete) covers.set(manga.id, url);
    });
  }

  // ---- Listes ----

  const namesOf = ({ attributes: { title = {}, altTitles = [] } }) => [title, ...(altTitles || [])].flatMap(Object.entries);

  function titleOf(manga) {
    const names = namesOf(manga);
    for (const language of ["fr", "en", "ja-ro", "ko-ro"]) {
      const match = names.find(([key, name]) => key === language && text(name));
      if (match) return text(match[1]);
    }
    return text((names[0] || [])[1]) || "Sans titre";
  }

  const itemOf = (manga) => ({ id: manga.id, title: titleOf(manga), href: `https://mangadex.org/title/${manga.id}`, image: covers.get(manga.id) });
  const uniqueMangas = (chapters) => [...new Map(chapters.flatMap((chapter) => related(chapter, "manga")).map((manga) => [manga.id, manga])).values()];

  // Nombre de lecteurs qui suivent chaque webtoon sur MangaDex. Sans réponse, on garde l'ordre d'arrivée.
  async function popularity(mangas) {
    const pages = await Promise.allSettled(chunks(mangas, BATCH).map((group) => mangadex("/statistics/manga", { "manga[]": group.map((manga) => manga.id) })));
    return new Map(pages.flatMap((page) => Object.entries((page.value || {}).statistics || {})).map(([id, { follows }]) => [id, Number(follows) || 0]));
  }

  // L'index : tous les webtoons dont le chapitre 1 est lisible en français, par date (recent) et par notoriété (known).
  async function download() {
    const page = (number) => mangadex("/chapter", {
      ...READABLE, "chapter[]": ["1"], limit: BATCH, offset: number * BATCH, "order[readableAt]": "desc", "includes[]": ["manga"],
    });
    // shortcut: 5 pages d'avance pour les 410 chapitres 1 de décembre 2026, la suite est demandée si besoin.
    const pages = await Promise.all(range(5).map(page));
    const count = Math.min(Math.ceil(pages[0].total / BATCH), 100);
    if (count > 5) pages.push(...await Promise.all(range(count - 5).map((i) => page(i + 5))));
    const recent = uniqueMangas(pages.flatMap((entry) => entry.data)).filter((manga) => linkID(manga, "kt") || linkID(manga, "al"));
    const follows = await popularity(recent);
    return { recent, known: [...recent].sort((a, b) => (follows.get(b.id) || 0) - (follows.get(a.id) || 0)) };
  }

  function library() {
    if (!index || Date.now() - indexDate > TTL) {
      const request = download();
      index = request;
      indexDate = Date.now();
      request.catch(() => { if (index === request) index = null; });
    }
    return index;
  }

  async function latest() {
    const [{ recent }, payload] = await Promise.all([
      library(), mangadex("/chapter", { ...READABLE, limit: LATEST_SIZE, "order[readableAt]": "desc", "includes[]": ["manga"] }),
    ]);
    const readable = new Set(recent.map((manga) => manga.id));
    return uniqueMangas(payload.data).filter((manga) => readable.has(manga.id));
  }

  async function feed(name) {
    if (name === "latest") return latest();
    if (name === "new") return (await library()).recent;
    if (name === "popular") return (await library()).known;
    const [, , genres] = SHELVES.find(([id]) => id === name) || [];
    if (!genres) throw new Error(`Rayon inconnu : ${name}`);
    return (await library()).known.filter((manga) => manga.attributes.tags.some((tag) => genres.includes(tag.attributes.name.en)));
  }

  async function cut(mangas, page) {
    const shown = mangas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    await addCovers(shown);
    return { items: shown.map(itemOf).filter((item) => item.image), hasMore: page * PAGE_SIZE < mangas.length };
  }

  function checkPage(page) {
    if (!Number.isInteger(page) || page < 1) throw new Error(`Page invalide : ${page}`);
  }

  async function discoveryFeed(name, page = 1) {
    checkPage(page);
    return cut(await feed(name), page);
  }

  async function searchResults(query, page = 1) {
    checkPage(page);
    const value = text(query);
    if (!value) return discoveryFeed("popular", page);
    if (value.startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    const words = plain(value).split(/\s+/);
    return cut((await library()).known.filter((manga) => {
      const names = namesOf(manga).map(([, name]) => plain(name)).join(" ");
      return words.every((word) => names.includes(word));
    }), page);
  }

  async function discoveryHome() {
    const shelves = [["popular", "Les plus connus"], ...SHELVES, ["latest", "Derniers chapitres"], ["new", "Nouveautés"]];
    // Un rayon en panne ne doit pas vider tout l'accueil.
    const settled = await Promise.allSettled(shelves.map(async ([name]) => (await feed(name)).slice(0, HOME_SIZE)));
    if (settled.every((shelf) => shelf.status === "rejected")) throw settled[0].reason;
    const lists = settled.map((shelf) => shelf.value || []);
    await addCovers([...new Map(lists.flat().map((manga) => [manga.id, manga])).values()]);
    const sections = shelves.map(([id, title], i) => ({ id, title, items: lists[i].map(itemOf).filter((item) => item.image) }));
    return { sections: sections.filter((section) => section.items.length) };
  }

  // ---- Fiche, chapitres et pages ----

  function checkUUID(id) {
    if (!UUID.test(id)) throw new Error(`Identifiant invalide : ${id}`);
    return id;
  }

  // Les résumés sont suivis d'une liste de liens, séparée par « --- ».
  const summaryOf = (value) => text(value).split(/\n\s*(?:---|___)/)[0]
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_]{2,}/g, "").trim();

  async function extractDetails(id) {
    const { data: manga } = await mangadex(`/manga/${checkUUID(id)}`, { "includes[]": ["author", "artist"] });
    const { description = {}, status, tags = [], contentRating } = manga.attributes;
    if (contentRating !== "safe") throw new Error("Ce titre n'est pas classé tout public.");
    await addCovers([manga]);
    const item = itemOf(manga);
    return {
      ...item,
      cover: item.image,
      description: summaryOf(description.fr) || "Résumé pas encore disponible en français.",
      author: [...new Set([...related(manga, "author"), ...related(manga, "artist")].map((r) => text(r.attributes.name)))].filter(Boolean).join(", "),
      status: STATUS[status] || "",
      genres: tags.map((tag) => GENRES[tag.attributes.name.en]).filter(Boolean),
    };
  }

  function chapterOf({ id, attributes, relationships }) {
    const number = text(attributes.chapter);
    const name = text(attributes.title);
    const teams = related({ relationships }, "scanlation_group").map((group) => text(group.attributes.name)).filter(Boolean);
    const label = number ? `Chapitre ${number}${name ? ` — ${name}` : ""}` : name || "Histoire courte";
    return {
      id,
      title: [text(attributes.volume) && `Tome ${attributes.volume}`, label, teams.length && `Équipe : ${teams.join(", ")}`].filter(Boolean).join(" · "),
      href: `https://mangadex.org/chapter/${id}`,
      number: number && Number.isFinite(Number(number)) ? Number(number) : undefined,
      releaseDate: attributes.readableAt,
      language: "fr",
    };
  }

  async function extractChapters(id) {
    checkUUID(id);
    const chapters = new Map();
    const limit = 500;
    for (let offset = 0, total = 1; offset < Math.min(total, 10000); offset += limit) {
      const payload = await mangadex(`/manga/${id}/feed`, {
        "translatedLanguage[]": ["fr"], "contentRating[]": ["safe"], includeExternalUrl: 0, includeUnavailable: 0, includeEmptyPages: 0,
        includeFuturePublishAt: 0, limit, offset, "order[volume]": "asc", "order[chapter]": "asc", "includes[]": ["scanlation_group"],
      });
      total = payload.total;
      for (const chapter of payload.data) {
        const { volume, chapter: number, title, pages, externalUrl, isUnavailable } = chapter.attributes;
        if (externalUrl || isUnavailable || !(pages > 0)) continue;
        // Plusieurs équipes traduisent parfois le même chapitre : on garde la première version.
        const key = number ? `${volume}|${number}` : `${volume}|${title || chapter.id}`;
        if (!chapters.has(key)) chapters.set(key, chapterOf(chapter));
      }
    }
    return [...chapters.values()];
  }

  // Images allégées de MangaDex (« data-saver ») : le chapitre s'affiche plus vite.
  async function extractImages(id) {
    const { baseUrl, chapter } = await mangadex(`/at-home/server/${checkUUID(id)}`);
    if (!chapter.dataSaver.length) throw new Error("Ce chapitre n'a aucune page lisible.");
    return chapter.dataSaver.map((file) => ({ url: `${baseUrl}/data-saver/${chapter.hash}/${file}`, headers: { "User-Agent": USER_AGENT } }));
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractImages, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
