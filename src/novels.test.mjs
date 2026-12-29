// Lancer : node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const novel = (slug, extra = {}) => ({
  slug, title: `Titre ${slug}`, description: "Résumé.", coverImage: `/uploads/covers/${slug}.webp`, author: "Autrice",
  status: "ONGOING", type: "ORIGINAL", lastChapterAt: "2026-12-01T00:00:00.000Z",
  genres: [{ name: "Action", slug: "action" }], _count: { chapters: 3 }, ...extra,
});
const genres = (...slugs) => slugs.map((slug) => ({ name: slug.toUpperCase(), slug }));
const originals = [
  novel("web-un"),
  novel("web-deux", { lastChapterAt: "2026-12-28T00:00:00.000Z", genres: genres("adventure", "aventure", "fantasy") }),
  novel("isekai-un", { genres: genres("isekai", "action") }),
  novel("sans-couverture", { coverImage: null }),
  novel("vide", { _count: { chapters: 0 } }),
  novel("adulte", { genres: genres("action", "adulte") }),
  ...Array.from({ length: 100 }, (_, i) => novel(`web-n${i}`)),
];
const lightNovels = [novel("isekai-classroom", { type: "LIGHT_NOVEL" }), novel("mushoku-tensei", { type: "LIGHT_NOVEL" })];
const chapters = Array.from({ length: 130 }, (_, i) => ({
  chapterNumber: i + 1, slug: `chapter-${i + 1}`, title: i ? `Suite ${i + 1}` : "Chapitre 1 - Début", isPremium: i === 2, freeAt: i === 3 ? "2027-01-01" : null, createdAt: "2026-12-01",
}));

function load(name, { fail = 0 } = {}) {
  const calls = [];
  let failures = fail;
  const context = vm.createContext({
    setTimeout: (fn) => setImmediate(fn),
    async fetchv2(raw) {
      calls.push(raw);
      const url = new URL(raw);
      const q = url.searchParams;
      const json = (value, status = 200) => ({ status, json: async () => value });
      assert.equal(url.host, "novelfrance.fr");
      if (failures > 0) { failures -= 1; return json({}, 503); }
      const skip = Number(q.get("skip"));
      const take = Number(q.get("take"));
      if (url.pathname === "/api/search") {
        const list = q.get("type") === "ORIGINAL" ? originals : lightNovels;
        return json({ novels: list.slice(skip, skip + take), total: list.length, hasMore: skip + take < list.length });
      }
      if (url.pathname.startsWith("/api/novels/")) {
        const found = [...originals, ...lightNovels].find((entry) => entry.slug === url.pathname.split("/").pop());
        return found ? json(found) : json({}, 404);
      }
      if (/^\/api\/chapters\/[\w-]+$/.test(url.pathname)) return json({ chapters: chapters.slice(skip, skip + take), total: chapters.length, hasMore: skip + take < chapters.length });
      return json({
        slug: "chapter-1", isPremium: url.pathname.endsWith("chapter-3"), freeAt: null,
        paragraphs: [{ kind: "text", content: "Le <em>train</em> ralentit &amp; s&#39;arrête." }, { kind: "image", content: "x.png" }, { content: "Fin." }],
      });
    },
  });
  vm.runInContext(readFileSync(new URL(`../modules/${name}/index.js`, import.meta.url), "utf8"), context);
  return { module: context.SynthetiqModule, calls };
}
const ids = (list) => Array.from(list, (entry) => entry.id);

test("les deux modules se partagent les romans sans doublon", async () => {
  const light = ids((await load("light-novel-fr").module.discoveryFeed("popular")).items);
  const web = load("web-novel-fr").module;
  const first = await web.discoveryFeed("popular", 1);
  assert.deepEqual(light.sort(), ["isekai-classroom", "isekai-un"]);
  assert.ok(ids(first.items).includes("web-un"));
  assert.ok(!ids(first.items).includes("isekai-un"));
  assert.equal(first.hasMore, true);
});

