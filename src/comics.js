// Webtoons coréens et mangas japonais traduits en français (API publique de MangaDex). Seuls sont listés
// les titres tout public lisibles depuis le début, plus les grands titres de PICKED ; tous ont une couverture.
// Le catalogue préparé de Manga FR ajoute les mangas dont le français commence plus tard (lateStarters).
// Source commune de Webtoons FR et Manga FR : tools/build.mjs en fait deux fichiers.
// La liste des titres est préparée d'avance (catalogue/, refaite par GitHub Actions) ; sans elle, elle est
// demandée en direct. Les chapitres sont toujours lus en direct.
(() => {
  "use strict";

  const MODULE = "__MODULE__";
  const ORIGIN = "__ORIGIN__"; // « ko » : webtoons, « ja » : mangas
  const REPOSITORY = "n1k-zy/-mangadex-synthetiq";
  const CATALOGUE = `https://raw.githubusercontent.com/${REPOSITORY}/HEAD/catalogue/${MODULE}`;
  const API = "https://api.mangadex.org";
  // MangaDex refuse les programmes qui se font passer pour un navigateur.
  const USER_AGENT = `SynthetiqBooks-${MODULE}/1.2 (+https://github.com/${REPOSITORY})`;
  const READABLE = {
    "translatedLanguage[]": ["fr"], "contentRating[]": ["safe"], "originalLanguage[]": [ORIGIN],
    includeExternalUrl: 0, includeUnavailable: 0, includeEmptyPages: 0, includeFuturePublishAt: 0,
  };
  // Un titre est lisible depuis le début s'il a l'un de ces chapitres ; « none » : les histoires courtes, sans numéro.
  const FIRST_CHAPTERS = ["0", "0.1", "1", "1.0", "1.1", "01", "001", "none"];
  // Grands titres choisis à la main : très traduits en français, mais écartés par les règles générales.
  const PICKED = ORIGIN === "ja" ? [
    // Leur premier chapitre français ne porte pas le numéro 1.
    "0d545e62-d4cd-4e65-a65c-a5c46b794918", // JoJo, partie 3
    "5ed1f8fc-a119-4cbc-aeae-26ce2bd3f838", // JoJo, partie 4
    "2725e983-81c3-4a62-8e97-5027c5996c2b", // JoJo, partie 5
    "003e7fbf-f047-4783-a7df-1533a2a653d4", // Yowamushi Pedal
    "d00bd104-d9b2-4ee9-a088-b5065d1c406a", // A Certain Scientific Railgun
    "b0b721ff-c388-4486-aa0f-c2b0bb321512", // Frieren
    // Classés « suggestive » par MangaDex, surtout pour leur violence.
    "1044287a-73df-48d0-b0b2-5327f32dd651", // JoJo, partie 7 en couleurs
    "7a9d76c3-42b9-4bcf-81d7-ad307d2ea971", // JoJo, partie 8 en couleurs
    "f5e3baad-3cd4-427c-a2ec-ad7d776b370d", // BEASTARS
    "85a99758-de39-471e-9f6d-800547f53d0a", // Tougen Anki
    "b5b21ca1-bba5-4b9a-8cd1-6248f731650b", // Record of Ragnarok
    "ea3122bb-0c28-4669-8686-d6df1274512f", // Baki the Grappler
    "c727d921-4294-455b-9bcc-2f0c7d29cd9a", // Rokudenashi Blues
    "e8d89021-c5e3-4f1c-aa21-fd275344b136", // Toaru Kagaku no Accelerator
    "73d421a5-382c-41d5-8dfc-ef54db140a3b", // Code Geass: Oz the Reflection
    "a77742b1-befd-49a4-bff5-1ad4e6b0ef7b", // Chainsaw Man
    "936f0ba5-ca65-4de4-99b1-528c02a4454d", // Hunter x Hunter en couleurs
    "192aa767-2479-42c1-9780-8d65a2efd36a", // Gachiakuta
    "e18fe8c6-f6dc-4f05-8462-7b2083ff9a6c", // Les Carnets de l'apothicaire
    "643561e6-5c27-4382-95d3-8e84894a3fb6", // My Love Story with Yamada-kun at Lv999
    "7643e9f6-8455-4a58-b7e8-bf6cd00f5251", // Tsukimichi
    "77fd8118-61b0-4b1f-95a6-2b839d754f81", // Reincarnated as a Sword
    "d8f1d7da-8bb1-407b-8be3-10ac2894d3c6", // Isekai Uncle
    "0b3f409c-2bda-40b7-9d1d-1039c0b7d62a", // Hanma Baki
    "b76a0506-5168-431b-8acc-fa340a042f93", // Tenkaichi
    "68a2147c-7688-41a2-b1c8-8ad1eb4b9b22", // Full Metal Panic! Σ
  ] : [];
  const PICKED_RATINGS = ["safe", "suggestive"];
  const BATCH = 100;
  const PAGE_SIZE = 24;
  const HOME_SIZE = 15;
  const LATEST_SIZE = 60;
  const LATEST_WAIT = 4000;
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
  const DEMOGRAPHICS = { shounen: "Shōnen", seinen: "Seinen", shoujo: "Shōjo", josei: "Josei" };
  // Seul le catalogue préparé sait quels titres ont un anime ou sont complets : sans lui, ces rayons sont vides et donc cachés.
  const TOP_SHELVES = ORIGIN === "ja" ? [["anime", "Vus en anime", ["Anime"]], ["complets", "Séries complètes", ["Complet"]]] : [];
  const SHELVES = ORIGIN === "ja" ? [
    ["shonen", "Shōnen", ["shounen"]], ["romance", "Romance", ["Romance"]], ["action", "Action et aventure", ["Action", "Adventure", "Martial Arts"]],
    ["isekai", "Isekai et réincarnation", ["Isekai", "Reincarnation"]], ["seinen", "Seinen", ["seinen"]], ["shojo", "Shōjo et josei", ["shoujo", "josei"]],
    ["fantasy", "Fantastique et magie", ["Fantasy", "Magic"]], ["ecole", "Vie scolaire", ["School Life"]], ["comedie", "Comédie", ["Comedy"]],
    ["sport", "Sport", ["Sports"]], ["mystere", "Mystère et thriller", ["Mystery", "Thriller", "Psychological", "Crime"]],
    ["horreur", "Horreur et surnaturel", ["Horror", "Supernatural"]], ["sf", "Science-fiction et mecha", ["Sci-Fi", "Mecha"]],
    ["quotidien", "Tranche de vie", ["Slice of Life"]], ["courtes", "Histoires courtes", ["Oneshot"]],
  ] : [
    ["romance", "Romance", ["Romance"]], ["action", "Action", ["Action", "Martial Arts"]], ["fantasy", "Fantastique", ["Fantasy", "Magic", "Isekai"]],
    ["ecole", "Vie scolaire", ["School Life"]], ["comedie", "Comédie", ["Comedy", "Slice of Life"]], ["drame", "Drame", ["Drama", "Tragedy"]],
    ["mystere", "Mystère et thriller", ["Mystery", "Thriller", "Psychological", "Crime"]], ["horreur", "Horreur et surnaturel", ["Horror", "Supernatural"]],
    ["sf", "Science-fiction", ["Sci-Fi"]],
  ];
  // Langues utiles à la recherche ; les autres alourdiraient le catalogue.
  const SEARCHED = ["fr", "en", "ja-ro", "ja", "ko-ro", "ko"];

  const covers = new Map();
  const slots = [];
  let index = null;
  let indexDate = 0;

  const sleep = (ms) => new Promise((resolve) => {
    if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(resolve, ms);
    else resolve();
  });
  // Au-delà du délai, on s'en passe : un site lent ne doit pas retenir tout l'accueil.
  const soon = (promise, ms) => (typeof globalThis.setTimeout !== "function" ? promise : Promise.race([
    promise, sleep(ms).then(() => { throw new Error("Le site met trop de temps à répondre."); }),
  ]));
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
    const response = await globalThis.fetchv2(url, headers, body ? "POST" : "GET", body || null, {
      followRedirects: true, maxBytesHint: 8 * 1024 * 1024, responseClass: "json", // sinon l'app jette les grosses réponses
    });
    const status = Number(response && response.status);
    if (!(status >= 200 && status < 300)) {
      const error = new Error(`${url.split("/")[2]} a répondu HTTP ${status || "inconnu"}.`);
      error.status = status;
      throw error;
    }
    if (response.bodyDropped) {
      const error = new Error(`La réponse de ${url.split("/")[2]} est trop volumineuse pour l'app.`);
      error.status = 413;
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
        // Sans statut, la connexion a été coupée : on réessaie aussi.
        if (attempt >= 3 || (error.status && error.status !== 429 && error.status < 500)) throw error;
        await sleep(error.status === 429 ? 1500 * attempt : 400 * attempt);
      }
    }
  }

  // ---- Couvertures : les images de MangaDex refusent l'app, on utilise Kitsu et AniList ----

  const linkID = (manga, key) => {
    const id = (manga.attributes.links || {})[key];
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
    const missing = mangas.filter(({ id, cover }) => !cover && !covers.has(id));
    if (!missing.length) return;
    const sources = [
      { key: "kt", size: 20, load: kitsuCovers, host: "https://media.kitsu.app/" },
      { key: "al", size: 50, load: anilistCovers, host: "https://s4.anilist.co/" },
    ];
    const results = await Promise.allSettled(sources.map(async ({ key, size, load, host }) => {
      const ids = [...new Set(missing.map((manga) => manga[key]).filter(Boolean))];
      const found = new Map((await Promise.all(chunks(ids, size).map(load))).flat());
      return missing.map((manga) => found.get(manga[key]) || "").map((url) => (url.startsWith(host) && !url.includes("/default.") ? url : ""));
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

  // Un titre, réduit à ce qui sert aux listes et à la recherche.
  const entryOf = (manga) => ({
    id: manga.id, title: titleOf(manga), names: plain([...new Set(namesOf(manga).filter(([language]) => SEARCHED.includes(language)).map(([, name]) => text(name)))].join(" ")),
    genres: [manga.attributes.publicationDemographic, ...(manga.attributes.tags || []).map((tag) => tag.attributes.name.en)].filter(Boolean), kt: linkID(manga, "kt"), al: linkID(manga, "al"),
    last: manga.attributes.status === "completed" ? Number(manga.attributes.lastChapter) || 0 : 0,
  });
  // « Incomplet » est placé devant : l'app coupe la fin des titres longs.
  const itemOf = ({ id, title, cover, partial }) => ({ id, title: partial ? `Incomplet · ${title}` : title, href: `https://mangadex.org/title/${id}`, image: cover || covers.get(id) || "" });
  const uniqueMangas = (chapters) => [...new Map(chapters.flatMap((chapter) => related(chapter, "manga")).map((manga) => [manga.id, manga])).values()];

  const startsHere = (chapter) => chapter.attributes.chapter !== null
    || related(chapter, "manga").some((manga) => manga.attributes.tags.some((tag) => tag.attributes.name.en === "Oneshot"));

  // Nombre de lecteurs qui suivent chaque titre sur MangaDex. Sans réponse, on garde l'ordre d'arrivée.
  async function popularity(mangas) {
    const pages = await Promise.allSettled(chunks(mangas, BATCH).map((group) => mangadex("/statistics/manga", { "manga[]": group.map((manga) => manga.id) })));
    return new Map(pages.flatMap((page) => Object.entries((page.value || {}).statistics || {})).map(([id, { follows }]) => [id, Number(follows) || 0]));
  }

  // L'index : tous les titres lisibles en français depuis le début, du plus connu au moins connu.
  async function download() {
    const page = (number) => mangadex("/chapter", {
      ...READABLE, "chapter[]": FIRST_CHAPTERS, limit: BATCH, offset: number * BATCH, "order[readableAt]": "desc", "includes[]": ["manga"],
    });
    // shortcut: 5 pages d'avance suffisent aux webtoons (410 titres fin 2026) ; les mangas en demandent plus.
    const pages = await Promise.all(range(5).map(page));
    const count = Math.min(Math.ceil(pages[0].total / BATCH), 100);
    if (count > 5) pages.push(...await Promise.all(range(count - 5).map((i) => page(i + 5))));
    const picked = PICKED.length ? (await mangadex("/manga", { "ids[]": PICKED, "contentRating[]": PICKED_RATINGS, limit: BATCH })).data : [];
    const found = uniqueMangas(pages.flatMap((entry) => entry.data).filter(startsHere)).filter(({ id }) => !PICKED.includes(id));
    const mangas = found.concat(picked).map(entryOf).filter(({ kt, al }) => kt || al);
    const follows = await popularity(mangas);
    // « rank » garde l'ordre d'arrivée, du plus récent au plus ancien.
    return mangas.map((manga, rank) => ({ ...manga, rank })).sort((a, b) => (follows.get(b.id) || 0) - (follows.get(a.id) || 0));
  }

  async function prepared() {
    const { titles, parts = 1 } = await getJSON(`${CATALOGUE}.json`);
    if (!Array.isArray(titles) || !titles.length) throw new Error("Le catalogue est vide.");
    const rest = await Promise.allSettled(range(parts - 1).map((i) => getJSON(`${CATALOGUE}-${i + 2}.json`)));
    return titles.concat(rest.flatMap((part) => (part.value || { titles: [] }).titles));
  }

  function library() {
    if (!index || Date.now() - indexDate > TTL) {
      const request = prepared().catch(download);
      index = request;
      indexDate = Date.now();
      request.catch(() => { if (index === request) index = null; });
    }
    return index;
  }

  async function latest() {
    const [mangas, payload] = await Promise.all([
      library(), soon(mangadex("/chapter", { ...READABLE, limit: LATEST_SIZE, "order[readableAt]": "desc", "includes[]": ["manga"] }), LATEST_WAIT),
    ]);
    const known = new Map(mangas.map((manga) => [manga.id, manga]));
    return uniqueMangas(payload.data).map(({ id }) => known.get(id)).filter(Boolean);
  }

  async function feed(name) {
    if (name === "latest") return latest();
    if (name === "new") return [...await library()].sort((a, b) => a.rank - b.rank);
    if (name === "popular") return library();
    const [, , genres] = [...TOP_SHELVES, ...SHELVES].find(([id]) => id === name) || [];
    if (!genres) throw new Error(`Rayon inconnu : ${name}`);
    return (await library()).filter((manga) => manga.genres.some((genre) => genres.includes(genre)));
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
    return cut((await library()).filter(({ names }) => words.every((word) => names.includes(word))), page);
  }

  async function discoveryHome() {
    const shelves = [...TOP_SHELVES, ["popular", "Les plus connus"], ...SHELVES, ["latest", "Derniers chapitres"], ["new", "Nouveautés"]];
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
    const { description = {}, status, tags = [], contentRating, publicationDemographic } = manga.attributes;
    if (contentRating !== "safe" && !PICKED.includes(id)) throw new Error("Ce titre n'est pas classé tout public.");
    const entry = (await soon(index || prepared(), LATEST_WAIT).catch(() => [])).find((known) => known.id === id) || entryOf(manga);
    await addCovers([entry]);
    const item = itemOf(entry);
    return {
      ...item,
      cover: item.image,
      description: (entry.partial ? `Incomplet en français : ${entry.partial}.\n\n` : "") + (summaryOf(description.fr) || "Résumé pas encore disponible en français."),
      author: [...new Set([...related(manga, "author"), ...related(manga, "artist")].map((r) => text(r.attributes.name)))].filter(Boolean).join(", "),
      status: STATUS[status] || "",
      genres: [DEMOGRAPHICS[publicationDemographic], ...tags.map((tag) => GENRES[tag.attributes.name.en])].filter(Boolean),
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
        "translatedLanguage[]": ["fr"], "contentRating[]": PICKED.includes(id) ? PICKED_RATINGS : ["safe"], includeExternalUrl: 0, includeUnavailable: 0, includeEmptyPages: 0,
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

  // Port 443 : certains réseaux bloquent les autres ports des serveurs d'images.
  // Images allégées de MangaDex (« data-saver ») : le chapitre s'affiche plus vite.
  async function extractImages(id) {
    const { baseUrl, chapter } = await mangadex(`/at-home/server/${checkUUID(id)}`, { forcePort443: "true" });
    if (!chapter.dataSaver.length) throw new Error("Ce chapitre n'a aucune page lisible.");
    return chapter.dataSaver.map((file) => ({ url: `${baseUrl}/data-saver/${chapter.hash}/${file}`, headers: { "User-Agent": USER_AGENT } }));
  }

  // Notoriété et adaptation en anime d'après AniList : MangaDex met en avant beaucoup de titres de niche.
  async function anilistRanking(mangas) {
    const found = new Map();
    for (const ids of chunks([...new Set(mangas.map(({ al }) => al).filter(Boolean))], 50)) {
      const body = JSON.stringify({
        query: "query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: MANGA) { id popularity relations { edges { relationType node { type } } } } } }",
        variables: { ids: ids.map(Number) },
      });
      for (let attempt = 1; ; attempt += 1) {
        try {
          for (const { id, popularity, relations } of (await getJSON("https://graphql.anilist.co", body)).data.Page.media) {
            const anime = relations.edges.some((edge) => edge.relationType === "ADAPTATION" && edge.node.type === "ANIME");
            found.set(String(id), { popularity: Number(popularity) || 0, anime });
          }
          break;
        } catch (error) {
          if (attempt >= 3) throw error;
          await sleep(60000);
        }
      }
      await sleep(2500);
    }
    return found;
  }

  // Compare les chapitres lisibles en français au total : le dernier chapitre d'une série terminée, sinon le plus grand numéro traduit.
  async function coverage({ id, last }) {
    const numbers = (await extractChapters(id).catch(() => [])).map(({ number }) => Math.floor(number)).filter((number) => number >= 1);
    const read = new Set(numbers).size;
    const total = Math.floor(last) || Math.max(0, ...numbers);
    const enough = read >= total * 0.95;
    const start = Math.min(...numbers) > 1 ? `, à partir du chapitre ${Math.min(...numbers)}` : "";
    return { read, complete: last >= 2 && enough, partial: read && !enough ? `${read} chapitre${read > 1 ? "s lisibles" : " lisible"} sur ${total}${start}` : undefined };
  }

  // Mangas sans premier chapitre français. Trop longs à chercher depuis l'app : seul le catalogue préparé les contient.
  async function lateStarters(known) {
    const ids = new Set(known.map(({ id }) => id));
    const mangas = new Map();
    for (let offset = 0, total = 1; offset < Math.min(total, 10000); offset += BATCH) {
      const payload = await mangadex("/manga", {
        "availableTranslatedLanguage[]": ["fr"], "originalLanguage[]": [ORIGIN], "contentRating[]": ["safe"], limit: BATCH, offset, "order[createdAt]": "desc",
      });
      total = payload.total;
      for (const manga of payload.data) if (!ids.has(manga.id)) mangas.set(manga.id, manga);
    }
    return [...mangas.values()].map(entryOf).filter(({ kt, al }) => kt || al).map((manga, i) => ({ ...manga, rank: known.length + i }));
  }

  // Réservé à tools/catalogue.mjs : l'app ignore ce qui n'est pas annoncé dans le manifeste.
  async function buildCatalogue() {
    const mangas = await download();
    const covered = new Map();
    if (ORIGIN === "ja") {
      const late = await lateStarters(mangas);
      for (const group of chunks([...mangas, ...late], 5)) await Promise.all(group.map(async (manga) => covered.set(manga.id, await coverage(manga))));
      // En dessous de cinq chapitres au milieu d'une histoire, il n'y a presque rien à lire.
      mangas.push(...late.filter(({ id }) => covered.get(id).read >= 5));
    }
    for (let pass = 0; pass < 2; pass += 1) {
      for (const group of chunks(mangas.filter(({ id }) => !covers.has(id)), BATCH)) {
        await addCovers(group).catch(() => {});
        await sleep(5000); // AniList accepte 30 requêtes par minute
      }
    }
    const ranking = await anilistRanking(mangas);
    const popularity = ({ al }) => (ranking.get(al) || { popularity: 0 }).popularity;
    const sorted = mangas.filter(({ id }) => covers.get(id)).sort((a, b) => popularity(b) - popularity(a));
    return sorted.map(({ kt, al, last, ...manga }) => ({
      ...manga, cover: covers.get(manga.id), partial: (covered.get(manga.id) || {}).partial,
      genres: [(ranking.get(al) || {}).anime && "Anime", (covered.get(manga.id) || {}).complete && "Complet", ...manga.genres].filter(Boolean),
    }));
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractImages, discoveryHome, discoveryFeed, buildCatalogue };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
