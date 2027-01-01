// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { cursorAudience, cursorKey } from './catalogPagination';
import { __privateTmdbKeywordIndex } from './tmdb-keyword-index';
import { movieThemeCatalog, movieThemeForQuery, movieThemeForSearch, movieThemesForSearch, themeTitleSuggestions, movieThemeMeta, movieThemesEnabled, movieThemeSource } from './movieThemes';
const { applyCatalogFilters, catalogFiltersActive } = require('../utils/catalogFilters');

const search = { movieThemes: true, providers: { movie: 'tmdb.search' } };
const config = { search, apiKeys: { tmdb: 'fixture' } };
const expanded = { search: { ...search, movieThemesRelatedKeywords: true } };

function loadKeywords() {
  __privateTmdbKeywordIndex.rebuildIndex({
    exportDate: '2026-01-02',
    entries: [
      { id: 207317, name: 'christmas' },
      { id: 258426, name: 'white christmas' }, { id: 18379, name: 'bee' },
      { id: 385522, name: 'scary' }, { id: 977, name: 'cat' },
      { id: 900010, name: 'gremlin' },
      { id: 10150, name: 'end of the world' },
      { id: 4379, name: 'time travel' },
      { id: 234213, name: 'sword and sorcery' },
      { id: 390909, name: 'xmas' },
      { id: 156949, name: 'end of world' },
      { id: 1956, name: 'world war ii' },
      { id: 390548, name: 'ww2' },
      { id: 310, name: 'artificial intelligence (a.i.)' },
      { id: 613, name: "new year's eve" },
      { id: 9672, name: 'based on true story' },
      { id: 219386, name: 'underwater cave' },
      { id: 12377, name: 'zombie' },
      { id: 9715, name: 'superhero' },
      { id: 3133, name: 'vampire' },
      { id: 378031, name: 'vampires' },
      { id: 239660, name: 'home movies' },
      { id: 1526, name: 'home' },
      { id: 11034, name: 'b movie' },
      { id: 349783, name: 'b' },
      { id: 276690, name: 'cole' },
      { id: 325725, name: 'école' },
      { id: 381354, name: 'whodunit?' },
      { id: 12570, name: 'whodunit' },
      { id: 155720, name: 'roller skating' }, { id: 6234, name: 'roller-skating' },
      { id: 346999, name: '猫' }, { id: 327213, name: 'noël' },
      { id: 335944, name: 'film about film' }, { id: 333257, name: 'environmentally-themed' },
      { id: 2446, name: 'kraków, poland' },
      { id: 280112, name: 'marie' }, { id: 330497, name: 'mary' }, { id: 371802, name: 'marines' },
      { id: 900003, name: 'råven' }, { id: 900004, name: 'ráven' },
      { id: 900005, name: '☆' },
      { id: 900006, name: 'avalar' }, { id: 900007, name: 'snowing' },
      { id: 900008, name: 'melancholic' }, { id: 900009, name: 'watchman' },
      { id: 3625, name: 'silver' }, { id: 715, name: 'chocolate' },
      { id: 165132, name: 'greaser' }, { id: 336844, name: 'black panthers' },
      { id: 338366, name: 'vampir' }, { id: 349299, name: 'zoombie' },
      { id: 254, name: 'france' }, { id: 10005, name: 'gremlin' },
      { id: 382751, name: '1917' },
      { id: 367292, name: 'movies' },
      { id: 344624, name: 'films' },
      // Synthetic IDs ensure related tags are looked up in this export by name.
      { id: 910001, name: 'santa claus' },
      { id: 910002, name: 'saving christmas' },
      { id: 910003, name: 'christmas spirit' },
      { id: 910004, name: 'christmas story' },
      { id: 910005, name: 'christmas magic' },
      { id: 910006, name: 'christmas special' },
      { id: 910007, name: 'christmas movie' },
      { id: 910008, name: 'time machine' },
      { id: 910009, name: 'time paradox' },
      { id: 910010, name: 'armageddon' },
      { id: 910011, name: 'doomsday' },
      { id: 910012, name: 'wwii' },
      { id: 910013, name: 'zombie apocalypse' },
      { id: 910014, name: 'zombie outbreak' },
      { id: 910015, name: 'romcom' },
      { id: 910016, name: 'romantic comedy' },
      { id: 910017, name: 'world war i' },
      { id: 910018, name: 'wwi' },
      { id: 910019, name: 'ww1' },
      { id: 910020, name: 'holiday' },
      { id: 910021, name: 'apocalypse' },
      { id: 910022, name: 'time loop' },
      // Two equally plausible single-letter insertions for a synthetic typo.
      { id: 900001, name: 'abxcdef' },
      { id: 900002, name: 'abcxdef' },
    ],
  });
}

