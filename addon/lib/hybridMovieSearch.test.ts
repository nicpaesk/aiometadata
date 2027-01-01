// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  directMovieId, fuseMovies, hybridMovieIds, hybridPage, imdbMovieCard, needsImdbFallback,
  snapshotRanking, verifiedMovieRanking, type MovieMatch,
} from './hybridMovieSearch';

const tmdb = (tmdbId: number) => ({ tmdbId, media: { title: 'Dune' } });
const suggestions = [
  { imdbId: 'tt0087182', tmdbId: 841 },
  { imdbId: 'tt1160419', tmdbId: 438631 },
];

test('direct movie lookups distinguish provider IDs from numeric or partial titles', () => {
  assert.equal(directMovieId(' TT0068646 '), 'tt0068646');
  assert.equal(directMovieId('imdb:tt12345678'), 'tt12345678');
  assert.equal(directMovieId('TmDb:238'), 'tmdb:238');
  for (const title of ['1917', 'tt0068646 sequel', 'tmdb:a', 'it']) {
    assert.equal(directMovieId(title), null);
  }
});

test('same-title remakes survive, a verified match outranks either provider alone', () => {
  const ranks = fuseMovies(suggestions, [tmdb(77), tmdb(438631)]);
  assert.deepEqual(ranks.map(r => r.tmdbId), [438631, 841, 77]);
  assert.equal(ranks[0].imdbId, 'tt1160419');
  assert.equal(ranks[0].media.title, 'Dune');
});

test('duplicate provider rows never vote twice and ties respect source order', () => {
  const [a, b] = suggestions;
  const titles = [tmdb(55), tmdb(55), tmdb(b.tmdbId)];
  const order = fuseMovies([a, b, a], titles).map(r => r.tmdbId);
  assert.deepEqual(order, [438631, 841, 55]);
  assert.deepEqual(fuseMovies([a, b, a], titles).map(r => r.tmdbId), order);
});

test('a shared IMDb ID merges while unmatched provider IDs survive', () => {
  const [a, b] = suggestions;
  const ranks = fuseMovies([{ imdbId: a.imdbId }, { imdbId: b.imdbId }], [a, tmdb(999)]);
  assert.deepEqual(ranks.map(r => r.tmdbId), [a.tmdbId, undefined, 999]);
  assert.equal(ranks[1].imdbId, b.imdbId);
});

test('a single responding provider keeps its own ranking', () => {
  const ids = (rows: MovieMatch[]) => rows.map(row => row.tmdbId);
  assert.deepEqual(ids(fuseMovies([], suggestions)), ids(suggestions));
  assert.deepEqual(ids(fuseMovies(suggestions, [])), ids(suggestions));
  assert.deepEqual(fuseMovies([], []), []);
});

test('later windows retain displaced movies and suppress earlier suggestions', async () => {
  const titles = Array.from({ length: 60 }, (_, i) => tmdb(i + 1));
  const read = async (page: number) => titles.slice((page - 1) * 20, page * 20);
  const first = fuseMovies([...suggestions, { tmdbId: 28 }, { tmdbId: 50 }], await read(1));
  const page = (n: number) => hybridPage(n, first, read);
  const pages = await Promise.all([page(1), page(2), page(3), page(4), page(5)]);
  const ids = pages.flat().map(row => row.tmdbId);
  assert.equal(pages[0].length, 20);
  assert.equal(pages[4].length, 0);
  assert.deepEqual(await page(2), pages[1]);
  assert.deepEqual(ids.filter(id => id <= 60 && id !== 28 && id !== 50),
    titles.map(row => row.tmdbId).filter(id => id !== 28 && id !== 50));
  assert.equal(ids.length, 62);
  assert.equal(new Set(ids).size, ids.length);
});

test('deep skip needs at most two adjacent raw pages and never hydrates earlier rows', async () => {
  const first = fuseMovies(suggestions, Array.from({ length: 20 }, (_, i) => tmdb(i + 1)));
  const reads: number[] = [];
  const page = await hybridPage(100, first, async n => {
    reads.push(n);
    return Array.from({ length: 20 }, (_, i) => tmdb((n - 1) * 20 + i + 1));
  });
  assert.deepEqual(reads, [99, 100]);
  assert.equal(page.length, 20);
  assert.equal(page[0].tmdbId, 1979);
  assert.equal(page[19].tmdbId, 1998);
});

test('IMDb-only fallback uses a matching movie, respects adult settings and omits unrelated payloads', () => {
  const id = 'tt1234567';
  const meta = { id, type: 'movie', name: 'Only on IMDb', genres: ['Drama'], links: ['ignored'] };
  const card = imdbMovieCard(id, meta, false);
  assert.equal(card.id, id);
  assert.equal(card.name, meta.name);
  assert.ok(!('links' in card));
  assert.equal(imdbMovieCard(id, { ...meta, type: 'series' }, false), null);
  assert.equal(imdbMovieCard('tt1111111', meta, false), null);
  assert.equal(imdbMovieCard(id, { ...meta, adult: true }, false), null);
  assert.equal(imdbMovieCard(id, { ...meta, genres: ['Adult'] }, false), null);
  assert.ok(imdbMovieCard(id, { ...meta, adult: true }, true));
});

