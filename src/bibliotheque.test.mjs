import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const dossier = new URL("../modules/ma-bibliotheque/", import.meta.url);
const code = readFileSync(new URL("index.js", dossier), "utf8");
const charger = (source, fetchv2) => { const c = vm.createContext({ fetchv2 }); vm.runInContext(source, c); return c.SynthetiqModule; };

test("sans adresse de serveur, le module l'explique au lieu d'appeler le réseau", async () => {
  const module = charger(code.replace(/SERVEUR = "[^"]+"/, 'SERVEUR = "https://MON-PC.tailXXXX.ts.net"'), () => assert.fail("appel réseau"));
  await assert.rejects(module.discoveryHome(), /pas encore reliée/);
});

test("avec une adresse, la recherche interroge Komga", async () => {
  const module = charger(code.replace(/SERVEUR = "[^"]+"/, 'SERVEUR = "https://pc.tail1.ts.net"'), async (url, entetes, methode, corps) => {
    assert.equal(url, "https://pc.tail1.ts.net/api/v1/series/list?page=1&size=24");
    assert.equal(JSON.parse(corps).fullTextSearch, "épée");
    return { status: 200, json: async () => ({ last: true, content: [{ id: "A1", metadata: { title: "Épée" } }] }) };
  });
  const { items, hasMore } = await module.searchResults("épée", 2);
  assert.equal(items[0].image, "https://pc.tail1.ts.net/api/v1/series/A1/thumbnail");
  assert.equal(hasMore, false);
});

test("le manifeste autorise bien l'adresse du serveur", () => {
  const [, hote] = code.match(/SERVEUR = "https:\/\/([^"]+)"/);
  assert.deepEqual(JSON.parse(readFileSync(new URL("manifest.json", dossier), "utf8")).allowedHosts, [hote]);
});
