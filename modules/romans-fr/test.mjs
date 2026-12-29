// Lancer : node --test modules/romans-fr/test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const file = new URL("index.js", import.meta.url);
const entry = (id, title, author, icon = "LIVRE") => `<entry> <id>https://www.gutenberg.org/ebooks/${id}.opds</id> <title>${title}</title> <content type="text">${author}</content> <link type="image/png" rel="http://opds-spec.org/image/thumbnail" href="data:image/png;base64,${icon}"/> </entry>`;
const list = `<feed> <link rel="next" title="Next Page" href="/x&amp;start_index=26"/> ${entry(4791, "Voyage au Centre de la Terre (French)", "Jules Verne")} ${entry(5, "L&#39;île &amp; la mer (French)", "A")} ${entry(6, "Lecture audio (French)", "B", "SON")} ${entry(4791, "Voyage au Centre de la Terre (French)", "Jules Verne")} </feed>`;
const empty = `<feed> <entry> <id>https://www.gutenberg.org/ebooks.opds/</id> <title>No records found.</title> </entry> </feed>`;
const book = (subject, language = "fr") => `<feed> <author> <name>Project Gutenberg</name> </author> <entry> <title>Voyage au Centre de la Terre</title> <content type="xhtml"> <p>Published: Dec 1, 2003</p> </content> <author> <name>Verne, Jules</name> </author> <category scheme="http://purl.org/dc/terms/LCSH" term="${subject}"/> <category scheme="http://purl.org/dc/terms/DCMIType" term="Text"/> <dcterms:language>${language}</dcterms:language> <link type="application/epub+zip" rel="http://opds-spec.org/acquisition" length="270811" href="https://www.gutenberg.org/ebooks/4791.epub.noimages"/> </entry> <entry> <link type="application/epub+zip" rel="http://opds-spec.org/acquisition" length="260291" href="https://www.gutenberg.org/ebooks/4791.epub3.images"/> </entry> </feed>`;

function load() {
  const calls = [];
  const context = vm.createContext({
    setTimeout: (fn) => setImmediate(fn),
    async fetchv2(raw) {
      calls.push(raw);
      assert.ok(raw.startsWith("https://www.gutenberg.org/ebooks/"));
      assert.doesNotMatch(raw, /[ '!"<>]/, "adresse mal encodée");
      const body = raw.includes("zzzz") ? empty : raw.includes("search.opds") ? list
        : raw.endsWith("/4791.opds") ? book("Science fiction") : raw.endsWith("/7.opds") ? book("Erotic fiction") : raw.endsWith("/8.opds") ? book("Fiction", "en") : null;
      // Le vrai flux met les attributs sur plusieurs lignes.
      return { status: body ? 200 : 404, ok: Boolean(body), text: async () => (body ?? "").replace(/ (rel|href|term|length)=/g, "\n    $1=") };
    },
  });
  if (existsSync(file)) vm.runInContext(readFileSync(file, "utf8"), context);
  return { calls, call: async (name, ...args) => {
    assert.equal(typeof context.SynthetiqModule?.[name], "function", `${name} manquant`);
    return JSON.parse(JSON.stringify(await context.SynthetiqModule[name](...args)));
  } };
}

test("la liste a titres propres et couvertures, sans audio ni doublon", async () => {
  const result = await load().call("searchResults", "__feed:popular", 1);
  assert.equal(result.hasMore, true);
  assert.deepEqual(result.items.map((i) => [i.id, i.title, i.author, i.image]), [
    ["4791", "Voyage au Centre de la Terre", "Jules Verne", "https://www.gutenberg.org/cache/epub/4791/pg4791.cover.medium.jpg"],
    ["5", "L'île & la mer", "A", "https://www.gutenberg.org/cache/epub/5/pg5.cover.medium.jpg"]]);
});
test("la recherche reste en français, sans érotique, et suit les pages", async () => {
  const { call, calls } = load();
  await call("searchResults", "l'île !", 2);
  const q = new URL(calls[0]).searchParams;
  assert.equal(q.get("query"), "l.fr !s.erotic l île");
  assert.equal(q.get("start_index"), "26");
});
test("une recherche sans résultat est vide", async () => {
  assert.deepEqual(await load().call("searchResults", "zzzz", 1), { items: [], hasMore: false });
});
test("l'accueil a des rayons en français remplis", async () => {
  const { sections } = await load().call("discoveryHome");
  assert.deepEqual(sections.map((s) => s.title), ["Romans populaires", "Aventure", "Policier", "Nouveautés"]);
  assert.ok(sections.every((s) => s.items.length));
});
test("les détails sont en français", async () => {
  const d = await load().call("extractDetails", "4791");
  assert.deepEqual([d.title, d.author, d.genres, d.status], ["Voyage au Centre de la Terre", "Jules Verne", ["Science-fiction"], "Terminé"]);
  assert.match(d.description, /domaine public/);
});
test("le livre EPUB est fourni, version illustrée d'abord", async () => {
  assert.deepEqual(await load().call("extractResources", "4791"), [
    { format: "epub", url: "https://www.gutenberg.org/cache/epub/4791/pg4791-images-3.epub", fileName: "pg4791-images-3.epub", size: 260291 },
    { format: "epub", url: "https://www.gutenberg.org/cache/epub/4791/pg4791.epub", fileName: "pg4791.epub", size: 270811 }]);
});
test("livre érotique, non français, inconnu ou identifiant invalide : refusé", async () => {
  await assert.rejects(load().call("extractDetails", "7"), /adulte/);
  await assert.rejects(load().call("extractResources", "8"), /français/);
  await assert.rejects(load().call("extractDetails", "9"), /404/);
  await assert.rejects(load().call("extractDetails", "../x"), /Identifiant invalide/);
});
test("rayon et page invalides sont refusés", async () => {
  await assert.rejects(load().call("searchResults", "__feed:x", 1), /Rayon inconnu/);
  await assert.rejects(load().call("searchResults", "", 0), /Page invalide/);
});