test('same-year titles retain distinct identities and explicit provider IDs take precedence', () => {
  const film = { title: 'The Return', release_date: '2021-11-05' };
  const shared = hybridMovieIds({ ...film, id: 501, external_ids: { imdb_id: 'tt1234567' } }, 'tt1234568');
  const exclusive = hybridMovieIds({ ...film, id: 502, imdb_id: null });
  assert.equal(shared.imdbId, 'tt1234567');
  assert.equal(exclusive.imdbId, undefined);
  assert.equal(hybridMovieIds({ id: 503, imdb_id: 'tt?' }).imdbId, undefined);
  const hits = fuseMovies([{ imdbId: 'tt1234567' }], [shared, exclusive]);
  assert.deepEqual(hits.map(item => item.tmdbId), [501, 502]);
});

test('retry an unavailable mapped movie by IMDb ID, never an intentionally omitted result', () => {
  const [unavailable, filtered] = suggestions;
  const failed = new Set([unavailable.tmdbId]);
  assert.equal(needsImdbFallback(unavailable, failed, {}), true);
  assert.equal(needsImdbFallback(filtered, failed, {}), false);
  assert.equal(needsImdbFallback({ tmdbId: unavailable.tmdbId }, failed, {}), false);
  assert.equal(needsImdbFallback({ imdbId: 'tt1234567' }, failed, {}), true);
});

test('fallback cannot bypass known adult, digital release or TMDB keyword exclusions', () => {
  const [movie] = suggestions;
  const failed = new Set([movie.tmdbId]);
  const adult = { ...movie, media: { adult: true } };
  assert.equal(needsImdbFallback(adult, failed, {}), false);
  assert.equal(needsImdbFallback(adult, failed, { includeAdult: true }), true);
  assert.equal(needsImdbFallback(movie, failed, { hideUnreleasedDigitalSearch: true }), false);
  assert.equal(needsImdbFallback(movie, failed, { exclusionTmdbKeywords: ['war'] }), false);
});

test('a late detail match prevents a rejected title from returning by IMDb alias', () => {
  const [movie] = suggestions;
  const matches = verifiedMovieRanking([{ imdbId: movie.imdbId }], [tmdb(movie.tmdbId)],
    new Map([[movie.tmdbId, movie.imdbId]]));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].tmdbId, movie.tmdbId);
  assert.equal(needsImdbFallback(matches[0], new Set(), {}), false);
  assert.equal(needsImdbFallback({ imdbId: movie.imdbId }, new Set(), { exclusionTmdbKeywords: ['war'] }), false);
});

test('conflicting mappings cannot change a direct IMDb identity or give a different title an extra vote', () => {
  const [a, b] = suggestions;
  const verified = new Map([[a.tmdbId, b.imdbId]]);
  const [direct] = verifiedMovieRanking([a], [], verified);
  assert.equal(direct.imdbId, a.imdbId);
  assert.equal(direct.tmdbId, undefined);
  const hits = verifiedMovieRanking([a], [tmdb(77), tmdb(a.tmdbId)], verified);
  assert.deepEqual(hits.map(hit => hit.tmdbId), [undefined, 77, a.tmdbId]);
  assert.equal(hits[2].imdbId, b.imdbId);
});

test('resolved details can replace a stale mapping with the correct TMDB movie', () => {
  const [a, b] = suggestions;
  const verified = new Map([[a.tmdbId, b.imdbId], [b.tmdbId, a.imdbId]]);
  const hits = verifiedMovieRanking([a], [tmdb(a.tmdbId), tmdb(b.tmdbId)], verified);
  assert.deepEqual(hits.map(hit => hit.tmdbId), [b.tmdbId, a.tmdbId]);
});

test('saved order survives a provider changing availability and preserves displaced entries on replay', async () => {
  const read = async (n: number) => Array.from({ length: 20 }, (_, i) => tmdb((n - 1) * 20 + i + 1));
  for (const imdb of [[], suggestions]) {
    const first = fuseMovies(imdb, await read(1));
    const ranking = JSON.parse(JSON.stringify(snapshotRanking(first)));
    const next = await hybridPage(2, ranking.first, read);
    assert.deepEqual(next, await hybridPage(2, ranking.first, read));
    assert.equal(next[0].tmdbId, 21 - imdb.length);
    const ids = [...await hybridPage(1, first, read), ...next].map(row => row.tmdbId);
    assert.equal(new Set(ids).size, 40);
    assert.ok(ids.includes(20));
    assert.equal(ranking.first[0].media, undefined);
  }
});

test('a failed later raw page cannot silently consume displaced titles', async () => {
  const first = fuseMovies(suggestions, Array.from({ length: 20 }, (_, i) => tmdb(i + 1)));
  await assert.rejects(hybridPage(2, first, async () => { throw new Error('unavailable'); }), /unavailable/);
  const recovered = await hybridPage(2, first, async () => [tmdb(21)]);
  assert.deepEqual(recovered.map(row => row.tmdbId), [19, 20, 21]);
});