before(loadKeywords);

test('only available with an enabled, visible movie search and a meta resource', () => {
  assert.equal(movieThemesEnabled({}, {}), false);
  assert.equal(movieThemesEnabled(config, {}), true);
  assert.equal(movieThemesEnabled({ ...config, catalogModeOnly: true }, {}), false);
  assert.equal(movieThemesEnabled({ ...config, search: { ...search, enabled: false } }, {}), false);
  assert.equal(movieThemesEnabled({ ...config, search: { ...search, engineEnabled: { 'tmdb.search': false } } }, {}), false);
  const tagged = { ...config, search: { ...search, tags: { movie: ['family'] } } };
  assert.equal(movieThemesEnabled(tagged, { hide: ['Family'] }), false);
  assert.equal(movieThemesEnabled(tagged, { show: ['family'] }), true);
  assert.equal(movieThemesEnabled(tagged, { show: ['other'] }), false);
});

test('preview and meta use the same stable ID, backed by a single hidden catalog', async () => {
  const card = await movieThemeForQuery('  CHRISTMAS   movies! ', config);
  assert.deepEqual(card, { type: 'movie', id: 'aiom.theme:207317', name: 'Christmas Movies', collection: {} });
  assert.deepEqual(await movieThemeForQuery('christmas', config), card);
  const source = movieThemeSource();
  assert.equal(source.showInHome, false);
  assert.deepEqual(source.extra, [{ name: 'genre', isRequired: true }, { name: 'skip' }]);
  assert.deepEqual(await movieThemeMeta(card.id, config), {
    ...card, collection: { sources: [{ type: 'movie', catalogId: source.id, genre: '207317', containsCollections: false }] },
  });
});

test('aliases, arbitrary indexed keywords, and unknown or direct-ID queries', async () => {
  assert.equal((await movieThemeForQuery('end of world movies', config))?.name, 'End of the World');
  assert.equal((await movieThemeForQuery('time-travel movies', config))?.name, 'Time Travel');
  assert.equal((await movieThemeForQuery('sword & sorcery', config))?.id, 'aiom.theme:234213');
  for (const q of ['', 'movies', 'films', 'movies about', 'unrelated movies', 'tt0068646', 'imdb:tt0068646', 'tmdb:238', '1917']) {
    assert.equal(await movieThemeForQuery(q, config), null);
  }
});

test('natural requests and known abbreviations select the same indexed card, meta and Discover keyword', async () => {
  const groups: [number, string, string[]][] = [
    [4379, 'Time Travel', ['time-travel films', 'films about time travel', 'movies featuring time travel']],
    [207317, 'Christmas Movies', ['xmas films', 'Christmas-themed movies', 'X-mas', 'movies about Christmas']],
    [1956, 'World War II', ['WW2 films', 'WWII', 'films about the second world war']],
    [10150, 'End of the World', ['the end of the world movies', 'end of world']],
    [310, 'Artificial Intelligence', ['AI movies', 'A.I.', 'artificial intelligence films']],
    [613, "New Year's Eve", ['new years eve films', 'New Year’s Eve']],
    [9672, 'Based on a True Story', ['movies based on a true story', 'true stories']],
  ];
  for (const [id, title, queries] of groups) {
    for (const query of queries) {
      const card = await movieThemeForQuery(query, config);
      assert.equal(card?.id, 'aiom.theme:' + id, query);
      assert.equal(card.name, title);
      const meta = await movieThemeMeta(card.id, config);
      assert.equal(meta.name, title);
      const [source] = meta.collection.sources;
      assert.equal(source.genre, String(id));
      assert.equal((await movieThemeCatalog(source.genre, config)).metadata.discover.params.with_keywords, String(id));
    }
  }
});

