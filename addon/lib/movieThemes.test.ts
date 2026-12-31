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
      { id: 12345, name: 'sword & sorcery' },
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
  assert.equal((await movieThemeForQuery('sword and sorcery', config))?.id, 'aiom.theme:12345');
  for (const q of ['', 'movies', 'unrelated movies', 'tt0068646', 'tmdb:238']) {
    assert.equal(await movieThemeForQuery(q, config), null);
  }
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
