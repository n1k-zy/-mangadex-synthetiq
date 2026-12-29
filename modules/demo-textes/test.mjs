// Lancer : node --test modules/demo-textes/test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const expected = JSON.parse(read("fixtures/expected.json"));
const context = vm.createContext({
  fetchv2() { throw new Error("la démo ne doit faire aucune requête"); },
});
if (existsSync(new URL("index.js", import.meta.url))) vm.runInContext(read("index.js"), context);
const call = async (name, ...args) => {
  const handler = context.SynthetiqModule?.[name];
  assert.equal(typeof handler, "function", `${name} manquant`);
  return JSON.parse(JSON.stringify(await handler(...args)));
};
const ids = async (query) => (await call("searchResults", query, 1)).items.map((item) => item.id);

test("la recherche vide est paginée dans l'ordre du catalogue", async () => {
  assert.deepEqual(await call("searchResults", "", 1), expected.page1);
  assert.deepEqual(await call("searchResults", "", 2), expected.page2);
});
test("une page au-delà de la fin est vide", async () => {
  assert.deepEqual(await call("searchResults", "", 3), { items: [], hasMore: false });
});
test("la recherche ignore accents et majuscules", async () => {
  assert.deepEqual(await ids("ETOILES"), ["boulangerie-des-etoiles"]);
});
test("une recherche sans résultat est vide", async () => {
  assert.deepEqual(await ids("introuvable"), []);
});
test("les flux popular et latest renvoient le catalogue", async () => {
  for (const feed of ["__feed:popular", "__feed:latest"]) assert.deepEqual(await call("searchResults", feed, 1), expected.page1);
});
test("un flux inconnu est refusé", async () => {
  await assert.rejects(call("searchResults", "__feed:autre", 1), /Flux non pris en charge/);
});
test("un numéro de page invalide est refusé", async () => {
  for (const page of [0, -1, 1.5, "x"]) await assert.rejects(call("searchResults", "", page), /Page invalide/);
});
test("les détails gardent l'identité et déclarent l'édition par défaut", async () => {
  const details = await call("extractDetails", "phare-de-sel");
  const { id, title, href } = details;
  assert.deepEqual({ id, title, href }, expected.page1.items[0]);
  assert.ok(details.availableEditions.some((edition) => edition.editionID === details.defaultEditionID));
});
test("une œuvre s'ouvre aussi par son href", async () => {
  assert.equal((await call("extractDetails", expected.page2.items[0].href)).id, "douze-minutes-de-pluie");
});
test("une œuvre inconnue est refusée", async () => {
  await assert.rejects(call("extractDetails", "inconnue"), /Œuvre introuvable/);
  await assert.rejects(call("extractChapters", "inconnue"), /Œuvre introuvable/);
});
test("les chapitres sont ordonnés", async () => {
  assert.deepEqual(await call("extractChapters", "phare-de-sel"), expected.chapters);
});
test("l'édition demandée est respectée, une autre est refusée", async () => {
  assert.deepEqual(await call("extractChapters", "phare-de-sel", { editionID: "phare-de-sel.fr", language: "fr" }), expected.chapters);
  await assert.rejects(call("extractChapters", "phare-de-sel", { editionID: "phare-de-sel.en" }), /Édition non prise en charge/);
  await assert.rejects(call("extractChapters", "phare-de-sel", { language: "en" }), /Édition non prise en charge/);
});
test("chaque chapitre a un identifiant unique et un texte lisible", async () => {
  const seen = new Set();
  for (const work of [...expected.page1.items, ...expected.page2.items]) {
    for (const chapter of await call("extractChapters", work.id)) {
      assert.ok(!seen.has(chapter.id), `doublon ${chapter.id}`);
      seen.add(chapter.id);
      const text = await call("extractText", chapter.id);
      assert.equal(text.isHTML, false);
      assert.ok(text.content.length > 200, `${chapter.id} trop court`);
      assert.deepEqual(await call("extractText", chapter.href), text);
    }
  }
  assert.equal(seen.size, 6);
});
test("un chapitre inconnu est refusé", async () => {
  await assert.rejects(call("extractText", "phare-de-sel.ch-99"), /Chapitre introuvable/);
});
