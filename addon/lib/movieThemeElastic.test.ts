// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { elasticConnection, elasticThemes, ElasticHttpError, ElasticThemeReader, themeIndex } from './movieThemeElastic';
import { publishThemeIndex } from '../indexMovieThemes';
import { __privateTmdbKeywordIndex, keywordSnapshot } from './tmdb-keyword-index';
import { movieThemesForSearch } from './movieThemes';
import { getAllSettings, getSetting, exportSettings } from './settingsService';

const entries = [
  { id: 207317, name: 'christmas' }, { id: 338366, name: 'vampir' }, { id: 3133, name: 'vampire' },
  { id: 12, name: 'snowing' }, { id: 20, name: 'hentai' }, { id: 21, name: 'été indien' },
  { id: 22, name: 'рождественский' }, { id: 23, name: 'рождественская' },
  { id: 24, name: 'cinéma' }, { id: 25, name: 'cinéme' },
  { id: 254, name: 'france' }, { id: 26, name: 'trance' }, { id: 27, name: 'franco' },
];
const snapshot = keywordSnapshot(entries);
const config = { search: { movieThemes: true, movieThemesSimilarSpellings: true, providers: { movie: 'tmdb.search' } } };
const ids = async (q: string, settings = config) =>
  (await movieThemesForSearch(q, settings, [])).map(c => c.id);