test('prefer whole indexed phrases and plurals, then try singulars of arbitrary keywords', async () => {
  for (const [query, id] of Object.entries({
    'home movies': 239660, 'films about home movies': 239660, 'b movies': 11034,
    'vampires films': 378031, 'vampire films': 3133, 'movies with zombies': 12377,
    'superheroes': 9715, 'underwater caves': 219386, 'films about an underwater cave': 219386,
  })) {
    assert.equal((await movieThemeForQuery(query, config))?.id, 'aiom.theme:' + id, query);
  }
});

test('only correct an unambiguous typo in an explicit theme request and never drop a qualifier', async () => {
  for (const query of ['christams movies', 'movies about christms', 'christmass films']) {
    assert.equal((await movieThemeForQuery(query, config))?.id, 'aiom.theme:207317');
  }
  for (const query of ['abcdef movies', 'christams', 'christmas in an unknown nebula movies', 'the unknown christmas', 'b']) {
    assert.equal(await movieThemeForQuery(query, config), null, query);
  }
});

test('Unicode names remain distinct and alternate IDs remain openable across normalized spelling collisions', async () => {
  assert.equal((await movieThemeForQuery('E\u0301COLE films', config))?.id, 'aiom.theme:325725');
  assert.equal((await movieThemeForQuery('cole films', config))?.id, 'aiom.theme:276690');
  assert.equal((await movieThemeForQuery('whodunit', config))?.id, 'aiom.theme:12570');
  assert.equal((await movieThemeMeta('aiom.theme:381354', config))?.collection.sources[0].genre, '381354');
});

test('unknown or malformed IDs cannot start an unfiltered Discover query', async () => {
  for (const genre of ['', 'None', '0', '-1', '12345,4379', '4379|910008', '4379%7C910008', '999', '4379&include_adult=true']) {
    for (const settings of [config, expanded]) {
      assert.equal(await movieThemeMeta('aiom.theme:' + genre, settings), null);
      assert.equal(await movieThemeCatalog(genre, settings), null);
    }
  }
});

test('only the opened theme expands, using the ordered OR of its exact tags', async () => {
  const groups = [
    ['xmas films', '207317|910001|910002|910003|910004|910005|910006|910007|390909'],
    ['time travel', '4379|910008|910009'],
    ['end of world', '10150|156949|910010|910011'],
    ['WW2 films', '1956|910012|390548'],
    ['zombies', '12377|910013|910014'],
    ['romantic comedy', '910015|910016'],
    ['WWI', '910017|910018|910019'],
    ['santa claus', '910001'],
    ['time loop', '910022'],
    ['vampire', '3133'],
  ];
  for (const [query, expected] of groups) {
    const [primary] = expected.split('|');
    const card = await movieThemeForQuery(query, expanded);
    assert.deepEqual(card, await movieThemeForQuery(query, config), query);
    assert.equal(card.id, 'aiom.theme:' + primary);
    const meta = await movieThemeMeta(card.id, expanded);
    assert.deepEqual(meta, await movieThemeMeta(card.id, config));
    assert.deepEqual(meta.collection.sources, [{ type: 'movie', catalogId: 'aiom.themes', genre: primary, containsCollections: false }]);
    assert.equal((await movieThemeCatalog(primary, expanded)).metadata.discover.params.with_keywords, expected);
    assert.equal((await movieThemeCatalog(primary, config)).metadata.discover.params.with_keywords, primary);
  }
});

