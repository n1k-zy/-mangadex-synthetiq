// Fabrique les modules à partir de src/, puis recalcule les empreintes des manifestes et de l'index.
// Lancer : node tools/build.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

process.chdir(new URL("..", import.meta.url).pathname);
const save = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const file = (path) => ({ path, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") });

for (const [id, origin] of [["webtoon-fr", "ko"], ["manga-fr", "ja"]]) {
  let script = readFileSync("src/comics.js", "utf8").replace("__MODULE__", id).replace("__ORIGIN__", origin);
  if(id==="manga-fr"){
    const rows = readFileSync("src/editions.txt","utf8").trim().split(/\r?\n/).map(line=>line.split("|"));
    script+="\n"+readFileSync("src/editions.js","utf8").replace("__EDITIONS__",()=>JSON.stringify(rows));
    const key = s=>s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g,"");
    const docs=rows.map(([title,count])=>{
      const links=Array.from({length:parseInt(count)},(_,i)=>"[T"+(i+1)+"](https://www.fnac.com/SearchResult/ResultList.aspx?Search="+encodeURIComponent(title+" tome "+(i+1))+")");
      return "## vf-"+key(title)+"\n\n**"+title+"**"+(count.endsWith("+")?" (liste partielle)":"")+"\n\n"+links.join(" · ");
    });
    writeFileSync("TOMES.md","# Manga FR • Index des tomes\n\nChaque numéro lance une recherche en librairie. Les éditions peuvent varier. Disponibilité non vérifiée.\n\n"+docs.join("\n\n")+"\n");
  }
  writeFileSync("modules/"+id+"/index.js", script);
}
const index = json("index.json");
index.generatedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
index.modules = ["manga-fr", "webtoon-fr"].map((id) => {
  const folder = `modules/${id}`;
  const manifest = { ...json(`${folder}/manifest.json`), entry: file(`${folder}/index.js`), icon: file(`${folder}/icon.png`) };
  save(`${folder}/manifest.json`, manifest);
  const { familyID, name, version, language, contentType, contentRating, releaseTrack, status, icon } = manifest;
  return { id, familyID, name, version, language, contentType, contentRating, releaseTrack, status, manifest: file(`${folder}/manifest.json`), icon };
});
save("index.json", index);
