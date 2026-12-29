// BD & Mangas FR : mangas, manhwas, webtoons et manhuas en français (API publique de MangaDex)
// et Pepper & Carrot de David Revoy (CC BY 4.0). Seuls sont listés les titres tout public qui
// ont un chapitre 1 lisible et une couverture. Tout est lu en direct : un nouveau chapitre
// apparaît dès sa sortie, sans mise à jour du module.
(() => {
  "use strict";

  const API = "https://api.mangadex.org";
  const PEPPER = "https://www.peppercarrot.com/0_sources";
  const PEPPER_ID = "peppercarrot";
  // MangaDex refuse les programmes qui se font passer pour un navigateur.
  const USER_AGENT = "SynthetiqBooks-BDFR/1.0 (+https://github.com/nayib-crypto-edilov/-mangadex-synthetiq)";
  const READABLE = {
    "translatedLanguage[]": ["fr"], "contentRating[]": ["safe"],
    includeExternalUrl: 0, includeUnavailable: 0, includeEmptyPages: 0, includeFuturePublishAt: 0,
  };
  const ORIGINS = { manga: ["ja"], webtoon: ["ko"], manhua: ["zh", "zh-hk"] };
  const LIST_SIZE = 20;
  const ORIGIN_SIZE = 60;
  const REQUEST_GAP = 220; // MangaDex accepte 5 requêtes par seconde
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
  const PEPPER_ITEM = {
    id: PEPPER_ID,
    title: "Pepper & Carrot",
    href: "https://www.peppercarrot.com/fr/",
    image: `${PEPPER}/ep01_Potion-of-Flight/low-res/fr_Pepper-and-Carrot_by-David-Revoy_E01.jpg`,
  };

  const startsAtOne = new Map();
  const seenByFeed = new Map();
  let nextSlot = 0;

  const sleep = (ms) => new Promise((resolve) => {
    if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(resolve, ms);
    else resolve();
  });
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const plain = (value) => text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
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
      const slot = Math.max(Date.now(), nextSlot);
      nextSlot = slot + REQUEST_GAP;
      if (slot > Date.now()) await sleep(slot - Date.now());
      try {
        return await getJSON(address(API + path, params));
      } catch (error) {
        if (attempt >= 3 || !(error.status === 429 || error.status >= 500)) throw error;
        await sleep(1500 * attempt);
      }
    }
  }

  // ---- Couvertures : les images de MangaDex refusent l'app, on utilise Kitsu puis AniList ----

  const linkID = (manga, key) => {
    const id = ((manga.attributes || {}).links || {})[key];
    return /^\d+$/.test(id) ? id : "";
  };
  const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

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

  async function addCovers(mangas) {
    const covers = new Map();
    const sources = [
      { key: "kt", size: 20, load: kitsuCovers, host: "https://media.kitsu.app/" },
      { key: "al", size: 50, load: anilistCovers, host: "https://s4.anilist.co/" },
    ];
    let failures = 0;
    for (const { key, size, load, host } of sources) {
      const missing = mangas.filter((manga) => !covers.has(manga.id) && linkID(manga, key));
      try {
        const groups = await Promise.all(chunks([...new Set(missing.map((manga) => linkID(manga, key)))], size).map(load));
        const found = new Map(groups.flat().filter(([, url]) => url.startsWith(host) && !url.includes("/default.")));
        for (const manga of missing) if (found.has(linkID(manga, key))) covers.set(manga.id, found.get(linkID(manga, key)));
      } catch (_) {
        failures += 1;
      }
    }
    if (failures === sources.length) throw new Error("Les couvertures sont momentanément indisponibles. Réessaie dans une minute.");
    return covers;
  }

  // ---- Listes ----

  function titleOf(manga) {
    const { title = {}, altTitles = [] } = manga.attributes;
    const all = [title, ...altTitles];
    for (const language of ["fr", "en"]) {
      const match = all.find((entry) => text(entry[language]));
      if (match) return text(match[language]);
    }
    return text(Object.values(title)[0]) || "Sans titre";
  }

  const itemOf = (manga, covers) => ({
    id: manga.id, title: titleOf(manga), href: `https://mangadex.org/title/${manga.id}`, image: covers.get(manga.id),
  });

  async function hasFirstChapter(id) {
    if (!startsAtOne.has(id)) {
      const payload = await mangadex("/chapter", { ...READABLE, manga: id, "chapter[]": ["0", "1"], limit: 1 });
      startsAtOne.set(id, payload.total > 0);
    }
    return startsAtOne.get(id);
  }

  async function keepReadable(mangas) {
    const checks = await Promise.all(mangas.map((manga) => hasFirstChapter(manga.id)));
    return mangas.filter((_, index) => checks[index]);
  }

  // Un même titre peut revenir d'une page à l'autre : on ne le montre qu'une fois.
  function withoutRepeats(feed, page, mangas) {
    if (page === 1 || !seenByFeed.has(feed)) seenByFeed.set(feed, new Map());
    const seen = seenByFeed.get(feed);
    return mangas.filter(({ id }) => {
      if (!seen.has(id)) seen.set(id, page);
      return seen.get(id) === page;
    });
  }

  async function releases(params, limit, page) {
    const offset = (page - 1) * limit;
    const payload = await mangadex("/chapter", { ...READABLE, ...params, limit, offset, "order[readableAt]": "desc", "includes[]": ["manga"] });
    const mangas = new Map(payload.data.flatMap((chapter) => related(chapter, "manga")).map((manga) => [manga.id, manga]));
    return { mangas: [...mangas.values()], hasMore: offset + limit < Math.min(payload.total, 10000) };
  }

  async function catalogue(params, limit, page) {
    const offset = (page - 1) * limit;
    const payload = await mangadex("/manga", {
      ...params, "contentRating[]": ["safe"], "availableTranslatedLanguage[]": ["fr"], hasAvailableChapters: "true", limit, offset,
    });
    return { mangas: await keepReadable(payload.data), hasMore: offset + limit < Math.min(payload.total, 10000) };
  }

  async function feed(name, page, size = 0) {
    let result;
    if (name === "latest") {
      result = await releases({}, size || LIST_SIZE, page);
      result.mangas = await keepReadable(result.mangas);
    } else if (name === "popular") {
      result = await catalogue({ "order[followedCount]": "desc" }, size || LIST_SIZE, page);
    } else if (ORIGINS[name]) {
      result = await releases({ "originalLanguage[]": ORIGINS[name], "chapter[]": ["1"] }, size || ORIGIN_SIZE, page);
      for (const manga of result.mangas) startsAtOne.set(manga.id, true);
    } else {
      throw new Error(`Rayon inconnu : ${name}`);
    }
    return result;
  }

  async function present(key, page, { mangas, hasMore }) {
    const fresh = withoutRepeats(key, page, mangas);
    const covers = await addCovers(fresh);
    return { items: fresh.filter((manga) => covers.has(manga.id)).map((manga) => itemOf(manga, covers)), hasMore };
  }

  function checkPage(page) {
    if (!Number.isInteger(page) || page < 1) throw new Error(`Page invalide : ${page}`);
  }

  async function discoveryFeed(name, page = 1) {
    checkPage(page);
    if (name === "libre") return { items: page === 1 ? [PEPPER_ITEM] : [], hasMore: false };
    return present(name, page, await feed(name, page));
  }

  async function searchResults(query, page = 1) {
    checkPage(page);
    const value = text(query);
    if (!value) return discoveryFeed("popular", page);
    if (value.startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    const result = await present(`?${value}`, page, await catalogue({ title: value, "order[relevance]": "desc" }, LIST_SIZE, page));
    if (page === 1 && /pepper|carrot|revoy/.test(plain(value))) result.items.unshift(PEPPER_ITEM);
    return result;
  }

  async function discoveryHome() {
    const shelves = [
      ["latest", "Derniers chapitres", 12], ["popular", "Populaires", 12],
      ["manga", "Mangas", 20], ["webtoon", "Manhwas et webtoons", 20], ["manhua", "Manhuas", 20],
    ];
    // Un rayon en panne ne doit pas vider tout l'accueil.
    const settled = await Promise.allSettled(shelves.map(([name, , size]) => feed(name, 1, size)));
    if (settled.every((shelf) => shelf.status === "rejected")) throw settled[0].reason;
    const results = settled.map((shelf) => shelf.value || { mangas: [] });
    const covers = await addCovers([...new Map(results.flatMap((r) => r.mangas).map((manga) => [manga.id, manga])).values()]);
    const sections = shelves.map(([id, title], index) => ({
      id, title, items: results[index].mangas.filter((manga) => covers.has(manga.id)).map((manga) => itemOf(manga, covers)),
    }));
    return { sections: [...sections, { id: "libre", title: "BD libre", items: [PEPPER_ITEM] }].filter((section) => section.items.length) };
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
    if (id === PEPPER_ID) {
      return {
        ...PEPPER_ITEM, cover: PEPPER_ITEM.image, author: "David Revoy", status: "En cours", genres: ["Fantastique", "Comédie"],
        description: "Une jeune sorcière et son chat enchaînent les potions ratées et les aventures. BD libre de David Revoy, licence CC BY 4.0.",
      };
    }
    const { data: manga } = await mangadex(`/manga/${checkUUID(id)}`, { "includes[]": ["author", "artist"] });
    const { description = {}, status, tags = [], contentRating } = manga.attributes;
    if (contentRating !== "safe") throw new Error("Ce titre n'est pas classé tout public.");
    const { image, ...item } = itemOf(manga, await addCovers([manga]));
    return {
      ...item,
      image,
      cover: image,
      description: summaryOf(description.fr) || "Résumé pas encore disponible en français.",
      author: [...new Set([...related(manga, "author"), ...related(manga, "artist")].map((r) => text(r.attributes.name)))].filter(Boolean).join(", "),
      status: STATUS[status] || "",
      genres: tags.map((tag) => GENRES[tag.attributes.name.en]).filter(Boolean),
    };
  }

  async function pepperChapters() {
    const episodes = await getJSON(`${PEPPER}/episodes.json`);
    return episodes.filter((episode) => /^ep\d+_[\w-]+$/.test(episode.name) && episode.translated_languages.includes("fr")).map(({ name }) => {
      const number = parseInt(name.slice(2), 10);
      return { id: `${PEPPER_ID}.${name}`, title: `Épisode ${number}`, href: `https://www.peppercarrot.com/fr/webcomic/${name}.html`, number, language: "fr" };
    });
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
    if (id === PEPPER_ID) return pepperChapters();
    checkUUID(id);
    const chapters = new Map();
    const limit = 500;
    for (let offset = 0, total = 1; offset < Math.min(total, 10000); offset += limit) {
      const payload = await mangadex(`/manga/${id}/feed`, {
        ...READABLE, limit, offset, "order[volume]": "asc", "order[chapter]": "asc", "includes[]": ["scanlation_group"],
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

  async function pepperPages(name) {
    if (!/^ep\d+_[\w-]+$/.test(name)) throw new Error(`Identifiant invalide : ${name}`);
    const folder = `${PEPPER}/${name}/low-res/`;
    const listing = await (await request(`${folder}?P=fr_*`)).text();
    const pages = [];
    for (const [, page, rest] of listing.matchAll(/href="(fr_[\w-]+E\d+P\d+\.(?:jpe?g|png|gif))"([\s\S]*?)(?=<a |$)/g)) {
      const size = rest.match(/\d\d:\d\d(?:<[^>]*>|\s)*([\d.]+)([KM]?)/);
      // La dernière page est souvent une image vide d'environ 1 Ko.
      if (size && size[2] !== "M" && !(size[2] === "K" && Number(size[1]) >= 10)) continue;
      pages.push({ url: folder + page, headers: { "User-Agent": USER_AGENT } });
    }
    return pages;
  }

  async function extractImages(id) {
    let pages;
    if (String(id).startsWith(`${PEPPER_ID}.`)) {
      pages = await pepperPages(id.slice(PEPPER_ID.length + 1));
    } else {
      const { baseUrl, chapter } = await mangadex(`/at-home/server/${checkUUID(id)}`);
      pages = chapter.data.map((file) => ({ url: `${baseUrl}/data/${chapter.hash}/${file}`, headers: { "User-Agent": USER_AGENT } }));
    }
    if (!pages.length) throw new Error("Ce chapitre n'a aucune page lisible.");
    return pages;
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractImages, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
