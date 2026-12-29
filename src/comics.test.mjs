// Lancer : node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const BEASTARS = "f5e3baad-3cd4-427c-a2ec-ad7d776b370d";
const manga = (n, extra = {}) => ({ id: uuid(n), type: "manga", attributes: {
  title: { "ko-ro": `Titre ${n}` }, altTitles: [], description: {}, contentRating: "safe", status: "ongoing",
  publicationDemographic: n % 2 ? "shounen" : null, links: { kt: String(n), al: String(n) }, tags: [{ attributes: { name: { en: "Romance" } } }], ...extra }, relationships: [] });
const feedOf = (numbers) => numbers.map((chapter) => ({ id: chapter, attributes: { chapter, pages: 9 }, relationships: [] }));
const release = (m) => ({ id: `c${m.id}`, type: "chapter", attributes: {}, relationships: [m] });

// 1 : titre français ; 2 : anglais, couverture AniList seule ; 3 : aucune couverture ; 5+ : remplissage
const index = [
  manga(1, { altTitles: [{ en: "One" }, { ja: "一" }, { fr: "Un été" }], description: { en: "English", fr: "Résumé de **[l'œuvre](https://x.example)**.\n\n---\n\n- [Bande-annonce](https://x.example)" } }),
  manga(2, { altTitles: [{ ja: "二" }, { en: "Two" }], links: { al: "2" }, status: "completed", lastChapter: "2", tags: [{ attributes: { name: { en: "Action" } } }] }),
  manga(3, { links: null }),
  manga(5, { status: "completed", lastChapter: "50" }), // terminé, mais il manque presque tout en français
  ...Array.from({ length: 199 }, (_, i) => manga(i + 6)),
];
// Une histoire courte n'a pas de numéro de chapitre ; un bonus sans numéro ne suffit pas à lister une série.
const oneshot = { ...release(manga(600, { tags: [{ attributes: { name: { en: "Oneshot" } } }] })), attributes: { chapter: null } };
const bonus = { ...release(manga(601)), attributes: { chapter: null } };
const unreadable = manga(999); // pas de chapitre 1 lisible : absent de l'index

