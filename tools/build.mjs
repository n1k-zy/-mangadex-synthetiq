// Fabrique les modules à partir de src/, puis recalcule les empreintes des manifestes et de l'index.
// Lancer : node tools/build.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

process.chdir(new URL("..", import.meta.url).pathname);
const save = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const file = (path) => ({ path, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") });

for (const shelf of ["light", "web"]) {
  writeFileSync(`modules/${shelf}-novel-fr/index.js`, readFileSync("src/novels.js", "utf8").replace("__SHELF__", shelf));
}
for (const [id, origin] of [["webtoon-fr", "ko"], ["manga-fr", "ja"]]) {
  writeFileSync(`modules/${id}/index.js`, readFileSync("src/comics.js", "utf8").replace("__MODULE__", id).replace("__ORIGIN__", origin));
}
const index = json("index.json");
index.generatedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
index.modules = ["webtoon-fr", "manga-fr", "light-novel-fr", "web-novel-fr"].map((id) => {
  const folder = `modules/${id}`;
  const manifest = { ...json(`${folder}/manifest.json`), entry: file(`${folder}/index.js`), icon: file(`${folder}/icon.png`) };
  save(`${folder}/manifest.json`, manifest);
  const { familyID, name, version, language, contentType, contentRating, releaseTrack, status, icon } = manifest;
  return { id, familyID, name, version, language, contentType, contentRating, releaseTrack, status, manifest: file(`${folder}/manifest.json`), icon };
});
save("index.json", index);
