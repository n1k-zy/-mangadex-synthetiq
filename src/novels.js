// Romans en français publiés par leurs auteurs sur NovelFrance (rayon « Créations originales »).
// Source commune des modules Light Novels FR et Web Novels FR : tools/build.mjs en fait deux fichiers.
// Tout est lu en direct : un nouveau roman ou chapitre apparaît sans mise à jour du module.
(() => {
  "use strict";

  const SHELF = "__SHELF__"; // « light » ou « web »
  const SITE = "https://novelfrance.fr";
  const BATCH = 100;
  const PAGE_SIZE = 24;
  const HOME_SIZE = 15;
  const TTL = 10 * 60 * 1000;
  const SLUG = /^[a-z0-9][a-z0-9-]{0,180}$/i;
  const STATUS = { ONGOING: "En cours", COMPLETED: "Terminé", HIATUS: "En pause", PAUSED: "En pause", DROPPED: "Arrêté", CANCELLED: "Arrêté" };
  // NovelFrance ne distingue pas les light novels dans les créations originales : on se fie au genre.
  const LIGHT_GENRES = ["Isekai", "Vie scolaire", "Shōnen", "Réincarnation"];
  // Dans son rayon « light novel », seuls ceux-ci sont écrits par leurs auteurs ; les autres sont des
  // traductions de romans du commerce.
  const LIGHT_ORIGINALS = new Set([
    "le-diamant-cache-sous-les-cendres", "reborn-by-a-goddess-s-kiss", "isekai-classroom", "l-academie-des-faux-masques",
    "seventeen", "karukera-le-reveil-des-mawons", "catch-the-moonlight", "the-two-souls-of-malik",
    "safia-re-my-adventure-in-a-fantasy-world", "karma-project", "les-secrets-d-une-mysterieuse-aventure",
  ]);
  const ADULT = new Set(["adult", "adulte", "smut", "ecchi", "hentai", "erotique", "rotique", "nsfw"]);
  const GENRES = {
    Action: ["action"], Aventure: ["aventure", "adventure"], Fantastique: ["fantastique", "fantaisie", "fantasy", "high-fantasy", "urban-fantasy", "magie", "magic"],
    "Dark fantasy": ["dark-fantasy"], Romance: ["romance"], Isekai: ["isekai", "portal-fantasy-isekai", "transmigration"],
    Réincarnation: ["reincarnation", "r-incarnation"], "Vie scolaire": ["school-life"], "Shōnen": ["shounen"], Seinen: ["seinen"],
    "Système et jeu": ["syst-me", "system", "litrpg", "gamelit", "game"], Mystère: ["myst-re", "mystre", "mystery", "enqu-te"],
    Horreur: ["horreur", "horror"], Thriller: ["thriller"], Psychologique: ["psychologique", "psychological"], "Science-fiction": ["sci-fi", "mcha", "mecha"],
    "Post-apocalyptique": ["post-apocalyptique"], "Arts martiaux": ["arts-martiaux", "martial-arts", "wuxia", "xianxia", "xuanhuan"],
    Comédie: ["com-die", "comedy"], Drame: ["drama", "trag-die", "tragedy"], Surnaturel: ["surnaturel", "supernatural"], "Tranche de vie": ["slice-of-life"],
  };
  const SHELVES = [
    ["action", "Action et aventure", ["Action", "Aventure"]], ["fantasy", "Fantasy", ["Fantastique", "Dark fantasy"]], ["romance", "Romance", ["Romance"]],
    ["isekai", "Isekai et réincarnation", ["Isekai", "Réincarnation"]], ["systeme", "Système et jeu", ["Système et jeu"]],
    ["mystere", "Mystère et thriller", ["Mystère", "Thriller", "Psychologique"]], ["horreur", "Horreur", ["Horreur"]],
    ["sf", "Science-fiction", ["Science-fiction", "Post-apocalyptique"]], ["martial", "Arts martiaux", ["Arts martiaux"]],
    ["comedie", "Comédie et vie scolaire", ["Comédie", "Vie scolaire", "Tranche de vie"]],
  ];

  let shelf = null;
  let shelfDate = 0;

  const sleep = (ms) => new Promise((resolve) => {
    if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(resolve, ms);
    else resolve();
  });
  const string = (value) => (typeof value === "string" ? value.trim() : "");
  const fold = (value) => string(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const clean = (value) => string(value).replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, decimal, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] || all;
      const code = decimal ? Number(decimal) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }).trim();

  async function api(path) {
    if (typeof globalThis.fetchv2 !== "function") throw new Error("Le pont réseau fetchv2 est indisponible.");
    for (let attempt = 1; ; attempt += 1) {
      const response = await globalThis.fetchv2(`${SITE}/api${path}`, { Accept: "application/json" }, "GET", null, { followRedirects: true });
      const status = Number(response && response.status);
      if (status >= 200 && status < 300) return response.json();
      if (attempt >= 3 || !(status === 429 || status >= 500)) throw new Error(`NovelFrance a répondu HTTP ${status || "inconnu"}.`);
      await sleep(800 * attempt);
    }
  }

  // Les premières pages partent ensemble : l'accueil n'attend qu'un aller-retour.
  async function everything(path, key, guess) {
    const page = (index) => api(`${path}skip=${index * BATCH}&take=${BATCH}`);
    const pages = await Promise.all(Array.from({ length: guess }, (_, index) => page(index)));
    const count = Math.min(Math.ceil(pages[0].total / BATCH), 100);
    if (count > guess) pages.push(...await Promise.all(Array.from({ length: count - guess }, (_, index) => page(guess + index))));
    return pages.flatMap((entry) => entry[key]);
  }

  const slugsOf = (novel) => (novel.genres || []).map((genre) => genre.slug);
  const genresOf = (novel) => {
    const slugs = slugsOf(novel);
    return Object.keys(GENRES).filter((name) => GENRES[name].some((slug) => slugs.includes(slug)));
  };
  const isAdult = (novel) => slugsOf(novel).some((slug) => ADULT.has(slug));
  const coverOf = (novel) => (/^\/uploads\/[\w./-]+$/.test(novel.coverImage) ? SITE + novel.coverImage : "");

  function isLight(novel) {
    if (novel.type === "LIGHT_NOVEL") return LIGHT_ORIGINALS.has(novel.slug);
    return genresOf(novel).some((genre) => LIGHT_GENRES.includes(genre));
  }

  async function download() {
    const lists = await Promise.all([
      everything("/search?q=&type=ORIGINAL&", "novels", 3),
      SHELF === "light" ? everything("/search?q=&type=LIGHT_NOVEL&", "novels", 1) : [],
    ]);
    const novels = lists.flat().filter((novel) => novel._count.chapters > 0 && coverOf(novel) && !isAdult(novel)
      && isLight(novel) === (SHELF === "light"));
    return [...new Map(novels.map((novel) => [novel.slug, {
      item: { id: novel.slug, title: clean(novel.title), href: `${SITE}/novel/${novel.slug}`, image: coverOf(novel), author: clean(novel.author) },
      genres: genresOf(novel),
      date: string(novel.lastChapterAt),
      views: Number(novel.views) || 0,
      words: fold(`${novel.title} ${novel.author}`),
    }])).values()];
  }

  function library() {
    if (!shelf || Date.now() - shelfDate > TTL) {
      const request = download();
      shelf = request;
      shelfDate = Date.now();
      request.catch(() => { if (shelf === request) shelf = null; });
    }
    return shelf;
  }

  function sorted(novels, name) {
    if (name === "latest") return [...novels].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const popular = [...novels].sort((a, b) => b.views - a.views);
    if (name === "popular") return popular;
    const [, , genres] = SHELVES.find(([id]) => id === name) || [];
    if (!genres) throw new Error(`Rayon inconnu : ${name}`);
    return popular.filter((novel) => novel.genres.some((genre) => genres.includes(genre)));
  }

  function cut(novels, page) {
    if (!Number.isInteger(page) || page < 1) throw new Error(`Page invalide : ${page}`);
    return { items: novels.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((novel) => novel.item), hasMore: page * PAGE_SIZE < novels.length };
  }

  const discoveryFeed = async (name, page = 1) => cut(sorted(await library(), name), page);

  async function searchResults(query, page = 1) {
    const value = string(query);
    if (value.startsWith("__feed:")) return discoveryFeed(value.slice(7), page);
    const words = fold(value).split(/\s+/);
    return cut(sorted(await library(), "popular").filter((novel) => words.every((word) => novel.words.includes(word))), page);
  }

  async function discoveryHome() {
    const novels = await library();
    const sections = [["popular", "Les plus lus"], ...SHELVES, ["latest", "Derniers chapitres"]]
      .map(([id, title]) => ({ id, title, items: sorted(novels, id).slice(0, HOME_SIZE).map((novel) => novel.item) }));
    return { sections: sections.filter((section) => section.items.length) };
  }

  function check(slug) {
    if (!SLUG.test(slug)) throw new Error(`Identifiant invalide : ${slug}`);
    return slug;
  }

  async function extractDetails(id) {
    const novel = await api(`/novels/${check(id)}`);
    return {
      id: novel.slug, title: clean(novel.title), href: `${SITE}/novel/${novel.slug}`, image: coverOf(novel), cover: coverOf(novel),
      description: clean(novel.description), author: clean(novel.author), status: STATUS[novel.status] || "", genres: genresOf(novel),
    };
  }

  const isFree = (chapter) => chapter.isPremium === false && !chapter.freeAt;

  async function extractChapters(id) {
    const chapters = (await everything(`/chapters/${check(id)}?order=asc&`, "chapters", 1)).filter(isFree).map((chapter) => {
      const number = Number(chapter.chapterNumber);
      const title = clean(chapter.title);
      return {
        id: `${id}/${chapter.slug}`, href: `${SITE}/novel/${id}/${chapter.slug}`, number, releaseDate: chapter.createdAt, language: "fr",
        title: /^(chap|prologue|[ée]pilogue|interlude)/i.test(title) ? title : `Chapitre ${number}${title ? ` — ${title}` : ""}`,
      };
    });
    if (!chapters.length) throw new Error("Ce roman n'a pas encore de chapitre gratuit.");
    return chapters;
  }

  async function extractText(id) {
    const [slug, chapterSlug, ...rest] = String(id).split("/");
    if (rest.length) throw new Error(`Identifiant invalide : ${id}`);
    const chapter = await api(`/chapters/${check(slug)}/${check(chapterSlug)}`);
    if (!isFree(chapter)) throw new Error("Ce chapitre est réservé aux abonnés de NovelFrance.");
    const content = (chapter.paragraphs || []).filter(({ kind }) => !kind || kind === "text").map((paragraph) => clean(paragraph.content)).filter(Boolean).join("\n\n");
    if (!content) throw new Error("Ce chapitre n'a pas de texte.");
    return content;
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractText, discoveryHome, discoveryFeed };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers);
})();