function load({ name = "webtoon-fr", origin = "ko", catalogue = null, kitsu = 200, anilist = 200, rate = 0, broken = "", silent = "", offline = 0, extras = false, dropped = "", parts = [], ranking = 200 } = {}) {
  const calls = [];
  let limited = rate;
  let cut = offline;
  const json = (value, status = 200) => ({ status, json: async () => value });
  const context = vm.createContext({
    setTimeout: (fn) => setImmediate(fn),
    async fetchv2(raw, headers, method, body, options) {
      calls.push(raw);
      // Sans ces deux indications, l'app jette les grosses réponses.
      assert.ok(options.maxBytesHint >= 4 * 1024 * 1024);
      assert.equal(options.responseClass, "json");
      if (dropped && raw.includes(dropped)) return { status: 200, bodyDropped: true, json: async () => { throw new Error("vide"); } };
      assert.doesNotMatch(headers["User-Agent"], /Mozilla/);
      assert.doesNotMatch(raw, /[[\] ]/, "adresse mal encodée");
      const url = new URL(raw);
      const q = url.searchParams;
      if (broken && raw.includes(broken)) return json({}, 400);
      if (silent && raw.includes(silent)) return new Promise(() => {});
      if (cut > 0 && url.host === "api.mangadex.org") { cut -= 1; throw new Error("connexion perdue"); }
      if (url.host === "raw.githubusercontent.com") {
        const [, part] = url.pathname.match(new RegExp(`^/n1k-zy/-mangadex-synthetiq/HEAD/catalogue/${name}(?:-(\\d+))?\\.json$`));
        if (part) return parts[part - 2] ? json({ titles: parts[part - 2] }) : json({}, 404);
        return catalogue ? json({ titles: catalogue, parts: parts.length + 1 }) : json({}, 404);
      }
      if (url.host === "kitsu.app") {
        assert.match(headers.Accept, /vnd\.api\+json/);
        const wanted = q.get("filter[id]").split(",");
        assert.ok(wanted.length <= 20);
        return json({ data: wanted.map((id) => ({ id, attributes: { posterImage: { small: `https://media.kitsu.app/${id}.jpg` } } })) }, kitsu);
      }
      if (url.host === "graphql.anilist.co") {
        const { ids } = JSON.parse(body).variables;
        assert.ok(ids.length <= 50);
        // Titre 50 est le plus connu hors de MangaDex ; Un été a été adapté en anime.
        if (body.includes("popularity")) {
          return json({ data: { Page: { media: ids.map((id) => ({
            id, popularity: { 50: 90000, 1: 80000 }[id] || 0,
            relations: { edges: id === 1 ? [{ relationType: "ADAPTATION", node: { type: "ANIME" } }] : [{ relationType: "SIDE_STORY", node: { type: "MANGA" } }] },
          })) } } }, ranking);
        }
        return json({ data: { Page: { media: ids.map((id) => ({ id, coverImage: { large: `https://s4.anilist.co/${id}.jpg` } })) } } }, anilist);
      }
      assert.equal(url.host, "api.mangadex.org");
      if (limited > 0) { limited -= 1; return json({}, 429); }
      if (url.pathname.startsWith("/at-home/server/")) assert.equal(q.get("forcePort443"), "true");
      if (url.pathname.startsWith("/at-home/server/")) return json({ baseUrl: "https://x.mangadex.network", chapter: { hash: "h", data: ["1.png"], dataSaver: ["1.jpg", "2.jpg"] } });
      if (url.pathname === "/chapter") {
        assert.deepEqual(q.getAll("translatedLanguage[]"), ["fr"]);
        assert.deepEqual(q.getAll("contentRating[]"), ["safe"]);
        assert.deepEqual(q.getAll("originalLanguage[]"), [origin]);
        for (const key of ["includeExternalUrl", "includeUnavailable", "includeEmptyPages"]) assert.equal(q.get(key), "0", key);
        const offset = Number(q.get("offset"));
        const list = q.has("chapter[]") ? index : [unreadable, index[1], index[1], index[0]];
        const chapters = list.map(release).concat(q.getAll("chapter[]").includes("none") && extras ? [oneshot, bonus] : []);
        return json({ data: chapters.slice(offset, offset + Number(q.get("limit"))), total: chapters.length });
      }
      if (url.pathname === "/statistics/manga") {
        const wanted = q.getAll("manga[]");
        assert.ok(wanted.length <= 100);
        // Two est le plus connu, puis Un été ; les autres sont d'autant moins suivis que leur numéro est petit.
        const follows = (id) => ({ [uuid(2)]: 9000, [uuid(1)]: 8000 })[id] ?? Number(id.slice(-12));
        return json({ statistics: Object.fromEntries(wanted.map((id) => [id, { follows: follows(id) }])) });
      }
      if (url.pathname === "/manga") {
        assert.equal(origin, "ja");
        // Liste complète des mangas ayant du français : 800 a six chapitres (20 à 25), 801 un seul, 1 est déjà connu.
        if (q.has("availableTranslatedLanguage[]")) {
          assert.deepEqual([q.getAll("availableTranslatedLanguage[]"), q.getAll("contentRating[]"), q.getAll("originalLanguage[]")], [["fr"], ["safe"], ["ja"]]);
          return json({ total: 3, data: [index[0], manga(800), manga(801)].slice(Number(q.get("offset"))) });
        }
        assert.deepEqual(q.getAll("contentRating[]"), ["safe", "suggestive"]);
        return json({ data: q.getAll("ids[]").map((id) => ({ ...manga(700), id })) });
      }
      if (url.pathname.endsWith("/feed")) assert.deepEqual(q.getAll("contentRating[]"), url.pathname.includes(BEASTARS) ? ["safe", "suggestive"] : ["safe"]);
      if ([BEASTARS, uuid(9)].some((id) => url.pathname === `/manga/${id}`)) return json({ data: { ...manga(9, { contentRating: "suggestive" }), id: url.pathname.slice(7) } });
      // Titre 6 : en cours, avec des trous entre les chapitres 1 et 10.
      if (url.pathname === `/manga/${uuid(6)}/feed`) return json({ total: 2, data: feedOf(["1", "10"]) });
      if (url.pathname === `/manga/${uuid(800)}/feed`) return json({ total: 6, data: feedOf(["20", "21", "22", "23", "24", "25"]) });
      if (url.pathname === `/manga/${uuid(801)}/feed`) return json({ total: 1, data: feedOf(["30"]) });
      if (url.pathname === `/manga/${uuid(5)}`) return json({ data: index[3] });
      if (url.pathname.endsWith("/feed")) return json({ total: 5, data: [
        { id: "ext", attributes: { chapter: "1", pages: 0, externalUrl: "https://editeur.example" }, relationships: [] },
        { id: "a", attributes: { volume: "1", chapter: "1", title: "Début", pages: 9 }, relationships: [{ type: "scanlation_group", attributes: { name: "Équipe" } }] },
        { id: "double", attributes: { volume: "1", chapter: "1", title: "Autre", pages: 9 }, relationships: [] },
        { id: "b", attributes: { volume: null, chapter: "2.5", title: null, pages: 9 }, relationships: [] },
        { id: "c", attributes: { volume: null, chapter: null, title: "Bonus", pages: 9 }, relationships: [] },
      ] });
      return json({ data: index[0] }, url.pathname === `/manga/${uuid(1)}` ? 200 : 404);
    },
  });
  vm.runInContext(readFileSync(new URL(`../modules/${name}/index.js`, import.meta.url), "utf8"), context);
  const call = async (name, ...args) => JSON.parse(JSON.stringify(await context.SynthetiqModule[name](...args)));
  return { call, calls };
}
const titles = (list) => list.items.map((item) => item.title);

