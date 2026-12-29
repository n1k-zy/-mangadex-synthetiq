// Prépare la liste des titres de Webtoons FR et Manga FR, pour que l'accueil s'ouvre en une requête.
// Lancé par .github/workflows/catalogue.yml. À la main : node tools/catalogue.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

process.chdir(new URL("..", import.meta.url).pathname);
mkdirSync("catalogue", { recursive: true });

const fetchv2 = async (url, headers, method, body) => fetch(url, { method, headers, body, signal: AbortSignal.timeout(30000) });

let failed = false;
for (const id of ["webtoon-fr", "manga-fr"]) {
  const file = `catalogue/${id}.json`;
  try {
    const context = vm.createContext({ fetchv2, setTimeout });
    vm.runInContext(readFileSync(`modules/${id}/index.js`, "utf8"), context);
    const titles = await context.SynthetiqModule.buildCatalogue();
    const before = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).titles.length : 0;
    // Une panne chez MangaDex ou Kitsu ne doit pas vider le catalogue en place.
    if (titles.length < 50 || titles.length < before * 0.8) throw new Error(`${titles.length} titres seulement, contre ${before} avant`);
    writeFileSync(file, `${JSON.stringify({ titles })}\n`);
    console.log(`${id} : ${titles.length} titres`);
  } catch (error) {
    failed = true;
    console.error(`${id} : ${error.message}`);
  }
}
if (failed) process.exitCode = 1;
