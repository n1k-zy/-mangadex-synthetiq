// Lancer : node --test modules/bd-fr/test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const file = new URL("index.js", import.meta.url);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const manga = (n, extra = {}) => ({ id: uuid(n), type: "manga", attributes: {
  title: { "ja-ro": `Titre ${n}` }, altTitles: [], description: {}, contentRating: "safe", status: "ongoing",
  links: { kt: String(n), al: String(n) }, tags: [{ attributes: { name: { en: "Adventure" } } }], ...extra }, relationships: [] });
const release = (m) => ({ id: `c${m.id}`, type: "chapter", attributes: {}, relationships: [m] });
const pepperPage = `<a href="fr_Pepper-and-Carrot_by-David-Revoy_E01.jpg">x</a> 2020-11-04 23:48  234K
<a href="fr_Pepper-and-Carrot_by-David-Revoy_E01P01.jpg">x</a> 2023-10-06 21:24  433K
<a href="fr_Pepper-and-Carrot_by-David-Revoy_E01P02.gif">x</a> 2023-10-06 21:24  1.2M
<a href="fr_Pepper-and-Carrot_by-David-Revoy_E01P03.jpg">x</a> 2020-11-04 23:47  1.2K`;

// 1 : tout va bien ; 2 : sans chapitre 1 ; 3 : couverture AniList seule ; 4 : aucune couverture
const works = [
  manga(1, { altTitles: [{ en: "One" }, { fr: "Un" }], description: { en: "English", fr: "Résumé de **[l'œuvre](https://x.example)**.\n\n---\n\n- [Bande-annonce](https://x.example)" } }),
  manga(2), manga(3, { links: { al: "3" } }), manga(4, { links: null }),
];
function load({ kitsu = 200, anilist = 200, rate = 0, broken = "" } = {}) {
  const calls = [];
  let limited = rate;
  const json = (value, status = 200) => ({ status, ok: status < 400, json: async () => value, text: async () => String(value) });
  const context = vm.createContext({
    setTimeout: (fn) => setImmediate(fn),
    async fetchv2(raw, headers, method, body) {
      calls.push(raw);
      assert.doesNotMatch(headers["User-Agent"], /Mozilla/);
      assert.doesNotMatch(raw, /[[\] ]/, "adresse mal encodée");
      const url = new URL(raw);
      const q = url.searchParams;
      if (broken && raw.includes(broken)) return json({}, 400);
      // Kitsu refuse (406) un en-tête Accept sans son format ni */*.
      if (url.host === "kitsu.app") assert.match(headers.Accept, /vnd\.api\+json/);
      if (url.host === "kitsu.app") return json({ data: q.get("filter[id]").split(",").map((id) => ({ id, attributes: { posterImage: { small: `https://media.kitsu.app/${id}.jpg` } } })) }, kitsu);
      if (url.host === "graphql.anilist.co") return json({ data: { Page: { media: JSON.parse(body).variables.ids.map((id) => ({ id, coverImage: { large: `https://s4.anilist.co/${id}.jpg` } })) } } }, anilist);
      if (url.host === "www.peppercarrot.com") return url.pathname.endsWith("episodes.json")
        ? json([{ name: "ep01_Potion-of-Flight", total_pages: 4, translated_languages: ["en", "fr"] }, { name: "ep02_X", total_pages: 4, translated_languages: ["en"] }])
        : json(pepperPage);
      assert.equal(url.host, "api.mangadex.org");
      if (limited > 0) { limited -= 1; return json({}, 429); }
      if (url.pathname.startsWith("/at-home/server/")) return json({ baseUrl: "https://x.mangadex.network", chapter: { hash: "h", data: ["1.jpg", "2.jpg"] } });
      if (url.pathname === "/chapter") {
        assert.deepEqual(q.getAll("translatedLanguage[]"), ["fr"]);
        assert.deepEqual(q.getAll("contentRating[]"), ["safe"]);
        for (const key of ["includeExternalUrl", "includeUnavailable", "includeEmptyPages"]) assert.equal(q.get(key), "0", key);
        if (q.has("manga")) return json({ total: q.get("manga") === uuid(2) ? 0 : 1 });
        return json({ data: works.concat(works[0]).map(release), total: 500 });
      }
      if (url.pathname === "/manga") return json({ data: works, total: 4 });
      if (url.pathname.endsWith("/feed")) return json({ total: 5, data: [
        { id: "ext", attributes: { chapter: "1", pages: 0, externalUrl: "https://editeur.example" }, relationships: [] },
        { id: "a", attributes: { volume: "1", chapter: "1", title: "Début", pages: 9 }, relationships: [{ type: "scanlation_group", attributes: { name: "Équipe" } }] },
        { id: "double", attributes: { volume: "1", chapter: "1", title: "Autre", pages: 9 }, relationships: [] },
        { id: "b", attributes: { volume: null, chapter: "2.5", title: null, pages: 9 }, relationships: [] },
        { id: "c", attributes: { volume: null, chapter: null, title: "Bonus", pages: 9 }, relationships: [] },
      ] });
      return json({ data: works.find((m) => url.pathname === `/manga/${m.id}`) }, url.pathname === `/manga/${uuid(1)}` ? 200 : 404);
    },
  });
  if (existsSync(file)) vm.runInContext(readFileSync(file, "utf8"), context);
  const call = async (name, ...args) => {
    assert.equal(typeof context.SynthetiqModule?.[name], "function", `${name} manquant`);
    return JSON.parse(JSON.stringify(await context.SynthetiqModule[name](...args)));
  };
  return { call, calls };
}
const titles = (list) => list.items.map((item) => item.title);

