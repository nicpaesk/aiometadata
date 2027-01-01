// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { isAdultTmdbItem, isAdultThemeMovie } from '../utils/adultContent';
import { fillFilteredPage } from './catalogPagination';
import { __privateTmdbKeywordIndex } from './tmdb-keyword-index';
import { movieThemeCatalog, movieThemeForQuery, movieThemeMeta, movieThemesEnabled, THEME_CATALOG } from './movieThemes';
import { searchManifestSettings } from '../../configure/src/lib/searchManifest';
import type { AppConfig } from '../../configure/src/contexts/config';
const { applyCatalogFilters, catalogFiltersActive } = require('../utils/catalogFilters');

const search = { movieThemes: true, providers: { movie: 'tvdb.search' } };
const config = { search, apiKeys: { tmdb: 'fixture' } };

before(() => {
  __privateTmdbKeywordIndex.rebuildIndex({
    exportDate: '2026-01-02',
    entries: [
      { id: 1, name: 'erotic film' }, { id: 2, name: 'hentai' }, { id: 3, name: 'porn films' },
      { id: 4, name: 'christmas' }, { id: 5, name: 'santa claus' }, { id: 6, name: 'adult movie' },
    ],
  });
});

test('only advertise themes when Discover has a key, including for non-TMDB title searches', t => {
  t.mock.property(process, 'env', { TMDB_API_KEY: '', TMDB_API: '', BUILT_IN_TMDB_API_KEY: '' });
  assert.equal(movieThemesEnabled({ search }, {}), false);
  assert.equal(movieThemesEnabled({ search, apiKeys: { tmdb: '  ' } }, {}), false);
  assert.equal(movieThemesEnabled(config, {}), true);
  for (const source of ['TMDB_API_KEY', 'TMDB_API', 'BUILT_IN_TMDB_API_KEY']) {
    process.env[source] = 'fixture';
    assert.equal(movieThemesEnabled({ search }, {}), true, source);
    delete process.env[source];
  }
});

test('the reinstall prompt reflects tag and engine visibility, without tracking credentials or private options', () => {
  const enabled = { ...search, tags: { movie: ['Family'] }, engineEnabled: { 'tmdb.search': false } };
  const fingerprint = (next: object, key = 'fixture', builtIn = false) => JSON.stringify(
    searchManifestSettings({ search: next, apiKeys: { tmdb: key } } as AppConfig, builtIn)
  );
  const baseline = fingerprint(enabled);
  assert.ok(!baseline.includes('fixture'));
  assert.equal(fingerprint(enabled, 'rotated'), baseline);
  assert.equal(fingerprint(enabled, '', true), baseline);
  assert.notEqual(fingerprint(enabled, ''), baseline);
  assert.notEqual(fingerprint({ ...enabled, movieThemes: false }), baseline);
  assert.notEqual(fingerprint({ ...enabled, providers: { movie: 'tmdb.search' } }), baseline);
  assert.equal(fingerprint({ ...enabled, providers: { movie: 'trakt.search' } }), baseline);
  assert.notEqual(fingerprint({ ...enabled, tags: { movie: ['other'] } }), baseline);
  assert.notEqual(fingerprint({ ...enabled, tags: { series: ['Family'] } }), baseline);
  assert.equal(fingerprint({ ...enabled, tags: { movie: ['family'] } }), baseline);
  assert.equal(fingerprint({ ...enabled, movieThemesIncludeWatched: true, movieThemesRelatedKeywords: true }), baseline);
});

test('the adult opt-in gates previews, existing IDs and direct source reads', async () => {
  const open = { ...config, includeAdult: true };
  for (const query of ['erotic film', 'hentai movies', 'porn films', 'adult movie']) {
    const preview = await movieThemeForQuery(query, open);
    assert.ok(preview, query);
    const meta = await movieThemeMeta(preview.id, open);
    const genre = meta.collection.sources[0].genre;
    assert.equal((await movieThemeCatalog(genre, open)).metadata.discover.params.with_keywords, genre);
    for (const restricted of [config, { ...config, includeAdult: false }]) {
      assert.equal(await movieThemeForQuery(query, restricted), null);
      assert.equal(await movieThemeMeta(preview.id, restricted), null);
      assert.equal(await movieThemeCatalog(genre, restricted), null);
    }
  }
  assert.ok(await movieThemeForQuery('christmas', config));
});

test('raw TMDB details and cached movies follow the same policy even with watched films included', async () => {
  const hidden = [
    { adult: true }, { isAdult: true }, { keywords: ['Erotic Film'] },
    { keywords: { keywords: [{ name: 'hentai' }] } }, { keywords: { results: [{ name: 'soft porn' }] } },
    { keywords: ['pinku-eiga'] },
  ];
  assert.ok(hidden.every(isAdultTmdbItem));
  const themeOnly = [{ keywords: ['pinku eiga'] }, { genres: ['Adult'] }, { keywords: ['adult movie'] }];
  assert.ok(themeOnly.every(isAdultThemeMovie));
  assert.ok(!themeOnly.some(isAdultTmdbItem));
  const safe = { keywords: ['christmas', 'adult education'] };
  const movies = [...hidden, ...themeOnly, safe];
  const tracked = {
    ...config, search: { ...search, movieThemesIncludeWatched: true, movieThemesRelatedKeywords: true },
    apiKeys: { ...config.apiKeys, mdblist: 'fixture' }, hideWatchedMdblist: true,
  };
  const options = { cleanId: THEME_CATALOG, type: 'movie', config: tracked, catalogConfig: await movieThemeCatalog('4', tracked) };
  assert.equal(options.catalogConfig.metadata.discover.params.with_keywords, '4|5');
  assert.equal(catalogFiltersActive(options), true);
  assert.deepEqual(await applyCatalogFilters(movies, options), [safe]);
  const open = { ...tracked, includeAdult: true };
  const openOptions = { ...options, config: open, catalogConfig: await movieThemeCatalog('4', open) };
  assert.equal(catalogFiltersActive(openOptions), false);
  assert.deepEqual(await applyCatalogFilters(movies, openOptions), movies);
  assert.deepEqual(await applyCatalogFilters(movies, options), [safe]);
});

test('a fully filtered page advances and partial pages resume without repeated movies', async () => {
  const options = { cleanId: THEME_CATALOG, type: 'movie', config, catalogConfig: await movieThemeCatalog('4', config) };
  const rows = Array.from({ length: 58 }, (_, id) => ({ id, keywords: [id < 21 ? 'erotic film' : 'christmas'] }));
  const read = (startPage: number, startOffset = 0) => fillFilteredPage({
    startPage, startOffset, pageSize: 20,
    fetchPage: async page => rows.slice((page - 1) * 20, page * 20),
    filter: metas => applyCatalogFilters(metas, options),
  });
  const first = await read(1);
  assert.deepEqual([first.nextPage, first.nextOffset], [3, 1]);
  const rest = await read(first.nextPage, first.nextOffset);
  assert.equal(first.metas.length, 20);
  assert.equal(rest.metas.length, 17);
  assert.deepEqual([...first.metas, ...rest.metas], rows.slice(21));
  assert.deepEqual((await read(rest.nextPage, rest.nextOffset)).metas, []);
});
