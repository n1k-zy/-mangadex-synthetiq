// Extension de découverte réservée à Manga FR. Les fiches ne simulent jamais de chapitres.
(() => {
  const api = globalThis.SynthetiqModule;
  const original = { ...api };
  const labels = {s:"Shōnen",j:"Shōjo",n:"Seinen",r:"Romance",a:"Action et aventure",c:"Comédie",m:"Mystère",p:"Sport",f:"Science-fiction",h:"Horreur et surnaturel",i:"Isekai"};
  const groups = {shonen:"s",romance:"r",shojo:"j",seinen:"n",action:"a",mystere:"m",horreur:"h",sport:"p",sf:"f",comedie:"c",isekai:"i"};
  const key = s => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g,"");
  const series = __EDITIONS__.map(([title,count,codes,aliases=""]) => {
    const slug = key(title);
    const id = "vf-"+slug;
    const image = "https://raw.githubusercontent.com/n1k-zy/-mangadex-synthetiq/HEAD/modules/manga-fr/icon.png";
    const href = "https://github.com/n1k-zy/-mangadex-synthetiq/blob/main/TOMES.md#"+id;
    const item = {id,title:title+" · Fiche VF",image,href};
    const genres = [...codes].map(k=>labels[k]);
    const volumes = Array.from({length:parseInt(count,10)},(_,i)=>i+1);
    const description = "Repères d’édition française • Aucun scan dans cette fiche.\n"+
      (aliases ? "Autres noms : "+aliases+"\n" : "")+
      (count.endsWith("+")?"Liste partielle. ":"")+"Tomes référencés : "+volumes.join(", ")+".\nRecherche par tome : "+href;
    return {item,slug,codes,names:[slug,key(aliases),...aliases.split(" ").filter(x=>x==="DBZ"||x==="SNK"||x==="HxH").map(key)],details:{...item,cover:image,genres,description,author:"",status:""}};
  });
  const byID = new Map(series.map(s=>[s.item.id,s]));
  const select = name => name==="editions" ? series : series.filter(s=>s.codes.includes(groups[name]));
  const section = (name,title,entries) => ({id:name,title,items:entries.slice(0,15).map(s=>s.item)});
  const pages = (entries,page) => {
    if(!Number.isInteger(page)||page<1) throw new Error("Page invalide : "+page);
    return {items:entries.slice(24*(page-1),24*page).map(s=>s.item),hasMore:entries.length>24*page};
  };
  const overrides = {
    async discoveryHome(){
      const home = await original.discoveryHome().catch(()=>({sections:[]}));
      const shelves = [section("editions","Œuvres incontournables · Fiches VF",series)];
      for(const [name,code] of Object.entries(groups)){
        shelves.push(section("vf-"+name,labels[code]+" · Fiches VF",select(name)));
      }
      return {sections:[shelves[0],...home.sections,...shelves.slice(1)]};
    },
    async discoveryFeed(name,page=1){
      if(name==="editions")return pages(series,page);
      if(name.startsWith("vf-")&&Object.prototype.hasOwnProperty.call(groups,name.slice(3)))return pages(select(name.slice(3)),page);
      return original.discoveryFeed(name,page);
    },
    async searchResults(query,page=1){
      const q=String(query||"").trim();
      if(q.startsWith("__feed:"))return overrides.discoveryFeed(q.slice(7),page);
      const term=key(q);
      const hits=term?series.filter(s=>s.names.some(n=>n.includes(term))):[];
      if(!hits.length)return original.searchResults(query,page);
      hits.sort((a,b)=>Number(b.names.includes(term))-Number(a.names.includes(term)));
      const refs=pages(hits,page);
      const live=await original.searchResults(query,page).catch(()=>({items:[],hasMore:false}));
      return {items:[...live.items,...refs.items],hasMore:refs.hasMore||live.hasMore};
    },
    async extractDetails(id){return (byID.get(id)||{}).details || original.extractDetails(id);},
    async extractChapters(id){return byID.has(id)?[]:original.extractChapters(id);}
  };
  Object.assign(api,overrides);
  Object.assign(globalThis,overrides);
})();