test('missing, duplicate and invalid related tags cannot replace the indexed primary', async t => {
  t.after(loadKeywords);
  __privateTmdbKeywordIndex.rebuildIndex({
    exportDate: '2026-01-03',
    entries: [
      { id: 41, name: 'christmas' }, { id: 42, name: 'santa claus' }, { id: 42, name: 'christmas magic' },
      { id: -1, name: 'saving christmas' }, { id: 43, name: 'time travel' }, { id: 44, name: 'time loop' },
    ],
  });
  assert.equal((await movieThemeCatalog('41', expanded)).metadata.discover.params.with_keywords, '41|42');
  assert.equal((await movieThemeCatalog('43', expanded)).metadata.discover.params.with_keywords, '43');
  assert.equal(await movieThemeCatalog('207317', expanded), null);
});

test('blocked related tags are omitted by raw label, pattern or display title, while a blocked primary stops the query', async () => {
  const restricted = {
    ...expanded, exclusionTmdbKeywords: ['santa claus', 'christmas s*'], exclusionKeywords: 'christmas magic',
    regexExclusionFilter: '^xmas$', ageRating: 'PG',
  };
  const theme = await movieThemeCatalog('207317', restricted);
  assert.deepEqual(theme.metadata.discover.params, {
    with_keywords: '207317|910002|910007', certification_country: 'US', certification: 'G|PG',
  });
  const byTitle = await movieThemeCatalog('207317', { ...restricted, regexExclusionFilter: '^Xmas Movies$' });
  assert.deepEqual(byTitle.metadata.discover.params, theme.metadata.discover.params);
  const blocked = { ...expanded, exclusionTmdbKeywords: ['christmas'] };
  assert.equal(await movieThemeForQuery('xmas', blocked), null);
  assert.equal(await movieThemeMeta('aiom.theme:207317', blocked), null);
  assert.equal(await movieThemeCatalog('207317', blocked), null);
});

test('theme page and cursor keys follow the effective group and viewer restrictions', async () => {
  const standard = await movieThemeCatalog('4379', config);
  const broader = await movieThemeCatalog('4379', expanded);
  const filtered = await movieThemeCatalog('4379', { ...expanded, exclusionTmdbKeywords: ['time machine'] });
  const watched = { search: { ...expanded.search, movieThemesIncludeWatched: true } };
  const allMovies = await movieThemeCatalog('4379', watched);
  assert.equal((await movieThemeCatalog('4379', { ...watched, hideWatchedTrakt: true })).pageKey, allMovies.pageKey);
  assert.equal(filtered.metadata.discover.params.with_keywords, '4379|910009');
  assert.equal(standard.pageKey, (await movieThemeCatalog('4379', { search: { ...search, movieThemesRelatedKeywords: false } })).pageKey);
  assert.equal(broader.pageKey, (await movieThemeCatalog('4379', expanded)).pageKey);
  const keys = [
    standard, broader, filtered,
    await movieThemeCatalog('4379', { ...expanded, exclusionTmdbKeywords: ['violence'] }),
    await movieThemeCatalog('4379', { ...expanded, ageRating: 'PG' }),
    await movieThemeCatalog('4379', { ...expanded, ageRating: 'PG', allowUnratedContent: false }),
    await movieThemeCatalog('4379', { ...expanded, includeAdult: true }),
    await movieThemeCatalog('4379', { ...expanded, hideUnreleasedDigital: true }),
    await movieThemeCatalog('4379', { ...expanded, hideWatchedMdblist: true }),
    await movieThemeCatalog('4379', { ...expanded, hideWatchedTrakt: true }),
    await movieThemeCatalog('4379', { ...expanded, hideWatchedSimkl: true }),
    await movieThemeCatalog('4379', { ...expanded, hideWatchedAnilist: true }),
    allMovies,
  ].map(theme => theme.pageKey);
  assert.equal(new Set(keys).size, keys.length);
  const cursor = (key: string, viewer: string) => cursorKey('user', 'aiom.themes', 'movie', key, cursorAudience(viewer));
  assert.notEqual(cursor(standard.pageKey, 'a'), cursor(broader.pageKey, 'a'));
  assert.notEqual(cursor(broader.pageKey, 'a'), cursor(broader.pageKey, 'b'));
});