test("une liste ne garde que les titres lisibles depuis le début et avec couverture", async () => {
  const { call } = load();
  for (const query of ["__feed:popular", "__feed:latest", ""]) assert.deepEqual(titles(await call("searchResults", query, 1)), ["Un", "Titre 3"], query);
});
test("chaque titre a une couverture, Kitsu d'abord puis AniList", async () => {
  const { items } = await load().call("searchResults", "__feed:popular", 1);
  assert.deepEqual(items.map((item) => item.image), ["https://media.kitsu.app/1.jpg", "https://s4.anilist.co/3.jpg"]);
});
test("une panne d'une source de couvertures est compensée par l'autre", async () => {
  assert.equal((await load({ kitsu: 500 }).call("searchResults", "__feed:popular", 1)).items[0].image, "https://s4.anilist.co/1.jpg");
  assert.deepEqual(titles(await load({ anilist: 500 }).call("searchResults", "__feed:popular", 1)), ["Un"]);
});
test("une panne des deux sources donne une erreur claire", async () => {
  await assert.rejects(load({ kitsu: 500, anilist: 500 }).call("searchResults", "__feed:popular", 1), /couvertures/i);
});
test("les rayons par origine demandent le chapitre 1", async () => {
  const { call, calls } = load();
  for (const [feed, languages] of [["manga", ["ja"]], ["webtoon", ["ko"]], ["manhua", ["zh", "zh-hk"]]]) {
    calls.length = 0;
    assert.equal((await call("discoveryFeed", feed, 1)).hasMore, true);
    const q = new URL(calls[0]).searchParams;
    assert.deepEqual(q.getAll("originalLanguage[]"), languages);
    assert.deepEqual(q.getAll("chapter[]"), ["1"]);
  }
});
test("un titre déjà vu n'est pas répété à la page suivante", async () => {
  const { call } = load();
  assert.ok((await call("discoveryFeed", "manga", 1)).items.length);
  assert.deepEqual((await call("discoveryFeed", "manga", 2)).items, []);
  assert.ok((await call("discoveryFeed", "manga", 1)).items.length);
});
test("l'accueil a des rayons en français, tous remplis", async () => {
  const { sections } = await load().call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.title), ["Derniers chapitres", "Populaires", "Mangas", "Manhwas et webtoons", "Manhuas", "BD libre"]);
  for (const s of sections) assert.ok(s.items.length && s.items.every((item) => item.id && item.title && item.image), s.title);
});
test("un rayon en panne ne bloque pas l'accueil", async () => {
  const { sections } = await load({ broken: "zh-hk" }).call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.id), ["latest", "popular", "manga", "webtoon", "libre"]);
  await assert.rejects(load({ broken: "api.mangadex.org" }).call("discoveryHome"), /HTTP 400/);
});
test("la recherche trouve Pepper et Carrot, sans le proposer partout", async () => {
  for (const query of ["pepper", "Pepper et Carrot"]) assert.equal((await load().call("searchResults", query, 1)).items[0].id, "peppercarrot");
  assert.ok(!(await load().call("searchResults", "e", 1)).items.some((item) => item.id === "peppercarrot"));
});
test("flux et page invalides sont refusés", async () => {
  await assert.rejects(load().call("searchResults", "__feed:x", 1), /Rayon inconnu/);
  await assert.rejects(load().call("searchResults", "", 0), /Page invalide/);
});
test("les détails sont en français", async () => {
  const d = await load().call("extractDetails", uuid(1));
  assert.deepEqual([d.title, d.description, d.status, d.genres, d.cover], ["Un", "Résumé de l'œuvre.", "En cours", ["Aventure"], "https://media.kitsu.app/1.jpg"]);
});
test("les chapitres illisibles et les doublons sont retirés, l'ordre est gardé", async () => {
  const list = await load().call("extractChapters", uuid(1));
  assert.deepEqual(list.map((c) => [c.id, c.number, c.title]), [
    ["a", 1, "Tome 1 · Chapitre 1 — Début · Équipe : Équipe"], ["b", 2.5, "Chapitre 2.5"], ["c", undefined, "Bonus"]]);
  assert.ok(list.every((c) => c.language === "fr"));
});
test("les pages gardent leur ordre et l'identité honnête", async () => {
  const pages = await load().call("extractImages", uuid(9));
  assert.deepEqual(pages.map((p) => p.url), ["https://x.mangadex.network/data/h/1.jpg", "https://x.mangadex.network/data/h/2.jpg"]);
  assert.match(pages[0].headers["User-Agent"], /^SynthetiqBooks-/);
});
test("Pepper et Carrot : épisodes français, vraies pages, sans page vide", async () => {
  const { call } = load();
  assert.equal((await call("extractDetails", "peppercarrot")).author, "David Revoy");
  const chapters = await call("extractChapters", "peppercarrot");
  assert.deepEqual(chapters.map((c) => [c.title, c.number]), [["Épisode 1", 1]]);
  assert.deepEqual((await call("extractImages", chapters[0].id)).map((p) => p.url.split("_").pop()), ["E01P01.jpg", "E01P02.gif"]);
});
test("une limite de débit passagère est réessayée", async () => {
  assert.equal((await load({ rate: 1 }).call("extractImages", uuid(9))).length, 2);
});
test("un identifiant étranger est refusé", async () => {
  await assert.rejects(load().call("extractDetails", "../autre"), /Identifiant invalide/);
  await assert.rejects(load().call("extractImages", "peppercarrot.../x"), /Identifiant invalide/);
});