test("titres : français, sinon anglais, sinon latin ; jamais sans couverture ni chapitre 1", async () => {
  const { call } = load();
  assert.deepEqual(titles(await call("discoveryFeed", "latest")), ["Two", "Un été"]);
  assert.equal(titles(await call("discoveryFeed", "action")).join(), "Two");
});

test("accueil rapide : 9 requêtes MangaDex au plus, rayons tous remplis", async () => {
  const { call, calls } = load();
  const { sections } = await call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.title), ["Les plus connus", "Romance", "Action", "Derniers chapitres", "Nouveautés"]);
  for (const s of sections) assert.ok(s.items.length && s.items.every((item) => item.id && item.title && item.image), s.title);
  assert.ok(calls.filter((url) => url.includes("api.mangadex.org")).length <= 9);
  const before = calls.length;
  await call("discoveryFeed", "romance", 1);
  await call("searchResults", "été", 1);
  assert.ok(!calls.slice(before).some((url) => url.includes("api.mangadex.org")), "rayons et recherche déjà en mémoire");
});

test("une couverture déjà trouvée n'est pas redemandée", async () => {
  const { call, calls } = load();
  await call("discoveryFeed", "romance", 1);
  const before = calls.length;
  await call("discoveryFeed", "romance", 1);
  assert.equal(calls.length, before);
});

test("du plus connu au moins connu, dans la liste complète, les genres et la recherche", async () => {
  const { call } = load();
  for (const [feed, first] of [["popular", ["Two", "Un été", "Titre 204", "Titre 203"]], ["romance", ["Un été", "Titre 204", "Titre 203"]]]) {
    assert.deepEqual(titles(await call("discoveryFeed", feed)).slice(0, first.length), first, feed);
  }
  assert.deepEqual(titles(await call("searchResults", "titre 20")).slice(0, 2), ["Titre 204", "Titre 203"]);
  assert.equal(titles(await call("discoveryFeed", "new"))[0], "Un été");
  let count = 0;
  for (let page = 1, more = true; more; page += 1) {
    const result = await call("discoveryFeed", "popular", page);
    count += result.items.length;
    more = result.hasMore;
  }
  assert.equal(count, 202, "aucun webtoon ne manque dans la liste complète");
});

test("un rayon ou un classement en panne ne bloque pas l'accueil", async () => {
  const { sections } = await load({ broken: "/statistics/" }).call("discoveryHome");
  assert.ok(sections[0].items.length);
  const { sections: withoutLatest } = await load({ broken: "limit=60" }).call("discoveryHome");
  assert.deepEqual(withoutLatest.map((s) => s.id), ["popular", "romance", "action", "new"]);
  await assert.rejects(load({ broken: "api.mangadex.org" }).call("discoveryHome"), /HTTP 400/);
});

test("une panne d'une source de couvertures est compensée par l'autre", async () => {
  assert.equal((await load({ kitsu: 500 }).call("searchResults", "un ete", 1)).items[0].image, "https://s4.anilist.co/1.jpg");
  assert.equal((await load({ anilist: 500 }).call("searchResults", "un ete", 1)).items[0].image, "https://media.kitsu.app/1.jpg");
  await assert.rejects(load({ kitsu: 500, anilist: 500 }).call("searchResults", "un ete", 1), /couvertures/i);
});