test('blocked keywords and title exclusions apply even to a previously returned ID', async () => {
  for (const blocked of [{ exclusionTmdbKeywords: ['christ*'] }, { exclusionKeywords: 'christmas' }, { regexExclusionFilter: '^Christmas' }]) {
    assert.equal(await movieThemeForQuery('christmas', blocked), null);
    assert.equal(await movieThemeForQuery('xmas films', blocked), null);
    assert.equal(await movieThemeForQuery('christams movies', blocked), null);
    assert.equal(await movieThemeMeta('aiom.theme:207317', blocked), null);
    assert.equal(await movieThemeCatalog('207317', blocked), null);
  }
});

test('including watched movies overrides only Hide Watched on the transient catalog', async () => {
  const tracked = { search, includeAdult: true, apiKeys: { traktTokenId: 'test' }, hideWatchedTrakt: true, catalogs: [] };
  const options = { cleanId: movieThemeSource().id, type: 'movie', config: tracked };
  assert.equal(catalogFiltersActive({ ...options, catalogConfig: await movieThemeCatalog('4379', tracked) }), true);
  const include = { ...tracked, search: { ...search, movieThemesIncludeWatched: true } };
  const catalogConfig = await movieThemeCatalog('4379', include);
  assert.equal(catalogFiltersActive({ ...options, config: include, catalogConfig }), false);
  assert.equal(catalogFiltersActive({ ...options, config: include, cleanId: 'tmdb.top' }), true);
  assert.deepEqual(include.catalogs, []);
  const restricted = { ...include, ageRating: 'PG', allowUnratedContent: false, exclusionTmdbKeywords: ['violence'] };
  const theme = await movieThemeCatalog('4379', restricted);
  assert.deepEqual(theme.metadata.discover.params, { with_keywords: '4379', certification_country: 'US', certification: 'G|PG' });
  const safe = { type: 'movie', certification: 'G' };
  const movies = [safe, { ...safe, certification: 'R' }, { type: 'movie' }, { ...safe, keywords: ['violence'] }];
  assert.deepEqual(await applyCatalogFilters(movies, { ...options, config: restricted, catalogConfig: theme }), [safe]);
});

test('retain exact spelling within a collision and prefer an indexed name over nested grammar', async () => {
  for (const [query, id] of Object.entries({
    'christmas-movies': 207317, 'roller skating movies': 155720, 'films about roller-skating': 6234,
    'whodunit? movies': 381354, 'whodunit movies': 12570,
    'film about film movies': 335944, 'environmentally-themed movies': 333257,
    'krakow poland films': 2446, 'noël movies': 327213, '猫 movies': 346999,
  })) {
    assert.equal((await movieThemeForQuery(query, config))?.id, 'aiom.theme:' + id, query);
  }
  for (const query of ['猫', 'b films', 'raven films', '☆ movies', '1917 movies', 'films about tt0068646']) {
    assert.equal(await movieThemeForQuery(query, config), null, query);
  }
  assert.equal((await movieThemeCatalog('900005', config)).metadata.discover.params.with_keywords, '900005');
});

test('apply canonical preferences to corrected spellings, stopping on ambiguous singulars', async () => {
  const blocked = { ...expanded, exclusionTmdbKeywords: ['romcom'] };
  for (const query of ['romantic comdey movies', 'romantic comedy movies', 'romantic comedz films']) {
    const card = await movieThemeForQuery(query, expanded);
    assert.equal(card?.id, 'aiom.theme:910015', query);
    assert.equal(await movieThemeForQuery(query, blocked), null);
  }
  assert.equal(await movieThemeForQuery('movies about maries', config), null);
  for (const q of ['christmqs', 'avatar movies', 'knowing films', 'films about watchmen', 'melancholia movies']) {
    assert.equal(await movieThemeForQuery(q, config), null, q);
  }
  assert.equal((await movieThemeForQuery('christmqs movies', config))?.id, 'aiom.theme:207317');
});