const received: { url: string; auth: string; query: any }[] = [];
const hits = (...ids: string[]) => ({
  timed_out: false, _shards: { failed: 0 }, hits: {
    total: { value: ids.length, relation: 'eq' }, hits: ids.map(_id => ({ _id })),
  },
});
let reply: unknown = hits();
let status = 200;
let hang = false;
// A unit-level HTTP server makes timeouts, redirects and malformed replies deterministic.
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  received.push({ url: req.url, auth: req.headers.authorization, query: JSON.parse(body) });
  if (hang) return;
  if (status === 302) res.setHeader('location', '/unexpected');
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(reply));
});
const url = 'MOVIE_THEMES_ELASTICSEARCH_URL';
const key = 'MOVIE_THEMES_ELASTICSEARCH_API_KEY';
const previous = { [url]: process.env[url], [key]: process.env[key] };
let endpoint: string;

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  endpoint = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  process.env[url] = endpoint;
  process.env[key] = 'test-key';
  __privateTmdbKeywordIndex.rebuildIndex({ exportDate: '2026-01-02', entries });
});
after(async () => {
  await elasticThemes.close();
  server.closeAllConnections();
  server.close();
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

test('server endpoint rejects credential URLs, arbitrary paths and non-local plaintext', () => {
  try {
    for (const invalid of ['file:///tmp/a', 'http://example.org', 'https://user:pw@example.org',
      'https://example.org/?key=secret', 'https://example.org/_bulk']) {
      process.env[url] = invalid;
      assert.throws(() => elasticConnection());
    }
  } finally { process.env[url] = endpoint; }
});

test('the endpoint and reader key stay out of dashboard settings and exports', () => {
  assert.equal(getSetting(key), 'test-key');
  for (const settings of [getAllSettings(), exportSettings()]) {
    const data = JSON.stringify(settings);
    assert.ok(!data.includes(endpoint) && !data.includes('test-key') && !data.includes(key));
  }
});

test('feature off, bare titles, IDs and short subjects never leave local matching', async () => {
  const count = received.length;
  delete process.env[url];
  assert.deepEqual(await ids('Vampir films'), ['aiom.theme:338366', 'aiom.theme:3133']);
  process.env[url] = endpoint;
  const disabled = { search: { ...config.search, movieThemesSimilarSpellings: false } };
  assert.deepEqual(await ids('películas de navidadd', disabled), []);
  assert.deepEqual(await ids('Knowing'), ['aiom.theme:12']);
  for (const q of ['tt0123456', 'tmdb:123', 'tt0123456 movies', 'Bee Movie', 'Up films', 'films about 1984']) {
    assert.deepEqual(await ids(q), [], q);
  }
  assert.equal(received.length, count);
});

test('localized alternatives are bounded, verified and shared only before viewer restrictions', async () => {
  const before = received.length;
  reply = hits('207317');
  const q = 'películas de navidadd';
  const excluded = { ...config, exclusionTmdbKeywords: ['christmas'] };
  const [yes, no] = await Promise.all([ids(q), ids(q, excluded)]);
  assert.deepEqual(yes, ['aiom.theme:207317']);
  assert.deepEqual(no, []);
  assert.deepEqual(await ids(q, excluded), []);
  assert.equal(received.length, before + 1);
  const event = received.at(-1);
  assert.equal(event.url, '/' + themeIndex(snapshot) + '/_search?allow_partial_search_results=false');
  assert.equal(event.auth, 'ApiKey test-key');
  assert.equal(event.query.query.bool.should[2].fuzzy.translated.value, 'navidadd');
  assert.equal(event.query._source, false);
  assert.doesNotMatch(JSON.stringify(event.query), /películas|profile|christmas|test-key/i);
  assert.equal((await movieThemesForSearch(q, { ...config, language: 'es-ES' }, []))[0].name, 'Ortografía similar · Navidad');
});

test('both ends of a keyword participate in ambiguity checks', async () => {
  reply = hits('254', '26', '27');
  assert.deepEqual(await ids('France movies'), ['aiom.theme:254']);
  const clauses = received.at(-1).query.query.bool.should;
  assert.equal(clauses[0].fuzzy.spelling.value, 'france');
  assert.equal(clauses[1].fuzzy.reversed.value, 'ecnarf');
});

test('Unicode edits are rechecked locally, including swapped letters and ties', async () => {
  reply = hits('22');
  for (const term of ['рождественскийй', 'рождественски', 'рождествеснкий', 'рождественскый']) {
    assert.deepEqual(await ids(term + ' movies'), ['aiom.theme:22'], term);
  }
  assert.deepEqual(await ids('другое movies'), []);
  reply = hits('24', '25');
  assert.deepEqual(await ids('cinémo movies'), []);
  reply = hits('21');
  assert.deepEqual(await ids('été indiem films'), ['aiom.theme:21']);
  assert.deepEqual(await ids('ata indien films'), []);
  assert.deepEqual(await ids('indien films'), []);
});

test('foreign IDs, adult tags and unrelated hits cannot escape the local policy', async () => {
  reply = hits('999999999');
  assert.deepEqual(await ids('películas de naviidad'), []);
  reply = hits('20');
  assert.deepEqual(await ids('hentaï films'), []);
  reply = hits('207317');
  assert.deepEqual(await ids('films sur aventure'), []);
  const before = received.length;
  const excluded = { ...config, exclusionTmdbKeywords: ['vampir'] };
  assert.deepEqual(await ids('Vampir films', excluded), []);
  assert.equal(received.length, before);
});

test('malformed, partial, excessive and duplicate in-flight replies are bounded', async () => {
  for (const response of [
    {}, hits('not-an-id'), { ...hits('20'), timed_out: true }, { ...hits('20'), _shards: { failed: 1 } },
    hits(...Array.from({ length: 17 }, (_, i) => String(i + 1))),
    { ...hits('20'), hits: { total: { value: 3, relation: 'gte' }, hits: [{ _id: '20' }] } },
  ]) {
    const reader = new ElasticThemeReader();
    try {
      reply = response;
      assert.deepEqual(await reader.candidates('subject', false), []);
    } finally { await reader.close(); }
  }
});

test('timeouts, unavailable indexes, redirects, authorization and overload fall back with a cool-down', async () => {
  for (const code of [302, 401, 404, 429, 503, 200]) {
    const before = received.length;
    const reader = new ElasticThemeReader();
    status = code;
    hang = code === 200;
    try {
      const start = Date.now();
      assert.deepEqual(await reader.candidates('subject', false), []);
      assert.ok(Date.now() - start < 1500);
      assert.deepEqual(await reader.candidates('another', false), []);
      assert.equal(received.length, before + 1);
    } finally { hang = false; status = 200; await reader.close(); }
  }
  status = 503;
  try {
    assert.deepEqual(await ids('Vampir films'), ['aiom.theme:338366', 'aiom.theme:3133']);
  } finally { status = 200; }
});

test('bulk failures and mismatched counts never publish a partially built generation', async () => {
  for (const mode of ['bulk', 'count', 'search', 'success', 'reused']) {
    const paths: string[] = [];
    let indexed = false;
    const client = {
      close: async () => {},
      async send(path: string, method: string, body?: any) {
        paths.push(path);
        if (path.endsWith('/_count')) {
          if (!indexed && mode !== 'reused') throw new ElasticHttpError(404);
          return { _shards: { failed: 0 }, count: mode === 'count' ? 1 : entries.length };
        }
        if (path.includes('/_bulk')) {
          const lines = body.trim().split('\n').map((line: string) => JSON.parse(line));
          assert.equal(lines.length, 2 * entries.length);
          assert.equal(lines[0].index._id, '207317');
          assert.ok(lines[1].translated.includes('navidad'));
          assert.deepEqual(Object.keys(lines[1]).sort(), ['reversed', 'spelling', 'translated']);
          indexed = true;
          return { errors: mode === 'bulk' };
        }
        if (path.endsWith('/_refresh')) return { _shards: { failed: 0 } };
        if (path.includes('/_search')) return mode === 'search' ? hits() : hits('207317');
        assert.equal(method, 'PUT');
        return { acknowledged: true };
      },
    };
    if (mode === 'bulk' || mode === 'count' || mode === 'search') await assert.rejects(publishThemeIndex(entries, client));
    else assert.equal((await publishThemeIndex(entries, client)).reused, mode === 'reused');
    assert.equal(paths.some(p => p.includes('/_alias/')), mode === 'success');
    if (mode === 'reused') assert.equal(paths.length, 2);
  }
  assert.notEqual(snapshot, keywordSnapshot(entries.slice(1)));
  assert.notEqual(snapshot, keywordSnapshot(entries.map(e => ({ ...e, name: e.name + '!' }))));
});
