// Lancer : node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const manga = (n, extra = {}) => ({ id: uuid(n), type: "manga", attributes: {
  title: { "ko-ro": `Titre ${n}` }, altTitles: [], description: {}, contentRating: "safe", status: "ongoing",
  links: { kt: String(n), al: String(n) }, tags: [{ attributes: { name: { en: "Romance" } } }], ...extra }, relationships: [] });
const release = (m) => ({ id: `c${m.id}`, type: "chapter", attributes: {}, relationships: [m] });

// 1 : titre français ; 2 : anglais, couverture AniList seule ; 3 : aucune couverture ; 5+ : remplissage
const index = [
  manga(1, { altTitles: [{ en: "One" }, { ja: "一" }, { fr: "Un été" }], description: { en: "English", fr: "Résumé de **[l'œuvre](https://x.example)**.\n\n---\n\n- [Bande-annonce](https://x.example)" } }),
  manga(2, { altTitles: [{ ja: "二" }, { en: "Two" }], links: { al: "2" }, tags: [{ attributes: { name: { en: "Action" } } }] }),
  manga(3, { links: null }),
  ...Array.from({ length: 200 }, (_, i) => manga(i + 5)),
];
const unreadable = manga(999); // pas de chapitre 1 lisible : absent de l'index

function load({ kitsu = 200, anilist = 200, rate = 0, broken = "" } = {}) {
  const calls = [];
  let limited = rate;
  const json = (value, status = 200) => ({ status, json: async () => value });
  const context = vm.createContext({
    setTimeout: (fn) => setImmediate(fn),
    async fetchv2(raw, headers, method, body) {
      calls.push(raw);
      assert.doesNotMatch(headers["User-Agent"], /Mozilla/);
      assert.doesNotMatch(raw, /[[\] ]/, "adresse mal encodée");
      const url = new URL(raw);
      const q = url.searchParams;
      if (broken && raw.includes(broken)) return json({}, 400);
      if (url.host === "kitsu.app") {
        assert.match(headers.Accept, /vnd\.api\+json/);
        const wanted = q.get("filter[id]").split(",");
        assert.ok(wanted.length <= 20);
        return json({ data: wanted.map((id) => ({ id, attributes: { posterImage: { small: `https://media.kitsu.app/${id}.jpg` } } })) }, kitsu);
      }
      if (url.host === "graphql.anilist.co") {
        const { ids } = JSON.parse(body).variables;
        assert.ok(ids.length <= 50);
        return json({ data: { Page: { media: ids.map((id) => ({ id, coverImage: { large: `https://s4.anilist.co/${id}.jpg` } })) } } }, anilist);
      }
      assert.equal(url.host, "api.mangadex.org");
      if (limited > 0) { limited -= 1; return json({}, 429); }
      if (url.pathname.startsWith("/at-home/server/")) return json({ baseUrl: "https://x.mangadex.network", chapter: { hash: "h", data: ["1.png"], dataSaver: ["1.jpg", "2.jpg"] } });
      if (url.pathname === "/chapter") {
        assert.deepEqual(q.getAll("translatedLanguage[]"), ["fr"]);
        assert.deepEqual(q.getAll("contentRating[]"), ["safe"]);
        assert.deepEqual(q.getAll("originalLanguage[]"), ["ko"]);
        for (const key of ["includeExternalUrl", "includeUnavailable", "includeEmptyPages"]) assert.equal(q.get(key), "0", key);
        const offset = Number(q.get("offset"));
        const list = q.has("chapter[]") ? index : [unreadable, index[1], index[1], index[0]];
        return json({ data: list.slice(offset, offset + Number(q.get("limit"))).map(release), total: list.length });
      }
      if (url.pathname === "/manga") {
        assert.deepEqual(q.getAll("originalLanguage[]"), ["ko"]);
        const list = [index[1], unreadable, ...index.slice(3, 30)];
        const offset = Number(q.get("offset"));
        return json({ data: list.slice(offset, offset + Number(q.get("limit"))), total: list.length });
      }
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
  vm.runInContext(readFileSync(new URL("index.js", import.meta.url), "utf8"), context);
  const call = async (name, ...args) => JSON.parse(JSON.stringify(await context.SynthetiqModule[name](...args)));
  return { call, calls };
}
const titles = (list) => list.items.map((item) => item.title);

test("titres : français, sinon anglais, sinon latin ; jamais sans couverture ni chapitre 1", async () => {
  const { call } = load();
  assert.deepEqual(titles(await call("discoveryFeed", "latest")), ["Two", "Un été"]);
  assert.equal(titles(await call("discoveryFeed", "popular"))[1], "Titre 5");
  assert.equal(titles(await call("discoveryFeed", "action")).join(), "Two");
});

test("accueil rapide : 7 requêtes MangaDex au plus, rayons tous remplis", async () => {
  const { call, calls } = load();
  const { sections } = await call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.title), ["Derniers chapitres", "Les plus suivis", "Nouveautés", "Romance", "Action"]);
  for (const s of sections) assert.ok(s.items.length && s.items.every((item) => item.id && item.title && item.image), s.title);
  assert.ok(calls.filter((url) => url.includes("api.mangadex.org")).length <= 7);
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

test("un rayon en panne ne bloque pas l'accueil", async () => {
  const { sections } = await load({ broken: "/manga?" }).call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.id), ["latest", "new", "romance", "action"]);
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
  assert.deepEqual([d.title, d.description, d.status, d.genres], ["Un été", "Résumé de l'œuvre.", "En cours", ["Romance"]]);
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
