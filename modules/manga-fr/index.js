// Webtoons coréens et mangas japonais traduits en français (API publique de MangaDex). Seuls sont listés
// les titres tout public qui sont lisibles depuis le début et ont une couverture.
// Source commune de Webtoons FR et Manga FR : tools/build.mjs en fait deux fichiers.
// La liste des titres est préparée d'avance (catalogue/, refaite par GitHub Actions) ; sans elle, elle est
// demandée en direct. Les chapitres sont toujours lus en direct.
(() => {
  "use strict";

  const MODULE = "manga-fr";
  const ORIGIN = "ja"; // « ko » : webtoons, « ja » : mangas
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
  });
  const itemOf = ({ id, title, cover }) => ({ id, title, href: `https://mangadex.org/title/${id}`, image: cover || covers.get(id) || "" });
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
    const mangas = uniqueMangas(pages.flatMap((entry) => entry.data).filter(startsHere)).map(entryOf).filter(({ kt, al }) => kt || al);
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
    const [, , genres] = SHELVES.find(([id]) => id === name) || [];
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
    const { description = {}, status, tags = [], contentRating, publicationDemographic } = manga.attributes;
    if (contentRating !== "safe") throw new Error("Ce titre n'est pas classé tout public.");
    const entry = (await soon(index || prepared(), LATEST_WAIT).catch(() => [])).find((known) => known.id === id) || entryOf(manga);
    await addCovers([entry]);
    const item = itemOf(entry);
    return {
      ...item,
      cover: item.image,
      description: summaryOf(description.fr) || "Résumé pas encore disponible en français.",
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

  // Port 443 : certains réseaux bloquent les autres ports des serveurs d'images.
  // Images allégées de MangaDex (« data-saver ») : le chapitre s'affiche plus vite.
  async function extractImages(id) {
    const { baseUrl, chapter } = await mangadex(`/at-home/server/${checkUUID(id)}`, { forcePort443: "true" });
    if (!chapter.dataSaver.length) throw new Error("Ce chapitre n'a aucune page lisible.");
    return chapter.dataSaver.map((file) => ({ url: `${baseUrl}/data-saver/${chapter.hash}/${file}`, headers: { "User-Agent": USER_AGENT } }));
  }

  // Réservé à tools/catalogue.mjs : l'app ignore ce qui n'est pas annoncé dans le manifeste.
  async function buildCatalogue() {
    const mangas = await download();
    for (let pass = 0; pass < 2; pass += 1) {
      for (const group of chunks(mangas.filter(({ id }) => !covers.has(id)), BATCH)) {
        await addCovers(group).catch(() => {});
        await sleep(5000); // AniList accepte 30 requêtes par minute
      }
    }
    return mangas.filter(({ id }) => covers.get(id)).map(({ kt, al, ...manga }) => ({ ...manga, cover: covers.get(manga.id) }));
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractImages, discoveryHome, discoveryFeed, buildCatalogue };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();

// Extension de découverte réservée à Manga FR. Les fiches ne simulent jamais de chapitres.
(() => {
  const api = globalThis.SynthetiqModule;
  const original = { ...api };
  const labels = {s:"Shōnen",j:"Shōjo",n:"Seinen",r:"Romance",a:"Action et aventure",c:"Comédie",m:"Mystère",p:"Sport",f:"Science-fiction",h:"Horreur et surnaturel",i:"Isekai"};
  const groups = {shonen:"s",romance:"r",shojo:"j",seinen:"n",action:"a",mystere:"m",horreur:"h",sport:"p",sf:"f",comedie:"c",isekai:"i"};
  const key = s => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g,"");
  const series = [["Naruto","72","sa"],["One Piece","110+","sa"],["Dragon Ball","42","sa","Dragon Ball Z DBZ"],["Tokyo Ghoul","14","nh"],["L’Attaque des Titans","34","sah","Shingeki no Kyojin SNK Attack on Titan"],["Death Note","12","sm"],["Demon Slayer","23","sah","Kimetsu no Yaiba"],["Jujutsu Kaisen","30","sah","JJK"],["Bleach","74","sah"],["Hunter × Hunter","37+","sa","Hunter x Hunter HxH"],["My Hero Academia","42","sa","Boku no Hero Academia MHA"],["Fullmetal Alchemist","27","sa","FMA"],["Chainsaw Man","18+","sah"],["One-Punch Man","30+","nac","One Punch Man OPM"],["Berserk","41+","nah"],["Dragon Ball Super","23+","sa"],["Tokyo Ghoul:re","16","nh"],["Boruto Naruto Next Generations","20","sa"],["Boruto Two Blue Vortex","3+","sa"],["Fairy Tail","63","sa"],["Black Clover","36+","sa"],["Tokyo Revengers","31","sa"],["Dr. Stone","26+","saf"],["The Promised Neverland","20","smh"],["Assassination Classroom","21","sc"],["Soul Eater","25","sah"],["Fire Force","34","sa"],["Seven Deadly Sins","41","sa","Nanatsu no Taizai"],["Blue Exorcist","30+","sah"],["D.Gray-man","28+","sah"],["Shaman King","32","sa"],["Yu Yu Hakusho","19","sa","Yuyu Hakusho"],["Saint Seiya","28","sa","Les Chevaliers du Zodiaque"],["Kenshin le vagabond","28","sa","Rurouni Kenshin"],["City Hunter","35","sa","Nicky Larson"],["GTO","25","sc","Great Teacher Onizuka"],["Ranma 1/2","38","scr"],["Inu-Yasha","56","sar","Inuyasha"],["Magi","37","sa"],["Toriko","43","sa"],["Reborn!","42","sa"],["Food Wars!","36","sc"],["Haikyu!!","45","sp","Haikyuu"],["Blue Lock","25+","sp"],["Slam Dunk","31","sp"],["Kuroko’s Basket","30","sp","Kuroko no Basket"],["Eyeshield 21","37","sp"],["Captain Tsubasa","37","sp","Olive et Tom"],["Hajime no Ippo","46+","sp","Ippo"],["Bakuman","20","sc"],["Spy × Family","14+","sac","Spy x Family"],["Dandadan","15+","sach"],["Kaiju No 8","13+","sa","Kaiju 8"],["Sakamoto Days","18+","sac"],["Frieren","12+","sa","Sousou no Frieren"],["Hell’s Paradise","13","sah","Jigokuraku"],["Mashle","18","sac"],["Mob Psycho 100","16","sac"],["Détective Conan","100+","sm","Detective Conan"],["JoJo’s Bizarre Adventure Phantom Blood","5","sa","Jojo"],["JoJo’s Bizarre Adventure Battle Tendency","7","sa"],["JoJo’s Bizarre Adventure Stardust Crusaders","16","sa"],["JoJo’s Bizarre Adventure Diamond is Unbreakable","18","sa"],["JoJo’s Bizarre Adventure Golden Wind","17","sa"],["JoJo’s Bizarre Adventure Stone Ocean","17","sa"],["Vinland Saga","28+","na"],["Vagabond","37+","na"],["Kingdom","70+","na"],["Monster","18","nm"],["20th Century Boys","22","nmf"],["Pluto","8","nmf"],["Akira","6","naf"],["Gantz","37","nafh"],["Parasite","10","nfh","Kiseiju"],["Ajin","17","nah"],["Erased","9","nm"],["Bonne nuit Punpun","13","n","Oyasumi Punpun"],["Oshi no Ko","16","nm"],["Kaguya-sama Love is War","28","nrc"],["Les Carnets de l’apothicaire","13+","nm","Kusuriya no Hitorigoto"],["Nana","21+","jr"],["Fruits Basket","23","jrc"],["Sailor Moon","12","ja"],["Card Captor Sakura","12","ja","Cardcaptor Sakura"],["Vampire Knight","19","jrh"],["Blue Spring Ride","13","jr","Ao Haru Ride"],["Orange","7","jrf"],["Sawako","30","jr","Kimi ni Todoke"],["Lovely Complex","17","jrc"],["Maid Sama!","18","jrc"],["Divine Nanami","25","jr","Kamisama Kiss"],["Yona princesse de l’aube","40+","jra","Akatsuki no Yona"],["A Sign of Affection","10+","jr"],["Your Lie in April","11","sr","Shigatsu wa Kimi no Uso"],["A Silent Voice","7","s","Koe no Katachi"],["Your Name","3","rf","Kimi no Na wa"],["Horimiya","16+","src"],["The Quintessential Quintuplets","14","src"],["Rent-A-Girlfriend","25+","src"],["Komi cherche ses mots","15+","src"],["Blue Box","12+","srp"],["Sexy Cosplay Doll","12+","nrc","My Dress-Up Darling"],["Otaku Otaku","11","rc","Wotakoi"],["Beastars","22","sr"],["Claymore","27","sah"],["Pandora Hearts","24","sah"],["Black Butler","33+","sh","Kuroshitsuji"],["Soul Eater Not!","5","sc"],["Chobits","8","nrf"],["Blame!","10","nf"],["Dr Slump","18","sc"],["Astra Lost in Space","5","sf"],["The Ancient Magus Bride","18+","sr"],["Moi quand je me réincarne en Slime","24+","sai"],["Overlord","16+","nai"],["The Rising of the Shield Hero","22+","ai"],["Mushoku Tensei","18+","ai"]].map(([title,count,codes,aliases=""]) => {
    const slug = key(title);
    const id = "vf-"+slug;
    const image = "https://raw.githubusercontent.com/n1k-zy/-mangadex-synthetiq/HEAD/modules/manga-fr/icon.png";
    const href = "https://github.com/n1k-zy/-mangadex-synthetiq/blob/main/TOMES.md#"+id;
    const item = {id,title:title+" · Fiche VF",image,href};
    const genres = [...codes].map(k=>labels[k]);
    const volumes = Array.from({length:parseInt(count,10)},(_,i)=>i+1);
    const description = "Repères d’édition française • Aucun scan dans cette fiche.\n"+
      (aliases ? "Autres noms : "+aliases+"\n" : "")+
      (count.endsWith("+")?"Liste partielle. ":"")+"Tomes référencés : "+volumes.join(", ")+".\nRecherche par tome : "+href;
    return {item,slug,codes,names:[slug,key(aliases),...aliases.split(" ").filter(x=>x==="DBZ"||x==="SNK"||x==="HxH").map(key)],details:{...item,cover:image,genres,description,author:"",status:""}};
  });
  const byID = new Map(series.map(s=>[s.item.id,s]));
  const select = name => name==="editions" ? series : series.filter(s=>s.codes.includes(groups[name]));
  const section = (name,title,entries) => ({id:name,title,items:entries.slice(0,15).map(s=>s.item)});
  const pages = (entries,page) => {
    if(!Number.isInteger(page)||page<1) throw new Error("Page invalide : "+page);
    return {items:entries.slice(24*(page-1),24*page).map(s=>s.item),hasMore:entries.length>24*page};
  };
  const overrides = {
    async discoveryHome(){
      const home = await original.discoveryHome().catch(()=>({sections:[]}));
      const shelves = [section("editions","Œuvres incontournables · Fiches VF",series)];
      for(const [name,code] of Object.entries(groups)){
        shelves.push(section("vf-"+name,labels[code]+" · Fiches VF",select(name)));
      }
      return {sections:[shelves[0],...home.sections,...shelves.slice(1)]};
    },
    async discoveryFeed(name,page=1){
      if(name==="editions")return pages(series,page);
      if(name.startsWith("vf-")&&Object.prototype.hasOwnProperty.call(groups,name.slice(3)))return pages(select(name.slice(3)),page);
      return original.discoveryFeed(name,page);
    },
    async searchResults(query,page=1){
      const q=String(query||"").trim();
      if(q.startsWith("__feed:"))return overrides.discoveryFeed(q.slice(7),page);
      const term=key(q);
      const hits=term?series.filter(s=>s.names.some(n=>n.includes(term))):[];
      if(!hits.length)return original.searchResults(query,page);
      hits.sort((a,b)=>Number(b.names.includes(term))-Number(a.names.includes(term)));
      const refs=pages(hits,page);
      const live=await original.searchResults(query,page).catch(()=>({items:[],hasMore:false}));
      return {items:[...live.items,...refs.items],hasMore:refs.hasMore||live.hasMore};
    },
    async extractDetails(id){return (byID.get(id)||{}).details || original.extractDetails(id);},
    async extractChapters(id){return byID.has(id)?[]:original.extractChapters(id);}
  };
  Object.assign(api,overrides);
  Object.assign(globalThis,overrides);
})();