test('translated requests select one shared keyword, respecting profile language and exclusions', async () => {
  const phrases = [
    ['fr-FR', 'films de Noël', 'Noël'], ['es-MX', 'peliculas de navidad', 'Navidad'],
    ['pt-BR', 'filmes de natal', 'Natal'], ['de-DE', 'Weihnachtsfilme', 'Weihnachten'],
    ['it-IT', 'film di Natale', 'Natale'], ['nl-NL', 'kerstfilms', 'Kerst'],
    ['pl-PL', 'filmy o świętach Bożego Narodzenia', 'Boże Narodzenie'],
    ['ru-RU', 'фильмы о Рождестве', 'Рождество'], ['ar', 'أفلام عن عيد الميلاد', 'عيد الميلاد'],
    ['zh-CN', '关于圣诞节的电影', '圣诞节'], ['ja', 'クリスマス映画', 'クリスマス'],
    ['ko', '크리스마스 영화', '크리스마스'],
  ];
  for (const [language, query, name] of phrases) {
    const local = { ...config, language };
    const card = await movieThemeForQuery(query, local);
    assert.equal(card?.id, 'aiom.theme:207317', query);
    assert.equal(card.name, name);
    assert.equal((await movieThemeMeta(card.id, local)).name, name);
    assert.equal(await movieThemeForQuery(query, { ...local, exclusionTmdbKeywords: ['christmas'] }), null);
  }
  for (const pattern of ['^Christmas Movies$', '^Noël$']) {
    const restricted = { ...config, language: 'fr-FR', regexExclusionFilter: pattern };
    assert.equal(await movieThemeForQuery('films de noel', restricted), null);
    assert.equal(await movieThemeMeta('aiom.theme:207317', restricted), null);
    assert.equal(await movieThemeCatalog('207317', restricted), null);
  }
  assert.equal((await movieThemeForQuery('猫の映画', config))?.id, 'aiom.theme:346999');
  assert.equal((await movieThemeForQuery('猫の映画。', { ...config, language: 'ja' }))?.name, '猫');
  assert.equal((await movieThemeForQuery('films sur roller-skating', config))?.id, 'aiom.theme:6234');
  assert.equal(await movieThemeForQuery('films sur un sujet complètement inconnu', config), null);
});

test('a literal keyword can accompany the identical movie without changing provider data', async () => {
  const movies = Object.freeze([Object.freeze({ name: 'White Christmas' }), Object.freeze({ name: 'Christmas' })]);
  for (const [query, id] of Object.entries({
    '  WHITE  Christmas ': 258426, 'christmas movies': 207317, 'movies about christmas': 207317,
    'home movies': 239660, 'films de Noël': 207317, 'whodunit?': 381354, 'whodunit': 12570,
  })) {
    const card = await movieThemeForSearch(query, config, movies);
    assert.equal(card?.id, 'aiom.theme:' + id, query);
  }
  assert.deepEqual(movies.map(row => row.name), ['White Christmas', 'Christmas']);
  assert.equal(await movieThemeForSearch('white christmas', { ...config, exclusionTmdbKeywords: ['white christmas'] }, movies), null);
  assert.equal(await movieThemeForSearch('romantic comedy', { ...config, exclusionTmdbKeywords: ['romcom'] }, []), null);
});

test('bare titles never lose words, punctuation or a plural, even with no provider hits', async () => {
  for (const query of ['Scary Movie', 'Bee Movie', 'Gremlins', 'Cats', 'Zombies', 'Whodunit!', 'Noel',
    'White Christmas (1954)', 'The White Christmas', 'christams', 'tt11617414', 'tmdb:238']) {
    assert.equal(await movieThemeForSearch(query, config, [{ name: query }]), null, query);
    assert.equal(await movieThemeForSearch(query, config, []), null, query);
  }
});