test("la recherche accepte tous les titres connus, sans accent", async () => {
  const { call } = load();
  for (const query of ["UN ÉTÉ", "one", "一", "titre 1"]) assert.ok(titles(await call("searchResults", query, 1)).includes("Un été"), query);
  assert.deepEqual((await call("searchResults", "introuvable", 1)).items, []);
});

test("pages sans répétition jusqu'à la fin", async () => {
  const { call } = load();
  const all = [];
  for (let page = 1, more = true; more; page += 1) {
    const result = await call("searchResults", "__feed:romance", page);
    all.push(...result.items.map((item) => item.id));
    more = result.hasMore;
  }
  assert.equal(all.length, 201);
  assert.equal(new Set(all).size, 201);
});

test("flux, page et identifiant invalides sont refusés", async () => {
  await assert.rejects(load().call("searchResults", "__feed:x", 1), /Rayon inconnu/);
  await assert.rejects(load().call("searchResults", "", 0), /Page invalide/);
  await assert.rejects(load().call("extractDetails", "../autre"), /Identifiant invalide/);
});

test("fiche en français", async () => {
  const d = await load().call("extractDetails", uuid(1));
  assert.deepEqual([d.title, d.description, d.status, d.genres], ["Un été", "Résumé de l'œuvre.", "En cours", ["Shōnen", "Romance"]]);
  assert.match(d.cover, /^https:/);
});

test("les chapitres illisibles et les doublons sont retirés, l'ordre est gardé", async () => {
  const list = await load().call("extractChapters", uuid(1));
  assert.deepEqual(list.map((c) => [c.id, c.number, c.title]), [
    ["a", 1, "Tome 1 · Chapitre 1 — Début · Équipe : Équipe"], ["b", 2.5, "Chapitre 2.5"], ["c", undefined, "Bonus"]]);
});

test("pages allégées, dans l'ordre, avec l'identité honnête", async () => {
  const pages = await load({ rate: 1 }).call("extractImages", uuid(9));
  assert.deepEqual(pages.map((p) => p.url), ["https://x.mangadex.network/data-saver/h/1.jpg", "https://x.mangadex.network/data-saver/h/2.jpg"]);
  assert.match(pages[0].headers["User-Agent"], /^SynthetiqBooks-/);
});

const catalogue = [
  { id: uuid(2), title: "Two", names: "two", genres: ["Action"], rank: 1, cover: "https://media.kitsu.app/2.jpg" },
  { id: uuid(1), title: "Un été", names: "un ete one", genres: ["Romance"], rank: 0, cover: "https://media.kitsu.app/1.jpg" },
];

test("avec le catalogue préparé, l'accueil tient en deux requêtes", async () => {
  const { call, calls } = load({ catalogue });
  const { sections } = await call("discoveryHome");
  assert.deepEqual(sections.map((s) => [s.id, s.items[0].title]), [["popular", "Two"], ["romance", "Un été"], ["action", "Two"], ["latest", "Two"], ["new", "Un été"]]);
  assert.equal(calls.length, 2);
  assert.deepEqual(titles(await call("searchResults", "Été", 1)), ["Un été"]);
  assert.equal(calls.length, 2);
});

test("Manga FR ne demande que des mangas japonais", async () => {
  const { call } = load({ name: "manga-fr", origin: "ja" });
  assert.deepEqual(titles(await call("discoveryFeed", "popular")).slice(0, 2), ["Two", "Un été"]);
  const { sections } = await call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.title), ["Les plus connus", "Shōnen", "Romance", "Action et aventure", "Derniers chapitres", "Nouveautés"]);
  assert.equal(sections[1].items[0].title, "Un été");
});

test("le catalogue produit est complet et relisible par le module", async () => {
  const built = await load().call("buildCatalogue");
  assert.equal(built.length, 202);
  assert.deepEqual(Object.keys(built[0]).sort(), ["cover", "genres", "id", "names", "rank", "title"]);
  const { call } = load({ catalogue: built });
  assert.deepEqual(titles(await call("discoveryFeed", "popular")).slice(0, 3), ["Titre 50", "Un été", "Two"]);
});

