import { writeFileSync } from "node:fs";
const UA = "SynthetiqBooks-manga-fr/analyse (+https://github.com/n1k-zy/-mangadex-synthetiq)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, body) {
  for (let a = 1; ; a += 1) {
    try {
      const r = await fetch(url, { method: body ? "POST" : "GET", body, headers: { "User-Agent": UA, Accept: "application/json", ...(body && { "Content-Type": "application/json" }) }, signal: AbortSignal.timeout(40000) });
      if (r.ok) return await r.json();
      throw new Error(`${r.status} ${url.slice(0, 90)}`);
    } catch (e) { if (a >= 5) throw e; await sleep(String(e.message).startsWith("429") ? 61000 : 3000 * a); }
  }
}
const API = "https://api.mangadex.org";
const list = [];
for (const rating of ["safe", "suggestive"]) {
  for (let o = 0, total = 1; o < total; o += 100) {
    const p = await get(`${API}/manga?originalLanguage[]=ja&availableTranslatedLanguage[]=fr&hasAvailableChapters=true&contentRating[]=${rating}&order[followedCount]=desc&limit=100&offset=${o}`);
    total = p.total; list.push(...p.data); await sleep(300);
  }
}
console.log(list.length, "titres avec du français");
const al = new Map();
const ids = [...new Set(list.map((m) => (m.attributes.links || {}).al).filter((v) => /^\d+$/.test(v)))];
for (let i = 0; i < ids.length; i += 50) {
  const q = "query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: MANGA) { id popularity isAdult chapters volumes status relations { edges { relationType node { type } } } } } }";
  const p = await get("https://graphql.anilist.co", JSON.stringify({ query: q, variables: { ids: ids.slice(i, i + 50).map(Number) } }));
  for (const m of p.data.Page.media) al.set(String(m.id), { ...m, anime: m.relations.edges.some((e) => e.relationType === "ADAPTATION" && e.node.type === "ANIME") });
  await sleep(2500);
}
const out = [];
for (const m of list) {
  const a = al.get((m.attributes.links || {}).al);
  if (!a || a.isAdult || !(a.anime || a.popularity > 15000)) continue;
  const chapters = [];
  for (let o = 0, total = 1; o < total; o += 500) {
    const p = await get(`${API}/manga/${m.id}/feed?translatedLanguage[]=fr&contentRating[]=safe&contentRating[]=suggestive&includeExternalUrl=0&includeUnavailable=0&includeEmptyPages=0&includeFuturePublishAt=0&limit=500&offset=${o}`);
    total = p.total; chapters.push(...p.data.map((c) => [c.attributes.volume, c.attributes.chapter])); await sleep(260);
  }
  if (!chapters.length) continue;
  const n = [...new Set(chapters.map((c) => c[1]).filter((c) => c !== null && Number.isFinite(Number(c))).map((c) => Math.floor(Number(c))))].sort((x, y) => x - y);
  const t = m.attributes; const names = [t.title, ...t.altTitles].flatMap(Object.entries);
  const title = ["fr", "en", "ja-ro"].map((l) => names.find(([k]) => k === l)).find(Boolean) || names[0];
  out.push({ id: m.id, title: title[1], en: (names.find(([k]) => k === "en") || [])[1], rating: t.contentRating, demo: t.publicationDemographic, status: t.status, lastChapter: t.lastChapter, tags: t.tags.map((x) => x.attributes.name.en), pop: a.popularity, anime: a.anime, alChapters: a.chapters, alVolumes: a.volumes, count: n.length, min: n[0], max: n[n.length - 1], inside: n.filter((x) => x >= 1).length, noNumber: chapters.filter((c) => c[1] === null).length, volumesOnly: chapters.filter((c) => c[1] === null && c[0] !== null).length });
}
out.sort((x, y) => y.pop - x.pop);
writeFileSync("essai/resultat.json", JSON.stringify(out));
console.log(out.length, "retenus");
