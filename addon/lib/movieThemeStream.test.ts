// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { Agent, fetch as request, type RequestInit } from 'undici';
import { movieThemesForSearch } from './movieThemes';
import { movieThemeStream } from './movieThemeStream';
import { __privateTmdbKeywordIndex } from './tmdb-keyword-index';
import { elasticThemes } from './movieThemeElastic';
const { stripReleaseAvailabilityForResponse } = require('../utils/releaseAvailability');

const dispatcher = new Agent();
const fetch = (path: string, opts?: RequestInit) => request(path, { ...opts, dispatcher });
const accept = 'application/x-ndjson, application/json';
const titles = [{ id: 'tt0000001', name: 'Vampir', type: 'movie', _releaseAvailability: {}, app_extras: { releaseDates: [] } }];
const app = express();
app.get('/catalog/:id', async (req, res) => {
  const config = {
    search: { movieThemes: true, movieThemesSimilarSpellings: !req.query.off },
    exclusionTmdbKeywords: req.query.exclude ? [req.query.exclude] : [],
  };
  const page = req.query.empty ? [] : titles;
  const stream = movieThemeStream(req, res, page, stripReleaseAvailabilityForResponse);
  const cards = await movieThemesForSearch(String(req.query.term || 'Vampir movies'), config, page, stream?.preview);
  if (!stream?.finish(cards)) {
    res.json(stripReleaseAvailabilityForResponse({ metas: [...structuredClone(page), ...cards] }));
  }
});

const url = 'MOVIE_THEMES_ELASTICSEARCH_URL';
const previous = process.env[url];
let base: string;
let server: ReturnType<typeof app.listen>;

before(async () => {
  process.env[url] = 'http://127.0.0.1:9200';
  __privateTmdbKeywordIndex.rebuildIndex({
    exportDate: '2026-01-02',
    entries: [{ id: 338366, name: 'vampir' }, { id: 3133, name: 'vampire' }],
  });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/catalog/';
});
after(async () => {
  await dispatcher.close();
  if (previous === undefined) delete process.env[url];
  else process.env[url] = previous;
  server.closeAllConnections();
  server.close();
});

test('the local snapshot is readable before an optional lookup resolves, with the same final page as JSON', { timeout: 5000 }, async t => {
  const gate = Promise.withResolvers<number[]>();
  const lookup = t.mock.method(elasticThemes, 'candidates', () => gate.promise);
  const response = await fetch(base + 'search.movie', { headers: { accept } });
  assert.match(response.headers.get('content-type'), /application\/x-ndjson/);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.match(response.headers.get('vary'), /Accept/);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const first = JSON.parse((await reader.read()).value);
  assert.equal(first.done, false);
  assert.deepEqual(first.metas.map(m => m.id), ['tt0000001', 'aiom.theme:338366']);
  assert.deepEqual(first.metas[0], { id: 'tt0000001', name: 'Vampir', type: 'movie' });
  assert.ok(titles[0]._releaseAvailability && titles[0].app_extras.releaseDates);
  assert.equal(lookup.mock.callCount(), 1);
  gate.resolve([338366, 3133]);
  const final = JSON.parse((await reader.read()).value);
  assert.equal(final.done, true);
  assert.equal((await reader.read()).done, true);
  assert.deepEqual(final.metas.slice(0, 2), first.metas);
  assert.equal(final.metas[2].id, 'aiom.theme:3133');
  assert.equal(lookup.mock.callCount(), 1);
  const normal = await fetch(base + 'search.movie');
  assert.deepEqual(await normal.json(), { metas: final.metas });
});

test('wildcards, legacy catalogs, bare titles and blocked primary themes never produce partial frames', async t => {
  t.mock.method(elasticThemes, 'candidates', async () => [338366, 3133]);
  for (const [path, header] of [
    ['search.movie', '*/*'],
    ['search.movie', 'application/json'],
    ['search.movie', 'application/json, application/x-ndjson;q=0'],
    ['search.series', accept],
    ['search.movie?term=Vampir', accept],
    ['search.movie?off=1', accept],
    ['search.movie?empty=1&term=Unknown%20movies', accept],
    ['search.movie?exclude=vampir', accept],
  ]) {
    const response = await fetch(base + path, { headers: { accept: header } });
    assert.match(response.headers.get('content-type'), /application\/json/, path);
    const page = await response.json();
    assert.equal(page.done, undefined);
    if (path.includes('exclude')) assert.equal(page.metas.length, 1);
  }
});

test('a late alternative must pass the same viewer policy as a local match', async t => {
  t.mock.method(elasticThemes, 'candidates', async () => [338366, 3133]);
  const response = await fetch(base + 'search.movie?exclude=vampire', { headers: { accept } });
  const [first, final] = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(first.done, false);
  assert.equal(final.done, true);
  assert.deepEqual(final.metas, first.metas);
  assert.deepEqual(final.metas.map(m => m.id), ['tt0000001', 'aiom.theme:338366']);
});
