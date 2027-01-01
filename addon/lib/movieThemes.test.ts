// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { __privateTmdbKeywordIndex } from './tmdb-keyword-index';
import { movieThemeCatalog, movieThemeForQuery, movieThemeMeta, movieThemesEnabled, movieThemeSource } from './movieThemes';
const { applyCatalogFilters, catalogFiltersActive } = require('../utils/catalogFilters');

const search = { movieThemes: true, providers: { movie: 'tmdb.search' } };
const config = { search };

before(() => {
  __privateTmdbKeywordIndex.rebuildIndex({
    exportDate: '2026-01-02',
    entries: [
      { id: 207317, name: 'christmas' },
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
      { id: 382751, name: '1917' },
      { id: 367292, name: 'movies' },
      { id: 344624, name: 'films' },
      // Two equally plausible single-letter insertions for a synthetic typo.
      { id: 900001, name: 'abxcdef' },
      { id: 900002, name: 'abcxdef' },
    ],
  });
});

test('only available with an enabled, visible movie search and a meta resource', () => {
  assert.equal(movieThemesEnabled({}, {}), false);
  assert.equal(movieThemesEnabled(config, {}), true);
  assert.equal(movieThemesEnabled({ ...config, catalogModeOnly: true }, {}), false);
  assert.equal(movieThemesEnabled({ search: { ...search, enabled: false } }, {}), false);
  assert.equal(movieThemesEnabled({ search: { ...search, engineEnabled: { 'tmdb.search': false } } }, {}), false);
  const tagged = { search: { ...search, tags: { movie: ['family'] } } };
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
    ...card, collection: { sources: [{ type: 'movie', catalogId: source.id, genre: '207317' }] },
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
  for (const genre of ['', 'None', '0', '-1', '12345,4379', '999', '4379&include_adult=true']) {
    assert.equal(await movieThemeMeta('aiom.theme:' + genre, config), null);
    assert.equal(await movieThemeCatalog(genre, config), null);
  }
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
  const tracked = { search, apiKeys: { traktTokenId: 'test' }, hideWatchedTrakt: true, catalogs: [] };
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