test("Manga FR ouvre sur les titres vus en anime, du plus connu au moins connu", async () => {
  const built = await load({ name: "manga-fr", origin: "ja" }).call("buildCatalogue");
  const { call } = load({ name: "manga-fr", origin: "ja", catalogue: built });
  const { sections } = await call("discoveryHome");
  assert.deepEqual(sections.slice(0, 3).map((s) => [s.title, s.items[0].title]), [["Vus en anime", "Un été"], ["Séries complètes", "Two"], ["Les plus connus", "Titre 50"]]);
  assert.deepEqual(titles(await call("discoveryFeed", "anime")), ["Un été"]);
  assert.deepEqual(titles(await call("discoveryFeed", "complets")), ["Two"]);
});

test("sans classement AniList, le catalogue en place n'est pas remplacé", async () => {
  await assert.rejects(load({ ranking: 500 }).call("buildCatalogue"), /HTTP 500/);
});

test("une connexion coupée un instant est réessayée", async () => {
  assert.equal((await load({ offline: 2 }).call("extractImages", uuid(9))).length, 2);
});

test("un MangaDex muet ne bloque pas l'accueil préparé", async () => {
  const { sections } = await load({ catalogue, silent: "api.mangadex.org" }).call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.id), ["popular", "romance", "action", "new"]);
});

test("la fiche réutilise la couverture du catalogue", async () => {
  const { call, calls } = load({ catalogue });
  await call("discoveryHome");
  const before = calls.length;
  assert.equal((await call("extractDetails", uuid(1))).cover, "https://media.kitsu.app/1.jpg");
  assert.equal(calls.length, before + 1);
});

test("les histoires courtes sont listées, pas les séries réduites à un bonus", async () => {
  const { call } = load({ name: "manga-fr", origin: "ja", extras: true });
  assert.deepEqual(titles(await call("discoveryFeed", "courtes")), ["Titre 600"]);
  assert.deepEqual(titles(await call("searchResults", "titre 601")), []);
});

test("un catalogue en plusieurs fichiers est réuni dans l'ordre, même s'il en manque un", async () => {
  const extra = (n) => ({ ...catalogue[0], id: uuid(n), title: `Suite ${n}`, rank: n });
  const { call } = load({ catalogue, parts: [[extra(50)], null, [extra(51)]] });
  assert.deepEqual(titles(await call("discoveryFeed", "popular")), ["Two", "Un été", "Suite 50", "Suite 51"]);
});

test("une réponse jetée par l'app est signalée clairement", async () => {
  await assert.rejects(load({ dropped: "http" }).call("discoveryFeed", "popular"), /trop volumineuse/);
});

test("les grands titres choisis à la main sont ajoutés et lisibles, les autres titres non classés tout public restent refusés", async () => {
  const { call } = load({ name: "manga-fr", origin: "ja" });
  assert.equal((await call("searchResults", "titre 700")).items.length, 24);
  assert.equal((await call("searchResults", "titre 700", 2)).items.length, 2);
  assert.equal((await call("extractDetails", BEASTARS)).id, BEASTARS);
  assert.ok((await call("extractChapters", BEASTARS)).length);
  await assert.rejects(call("extractDetails", uuid(9)), /tout public/);
});

test("les mangas auxquels il manque des chapitres français sont marqués « Incomplet », avec le compte sur la fiche", async () => {
  const built = await load({ name: "manga-fr", origin: "ja" }).call("buildCatalogue");
  const { call } = load({ name: "manga-fr", origin: "ja", catalogue: built });
  const all = [];
  for (let page = 1, more = true; more; page += 1) {
    const result = await call("discoveryFeed", "popular", page);
    all.push(...titles(result));
    more = result.hasMore;
  }
  assert.deepEqual(all.filter((title) => title.startsWith("Incomplet")).sort(), ["Incomplet · Titre 5", "Incomplet · Titre 6", "Incomplet · Titre 800"]);
  assert.equal(all.filter((title) => title === "Un été").length, 1);
  assert.match(built.find(({ id }) => id === uuid(800)).partial, /^6 chapitres lisibles sur 25, à partir du chapitre 20$/);
  const details = await call("extractDetails", uuid(5));
  assert.equal(details.title, "Incomplet · Titre 5");
  assert.match(details.description, /^Incomplet en français : 2 chapitres lisibles sur 50\./);
});
