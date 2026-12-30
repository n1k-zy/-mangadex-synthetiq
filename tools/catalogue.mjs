// Prépare la liste des titres de Webtoons FR et Manga FR, pour que l'accueil s'ouvre en une requête.
// Lancé par .github/workflows/catalogue.yml. À la main : node tools/catalogue.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";

process.chdir(new URL("..", import.meta.url).pathname);
mkdirSync("catalogue", { recursive: true });
const PART = 220; // des fichiers d'environ 100 Ko : l'app peut refuser les plus gros

const fetchv2 = async (url, headers, method, body) => fetch(url, { method, headers, body, signal: AbortSignal.timeout(30000) });

let failed = false;
for (const id of ["webtoon-fr", "manga-fr"]) {
  const file = `catalogue/${id}.json`;
  try {
    const context = vm.createContext({ fetchv2, setTimeout });
    vm.runInContext(readFileSync(`modules/${id}/index.js`, "utf8"), context);
    // Les séries auxquelles il manque des chapitres français ne sont pas publiées.
    const titles = (await context.SynthetiqModule.buildCatalogue()).filter(({ partial }) => !partial);
    const { total: before = 0 } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    // Une panne chez MangaDex ou Kitsu ne doit pas vider le catalogue en place.
    if (titles.length < 50 || titles.length < before * 0.8) throw new Error(`${titles.length} titres seulement, contre ${before} avant`);
    for (const old of readdirSync("catalogue")) if (old.startsWith(`${id}-`)) rmSync(`catalogue/${old}`);
    const parts = Math.ceil(titles.length / PART);
    for (let i = 0; i < parts; i += 1) {
      const slice = titles.slice(i * PART, (i + 1) * PART);
      const content = i ? { titles: slice } : { total: titles.length, parts, titles: slice };
      writeFileSync(i ? `catalogue/${id}-${i + 1}.json` : file, `${JSON.stringify(content)}\n`);
    }
    console.log(`${id} : ${titles.length} titres`);
  } catch (error) {
    failed = true;
    console.error(`${id} : ${error.message}`);
  }
}
if (failed) process.exitCode = 1;
