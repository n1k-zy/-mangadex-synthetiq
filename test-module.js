const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, 'modules/mangadex/index.js'), 'utf8');
const calls = [];
const fixtures = {
  '/manga?': { data: [
    { id: 'safe-id', attributes: { title: { en: 'Safe Title' }, contentRating: 'safe', links: { al: '42' } }, relationships: [{ type: 'cover_art', attributes: { fileName: 'cover.jpg' } }] },
    { id: 'no-link', attributes: { title: { en: 'No AniList link' }, contentRating: 'safe', links: null }, relationships: [{ type: 'cover_art', attributes: { fileName: 'other.jpg' } }] },
    { id: 'adult-id', attributes: { title: { en: 'Adult Title' }, contentRating: 'pornographic' }, relationships: [] }
  ], total: 3 },
  '/manga/safe-id?': { data: {
    id: 'safe-id', attributes: { title: { en: 'Safe Title' }, description: { en: 'A test synopsis' }, contentRating: 'safe', status: 'ongoing', links: { al: '42' }, tags: [{ attributes: { name: { en: 'Adventure' } } }] },
    relationships: [{ type: 'author', attributes: { name: 'A. Author' } }, { type: 'cover_art', attributes: { fileName: 'cover.jpg' } }]
  } },
  '/manga/safe-id/feed?': { data: [
    { id: 'external-id', attributes: { chapter: '1', translatedLanguage: 'en', externalUrl: 'https://publisher.example/1', pages: 0 }, relationships: [] },
    { id: 'removed-id', attributes: { chapter: '1', translatedLanguage: 'en', externalUrl: null, isUnavailable: true, pages: 12 }, relationships: [] },
    { id: 'empty-id', attributes: { chapter: '1', translatedLanguage: 'en', externalUrl: null, pages: 0 }, relationships: [] },
    { id: 'chapter-id', attributes: { chapter: '1', translatedLanguage: 'en', externalUrl: null, isUnavailable: false, pages: 2 }, relationships: [{ type: 'scanlation_group', id: 'group-id', attributes: { name: 'Test Group' } }] }
  ], total: 4 },
  '/at-home/server/chapter-id?': { baseUrl: 'https://uploads.mangadex.network', chapter: { hash: 'abc123', data: ['001.jpg', '002.jpg'] } }
};
const ANILIST_COVER = 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx42.jpg';
let anilist = { status: 200, json: async () => ({ data: { Page: { media: [{ id: 42, coverImage: { large: ANILIST_COVER } }] } } }) };
const context = {
  console,
  URLSearchParams,
  globalThis: null,
  fetchv2: async (url, headers, method, body) => {
    calls.push(url);
    assert.doesNotMatch(headers['User-Agent'], /Mozilla/, 'the reader must identify itself honestly');
    if (url === 'https://graphql.anilist.co') {
      assert.equal(method, 'POST');
      assert.deepEqual(JSON.parse(body).variables.ids, [42]);
      return anilist;
    }
    const path = new URL(url).pathname;
    let fixture;
    if (path === '/manga') fixture = fixtures['/manga?'];
    else if (path === '/manga/safe-id') fixture = fixtures['/manga/safe-id?'];
    else if (path === '/manga/safe-id/feed') fixture = fixtures['/manga/safe-id/feed?'];
    else if (path === '/at-home/server/chapter-id') fixture = fixtures['/at-home/server/chapter-id?'];
    else throw new Error('Unexpected URL ' + url);
    return { status: 200, json: async () => fixture };
  }
};
context.globalThis = context;
vm.runInNewContext(source, context);
(async () => {
  const search = await context.SynthetiqModule.searchResults('safe', 1);
  assert.deepEqual(Array.from(search.items, (item) => item.id), ['safe-id', 'no-link']);
  assert.equal(search.items[0].image, ANILIST_COVER);
  assert.equal(search.items[1].image, 'https://uploads.mangadex.org/covers/no-link/other.jpg.256.jpg');
  const details = await context.SynthetiqModule.extractDetails('safe-id');
  assert.equal(details.title, 'Safe Title');
  assert.equal(details.author, 'A. Author');
  assert.equal(details.cover, ANILIST_COVER);
  const chapters = await context.SynthetiqModule.extractChapters('safe-id');
  assert.deepEqual(Array.from(chapters, (chapter) => chapter.id), ['chapter-id'], 'only chapters with pages on MangaDex are listed');
  const feed = new URL(calls.find((url) => url.includes('/feed'))).searchParams;
  assert.equal(feed.get('includeExternalUrl'), '0');
  assert.equal(feed.get('includeUnavailable'), '0');
  assert.match(chapters[0].title, /Test Group/);
  const images = await context.SynthetiqModule.extractImages('chapter-id');
  assert.equal(images.length, 2);
  assert.match(images[0].url, /001\.jpg$/);
  assert.match(images[1].url, /002\.jpg$/);
  assert.match(images[0].headers['User-Agent'], /^SynthetiqBooks-MangaDex\//);
  assert.equal(images[0].headers.Referer, undefined);
  assert.equal(calls.length, 6);
  // An AniList failure or an unexpected host must never break the catalogue.
  const fallback = 'https://uploads.mangadex.org/covers/safe-id/cover.jpg.256.jpg';
  anilist = { status: 429, json: async () => ({}) };
  assert.equal((await context.SynthetiqModule.searchResults('safe', 1)).items[0].image, fallback);
  anilist = { status: 200, json: async () => ({ data: { Page: { media: [{ id: 42, coverImage: { large: 'https://evil.example/x.jpg' } }] } } }) };
  assert.equal((await context.SynthetiqModule.searchResults('safe', 1)).items[0].image, fallback);
  console.log('PASS: search filtering, details, chapter attribution, covers, fallbacks and ordered image requests');
})().catch((error) => { console.error(error); process.exitCode = 1; });