test('a film name or original title wins against guesses even after a plural movie suffix', async () => {
  for (const hit of [
    { name: 'The Christams (1998)' }, { title: 'CHRISTAMS' }, { name: 'Autre', originalTitle: 'Christams' },
    { name: 'Autre', original_title: 'Christams' }, { name: 'Another Movie' },
  ]) {
    assert.equal(await movieThemeForSearch('Christams movies', config, [hit]), null);
  }
  assert.equal((await movieThemeForSearch('Cats movies', config, [{ name: 'Other' }, { name: 'Cats' }]))?.id, 'aiom.theme:977');
  assert.equal(await movieThemeForSearch('Noel movies', config, [{ name: 'Noel' }]), null);
  assert.equal(await movieThemeForSearch('films de Noël', config, [{ name: 'Films de Noël' }]), null);
  assert.equal((await movieThemeForSearch('Christams movies', config, []))?.id, 'aiom.theme:207317');
  assert.equal((await movieThemeForSearch('movies about time travel', config, [{ name: 'Time Travel' }]))?.id, 'aiom.theme:4379');
  assert.equal((await movieThemeForSearch('films about cats', config, []))?.id, 'aiom.theme:977');
});

test('a verified plural topic can coexist with a matching title, and an exact plural has priority', async () => {
  for (const hits of [[], [{ name: 'A different movie' }], [{ name: 'Gremlins' }, { name: 'Frances' }, { name: 'Vampires' }]]) {
    assert.equal(await movieThemeForSearch('Frances', config, hits), null);
    for (const [q, id] of Object.entries({
      'Gremlins movies': 10005, 'Cats movies': 977, 'Frances films': 254, 'movies about gremlins': 10005, 'films about cats': 977, 'France films': 254,
      'gremlin movies': 10005, 'zombies movies': 12377, 'vampires movies': 378031,
    })) {
      assert.equal((await movieThemeForSearch(q, config, hits))?.id, 'aiom.theme:' + id, q);
    }
  }
});

test('a provider miss is not evidence that a valid title needs a spelling edit', async () => {
  for (const query of ['Sliver movies', 'Chocolat films', 'Grease movies', 'Black Panther movies']) {
    assert.equal(await movieThemeForSearch(query, config, []), null, query);
  }
  for (const [query, id] of Object.entries({
    'Silver movies': 3625, 'films about chocolate': 715, 'black panthers movies': 336844,
    'vampir films': 338366, 'zoombie movies': 349299, 'christams movies': 207317,
  })) {
    assert.equal((await movieThemeForSearch(query, config, []))?.id, 'aiom.theme:' + id, query);
  }
});

test('one literal subject lookup on an empty page keeps exact titles and remakes only', async () => {
  const calls: string[] = [];
  const matches = [{ name: 'Gremlins' }, { name: 'Localized', originalTitle: 'GREMLINS' }];
  const search = async (term: string) => {
    calls.push(term);
    return { metas: [...matches, { name: 'Gremlin' }, { name: 'Gremlins 2' }, { name: 'The Gremlins' }] };
  };
  for (const provider of ['tmdb.search', 'hybrid.search', 'imdb.suggestions.search']) {
    assert.deepEqual(await themeTitleSuggestions('Gremlins movies', config, provider, { metas: [] }, search), matches);
    assert.deepEqual(calls.splice(0), ['Gremlins']);
    await themeTitleSuggestions('Frances films', config, provider, { metas: [] }, search);
    assert.deepEqual(calls.splice(0), ['Frances']);
  }
  assert.deepEqual(await themeTitleSuggestions('Christmas films', config, 'tmdb.search', { metas: [] }, search), []);
  assert.deepEqual(calls, ['Christmas']);
});

test('never retry a bare title, guessed spelling, blocked theme, error or a populated search', async () => {
  const calls: string[] = [];
  const search = async (term: string) => { calls.push(term); return { metas: [] }; };
  const empty = { metas: [] };
  for (const term of ['Gremlins', 'Bee Movie', 'Christams movies', 'Sliver movies', 'movies about gremlins',
    'Home movies', 'tt11617414 movies', 'WWII films']) {
    await themeTitleSuggestions(term, config, 'hybrid.search', empty, search);
  }
  for (const page of [{ metas: [{ name: 'Gremlins' }] }, { ...empty, partial: true },
    { ...empty, error: 'failed' }, { ...empty, hybridRanking: { first: [{}] } }]) {
    await themeTitleSuggestions('Gremlins movies', config, 'hybrid.search', page, search);
  }
  await themeTitleSuggestions('Gremlins movies', config, 'gemini.search', empty, search);
  await themeTitleSuggestions('Gremlins movies', { ...config, exclusionTmdbKeywords: ['gremlin'] }, 'tmdb.search', empty, search);
  assert.deepEqual(calls, []);
  assert.deepEqual(await themeTitleSuggestions('Gremlins movies', config, 'tmdb.search', empty,
    async () => { throw new Error('test provider unavailable'); }), []);
});