test("ni traduction, ni titre adulte, vide ou sans couverture", async () => {
  for (const name of ["light-novel-fr", "web-novel-fr"]) {
    const { module } = load(name);
    for (const word of ["mushoku", "adulte", "vide", "sans-couverture"]) assert.equal((await module.searchResults(word)).items.length, 0, word);
  }
});

test("accueil : rayons classés, couvertures partout, peu de requêtes", async () => {
  const { module, calls } = load("web-novel-fr");
  const { sections } = await module.discoveryHome();
  assert.deepEqual(ids(sections).slice(0, 3), ["popular", "action", "fantasy"]);
  assert.equal(sections.at(-1).title, "Derniers chapitres");
  assert.equal(sections.at(-1).items[0].id, "web-deux");
  for (const section of sections) for (const item of section.items) assert.match(item.image, /^https:\/\/novelfrance\.fr\/uploads\/covers\//);
  assert.ok(calls.length <= 3, `${calls.length} requêtes`);
  await module.discoveryFeed("action", 2);
  await module.searchResults("titre web-un");
  assert.ok(calls.length <= 3, "les rayons et la recherche ne rechargent rien");
});

test("pages sans répétition", async () => {
  const { module } = load("web-novel-fr");
  const all = [];
  for (let page = 1, more = true; more; page += 1) {
    const result = await module.searchResults("__feed:popular", page);
    all.push(...ids(result.items));
    more = result.hasMore;
  }
  assert.equal(all.length, 102);
  assert.equal(new Set(all).size, 102);
});

test("recherche sans accent ni majuscule, sur le titre et l'auteur", async () => {
  const { module } = load("web-novel-fr");
  assert.deepEqual(ids((await module.searchResults("TÎTRE web-deux")).items), ["web-deux"]);
  assert.ok((await module.searchResults("autrice")).items.length > 0);
});

test("fiche en français", async () => {
  const details = await load("web-novel-fr").module.extractDetails("web-deux");
  assert.equal(details.status, "En cours");
  assert.deepEqual([...details.genres], ["Aventure", "Fantastique"]);
  assert.match(details.cover, /web-deux\.webp$/);
});

test("chapitres dans l'ordre, sans les chapitres payants ou réservés", async () => {
  const list = await load("web-novel-fr").module.extractChapters("web-un");
  assert.equal(list.length, 128);
  assert.deepEqual(Array.from(list.slice(0, 3), (c) => [c.id, c.number, c.title]), [
    ["web-un/chapter-1", 1, "Chapitre 1 - Début"], ["web-un/chapter-2", 2, "Chapitre 2 — Suite 2"], ["web-un/chapter-5", 5, "Chapitre 5 — Suite 5"],
  ]);
});

test("texte propre, chapitre payant refusé", async () => {
  const { module } = load("web-novel-fr");
  assert.equal(await module.extractText("web-un/chapter-1"), "Le train ralentit & s'arrête.\n\nFin.");
  await assert.rejects(module.extractText("web-un/chapter-3"), /réservé/);
});

test("nouvel essai après une panne passagère, erreur claire sinon", async () => {
  assert.ok((await load("web-novel-fr", { fail: 1 }).module.discoveryHome()).sections.length);
  const { module } = load("web-novel-fr", { fail: 9 });
  await assert.rejects(module.discoveryHome(), /503/);
  await assert.rejects(module.discoveryFeed("inconnu"), /Rayon inconnu/);
  await assert.rejects(module.discoveryFeed("popular", 0), /Page invalide/);
  await assert.rejects(module.extractDetails("../x"), /Identifiant invalide/);
});

test("une panne n'est pas gardée en mémoire", async () => {
  const { module } = load("web-novel-fr", { fail: 9 });
  await assert.rejects(module.discoveryHome());
  assert.ok((await module.discoveryHome()).sections.length);
});
