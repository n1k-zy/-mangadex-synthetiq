"use strict";

(() => {
  const BASE_URL = "https://example.com/oeuvres";
  const PAGE_SIZE = 2;
  const FEEDS = new Set(["__feed:popular", "__feed:latest"]);

  // Textes fictifs originaux, embarqués : ce module ne fait aucune requête réseau.
  // Les id ne doivent jamais changer : Books y rattache la progression de lecture.
  const WORKS = [
    {
      id: "phare-de-sel",
      title: "Le Phare de sel",
      description: "Une gardienne de phare apprend que la mer lui répond.",
      genres: ["Conte"],
      chapters: [
        ["La lampe éteinte", `Inès monta les cent douze marches du phare en les comptant, comme chaque soir. À la dernière, elle posa la main sur la lampe et la trouva froide.

La lampe n'avait jamais été froide. Même en plein été, le verre gardait la chaleur de la nuit passée. Elle craqua une allumette, puis une autre. La mèche refusait de prendre, blanchie par une fine croûte de sel.

En bas, la mer s'était tue. Inès comprit alors que quelqu'un, ou quelque chose, attendait de voir ce qu'elle ferait dans le noir.`],
        ["Le bateau sans nom", `Elle descendit sur les rochers avec une lanterne de cuisine. Une barque était là, sans rame, sans voile et sans nom peint sur la coque.

Au fond, on avait rangé avec soin des dizaines d'allumettes brûlées. Inès les reconnut : c'étaient les siennes, celles qu'elle jetait par la fenêtre depuis quinze ans.

« Tu me les rends ? » demanda-t-elle à l'eau. Une vague courte mouilla ses chaussures, puis se retira. Cela ressemblait beaucoup à un oui.`],
        ["La marée du matin", `Inès gratta le sel de la mèche avec l'ongle et le rendit à la mer, une pincée après l'autre. À la dernière, la lampe s'alluma toute seule.

Au large, trois bateaux de pêche corrigèrent leur route. Aucun ne sut jamais qu'il avait failli manquer le port.

Le lendemain, elle posa un seau près de la fenêtre pour ses allumettes. La barque sans nom était partie, et sur le rocher il restait une seule trace blanche, en forme de sourire.`],
      ],
    },
    {
      id: "boulangerie-des-etoiles",
      title: "La Boulangerie des étoiles",
      description: "À quatre heures du matin, un boulanger reçoit une cliente très matinale.",
      genres: ["Fantaisie"],
      chapters: [
        ["Quatre heures du matin", `La clochette tinta alors que la boutique était fermée. Marcel leva les yeux de son pétrin. Une petite dame attendait, le manteau couvert d'une poussière qui brillait.

« Je voudrais du pain pour une longue route, dit-elle. Quelque chose qui ne rassit pas avant mille ans. »

Marcel réfléchit sérieusement, car il prenait toutes les commandes au sérieux. « Pour mille ans, répondit-il, il faudra une croûte plus épaisse. »`],
        ["La monnaie", `Elle paya avec une pièce tiède qui n'avait ni pile ni face. Marcel la rangea dans la caisse et lui rendit un croissant, faute de mieux.

Le soir venu, il leva la tête en fermant le rideau. Une étoile avançait doucement au-dessus des toits, et elle laissait derrière elle quelques miettes de lumière.

Depuis, il cuit chaque nuit un pain de plus que nécessaire. On ne sait jamais qui peut avoir faim en chemin.`],
      ],
    },
    {
      id: "douze-minutes-de-pluie",
      title: "Douze minutes de pluie",
      description: "Deux inconnus partagent un abribus, le temps d'une averse.",
      genres: ["Nouvelle"],
      chapters: [
        ["L'abribus", `L'averse commença à 18 h 04. À 18 h 05, ils étaient deux sous l'abribus, serrés entre une affiche déchirée et un parapluie cassé.

« Il devait faire beau », dit-il. « Il fait beau ailleurs », répondit-elle. Ils rirent un peu trop fort, comme on rit quand on ne se connaît pas.

À 18 h 16, la pluie s'arrêta net. Aucun des deux ne bougea. Le bus arriva, ouvrit ses portes, attendit, puis repartit à vide.`],
      ],
    },
  ];

  const hrefOf = (work) => `${BASE_URL}/${work.id}`;
  const editionOf = (work) => `${work.id}.fr`;
  const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const asItem = (work) => ({ id: work.id, title: work.title, href: hrefOf(work) });

  function findWork(id) {
    const work = WORKS.find((candidate) => candidate.id === id || hrefOf(candidate) === id);
    if (!work) throw new Error(`Œuvre introuvable : ${id}`);
    return work;
  }

  function chaptersOf(work) {
    return work.chapters.map(([title], index) => ({
      id: `${work.id}.ch-${index + 1}`,
      title,
      href: `${hrefOf(work)}/${index + 1}`,
      number: index + 1,
      language: "fr",
    }));
  }

  async function searchResults(query, page = 1) {
    if (!Number.isInteger(page) || page < 1) throw new Error(`Page invalide : ${page}`);
    const text = plain(query);
    if (text.startsWith("__feed:") && !FEEDS.has(text)) throw new Error(`Flux non pris en charge : ${query}`);
    const matches = FEEDS.has(text) ? WORKS : WORKS.filter((work) => plain(work.title).includes(text));
    const end = page * PAGE_SIZE;
    return { items: matches.slice(end - PAGE_SIZE, end).map(asItem), hasMore: end < matches.length };
  }

  async function extractDetails(id) {
    const work = findWork(id);
    return {
      ...asItem(work),
      description: work.description,
      genres: work.genres,
      workID: work.id,
      defaultEditionID: editionOf(work),
      availableEditions: [{ editionID: editionOf(work), language: "fr", languageName: "Français" }],
    };
  }

  async function extractChapters(id, edition) {
    const work = findWork(id);
    if ((edition?.editionID && edition.editionID !== editionOf(work)) || (edition?.language && edition.language !== "fr")) {
      throw new Error(`Édition non prise en charge : ${edition.editionID ?? edition.language}`);
    }
    return chaptersOf(work);
  }

  async function extractText(chapterID) {
    for (const work of WORKS) {
      const index = chaptersOf(work).findIndex((chapter) => chapter.id === chapterID || chapter.href === chapterID);
      if (index >= 0) return { content: work.chapters[index][1], isHTML: false };
    }
    throw new Error(`Chapitre introuvable : ${chapterID}`);
  }

  const handlers = { searchResults, extractDetails, extractChapters, extractText };
  globalThis.SynthetiqModule = handlers;
  Object.assign(globalThis, handlers); // le format officiel les attend aussi au niveau global
})();