test('two indexed readings are independently clickable, filterable and never guessed from typos', async () => {
  const ids = async (q: string, context = config) => (await movieThemesForSearch(q, context, [{ name: 'Maries' }]))
    .map(card => card.id);
  for (const q of ['Maries movies', 'movies about maries']) {
    assert.deepEqual(await ids(q), ['aiom.theme:280112', 'aiom.theme:330497']);
  }
  const filtered = { ...config, exclusionTmdbKeywords: ['marie'] };
  assert.deepEqual(await ids('Maries movies', filtered), ['aiom.theme:330497']);
  assert.deepEqual(await ids('Maries'), []);
  assert.deepEqual(await ids('raven movies'), ['aiom.theme:900003', 'aiom.theme:900004']);
  assert.deepEqual(await ids('råven movies'), ['aiom.theme:900003']);
  assert.deepEqual(await ids('roller/skating movies'), ['aiom.theme:6234', 'aiom.theme:155720']);
  assert.deepEqual(await ids('roller skating movies'), ['aiom.theme:155720']);
  assert.deepEqual(await ids('abcdef movies'), []);
  assert.deepEqual(await ids('movieses movies'), []);
  for (const id of ['280112', '330497']) {
    const meta = await movieThemeMeta('aiom.theme:' + id, config);
    assert.equal(meta?.collection?.sources[0].genre, id);
  }
});

test('similar spellings are optional, ranked after exact keywords and never replace the movie', async () => {
  const similar = { ...config, search: { ...search, movieThemesSimilarSpellings: true } };
  const hits = Object.freeze([Object.freeze({ name: 'Knowing' })]);
  assert.deepEqual(await movieThemesForSearch('Knowing', config, hits), []);
  const suggestions = await movieThemesForSearch('Knowing', similar, hits);
  assert.deepEqual(suggestions.map(x => x.name), ['Similar spelling · Snowing Movies']);
  assert.equal(hits[0].name, 'Knowing');
  const terms: string[] = [];
  const recovered = await themeTitleSuggestions('Knowing movies', similar, 'tmdb.search', { metas: [] }, async term => {
    terms.push(term);
    return { metas: [{ name: 'Knowing' }, { name: 'Snowing' }] };
  });
  assert.deepEqual(terms, ['Knowing']);
  assert.deepEqual(recovered, [{ name: 'Knowing' }]);
  assert.deepEqual((await movieThemesForSearch('Zoombie movies', similar, [])).map(x => x.id),
    ['aiom.theme:349299', 'aiom.theme:12377']);
  const excluded = { ...similar, exclusionTmdbKeywords: ['vampire'] };
  assert.deepEqual((await movieThemesForSearch('Vampir films', excluded, [])).map(x => x.id), ['aiom.theme:338366']);
  assert.deepEqual(await movieThemesForSearch('Vampir films', { ...similar, exclusionTmdbKeywords: ['vampir'] }, []), []);
  const french = await movieThemesForSearch('Vampir films', { ...similar, language: 'fr-FR' }, []);
  assert.equal(french[1].name, 'Orthographe proche · Vampires');
  assert.equal(french[1].id, 'aiom.theme:3133');
  assert.deepEqual(await movieThemesForSearch('abcdef movies', similar, []), []);
  assert.deepEqual(await movieThemesForSearch('tt0068646', similar, []), []);
});

test('a broken optional theme cannot fail a title search', async () => {
  const movies = Object.freeze([Object.freeze({ name: 'Christmas' })]);
  const unavailable = { ...config, get exclusionTmdbKeywords(): string[] { throw new Error('test failure'); } };
  assert.equal(await movieThemeForSearch('christmas', unavailable, movies), null);
  assert.equal(movies[0].name, 'Christmas');
});
