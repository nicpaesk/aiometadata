// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE

/** Only IDs establish identity. Keep TMDB's search fields for light hydration and artwork. */
export interface MovieMatch {
  imdbId?: string;
  tmdbId?: number;
  media?: Record<string, any>;
  omitted?: boolean;
}

/** Snapshot kept with the private cursor, never accepted from query parameters. */
export interface HybridRanking {
  first: MovieMatch[];
  missedTmdb?: boolean;
}

const PAGE_SIZE = 20;
const RRF_K = 60;

/** IMDb autocomplete has no second page. Fuse it once with TMDB page one. */
export function fuseMovies(imdb: MovieMatch[], tmdb: MovieMatch[]): MovieMatch[] {
  type Ranked = { movie: MovieMatch; ranks: number[] };
  const ranked: Ranked[] = [];
  const byImdb = new Map<string, Ranked>();
  const byTmdb = new Map<number, Ranked>();
  for (const [source, matches] of [imdb, tmdb].entries()) {
    matches.forEach((match, index) => {
      if (!match.imdbId && !match.tmdbId) return;
      let entry = byImdb.get(match.imdbId) || byTmdb.get(match.tmdbId);
      if (!entry) {
        entry = { movie: { ...match }, ranks: [] };
        ranked.push(entry);
      }
      // A repeated suggestion contributes once, at its best rank.
      entry.ranks[source] ??= index + 1;
      entry.movie.imdbId ||= match.imdbId;
      entry.movie.tmdbId ||= match.tmdbId;
      entry.movie.media ||= match.media;
      if (entry.movie.imdbId) byImdb.set(entry.movie.imdbId, entry);
      if (entry.movie.tmdbId) byTmdb.set(entry.movie.tmdbId, entry);
    });
  }
  const score = (entry: Ranked) => entry.ranks.reduce((sum, rank) => sum + 1 / (RRF_K + rank), 0);
  // Stable sort breaks ties by first appearance (IMDb, then TMDB), never network timing.
  return ranked.sort((a, b) => score(b) - score(a)).map(entry => entry.movie);
}

/** Reconcile the original provider lists before ranking. A missing Find result
 * can still be resolved by details. A contradictory result must lose its vote,
 * without discarding the independent TMDB hit, if any. Include filtered movies
 * in this map so that their IMDb aliases cannot re-enter through Cinemeta. */
export function verifiedMovieRanking(
  suggestions: MovieMatch[], titles: MovieMatch[], verified: Map<number, string>,
): MovieMatch[] {
  const tmdbFor = new Map<string, number>();
  // Follow provider order, independent of which details request finished first.
  for (const { tmdbId } of [...titles, ...suggestions]) {
    const imdbId = verified.get(tmdbId);
    if (imdbId && !tmdbFor.has(imdbId)) tmdbFor.set(imdbId, tmdbId);
  }
  const matches = suggestions.map(({ imdbId, tmdbId }) => {
    const confirmed = verified.get(tmdbId);
    return { imdbId, tmdbId: tmdbFor.get(imdbId) ?? (confirmed && confirmed !== imdbId ? undefined : tmdbId) };
  });
  return fuseMovies(matches, titles.map(row => ({ ...row, imdbId: verified.get(row.tmdbId) || row.imdbId })));
}

/** Store only identifiers for already-served movies and the few fields
 * needed to hydrate displaced rows with the same artwork languages. */
export function snapshotRanking(first: MovieMatch[], missedTmdb = false): HybridRanking {
  return {
    first: first.map(({ imdbId, tmdbId, media, omitted }, index) => ({
      imdbId, tmdbId, ...(omitted ? { omitted } : {}),
      ...(media && index >= PAGE_SIZE ? { media: {
        adult: media.adult, original_language: media.original_language, popularity: media.popularity,
      } } : {}),
    })),
    ...(missedTmdb ? { missedTmdb } : {}),
  };
}

/**
 * Skip counts 20-result pages. Carry any titles displaced by autocomplete into
 * the next window, without fetching or hydrating every page before a deep skip.
 * TMDB's own order is unchanged after page one. A boosted IMDb result can also
 * turn up on a later TMDB page and must not be shown again.
 */
export async function hybridPage(
  page: number, first: MovieMatch[], tmdbPage: (page: number) => Promise<MovieMatch[]>,
): Promise<MovieMatch[]> {
  if (page === 1) return first.slice(0, PAGE_SIZE);
  const overflow = Math.max(0, first.length - PAGE_SIZE);
  const cut = PAGE_SIZE - overflow;
  const [previous, current] = await Promise.all([
    page > 2 && overflow ? tmdbPage(page - 1) : [],
    tmdbPage(page),
  ]);
  const seenImdb = new Set(first.map(row => row.imdbId).filter(Boolean));
  const seenTmdb = new Set(first.map(row => row.tmdbId).filter(Boolean));
  const rows = [...previous.slice(cut), ...current.slice(0, cut)].filter(row => {
    if (seenImdb.has(row.imdbId) || seenTmdb.has(row.tmdbId)) return false;
    if (row.imdbId) seenImdb.add(row.imdbId);
    if (row.tmdbId) seenTmdb.add(row.tmdbId);
    return true;
  });
  return page === 2 ? [...first.slice(PAGE_SIZE), ...rows] : rows;
}

/** Bare numbers can be titles (e.g. 1917). TMDB IDs require their prefix. */
export function directMovieId(query: string): string | null {
  const id = query.trim().toLowerCase().replace(/^imdb:(?=tt)/, '');
  return /^(tt\d{7,8}|tmdb:[1-9]\d*)$/.test(id) ? id : null;
}

/** Project an IMDb-only Cinemeta response to search fields. In particular,
 * never forward a provider's video lists, links or behavior hints as a card. */
export function imdbMovieCard(imdbId: string, meta: any, includeAdult: boolean) {
  if (meta?.id !== imdbId || meta.type !== 'movie' || !meta.name) return null;
  const genres = Array.isArray(meta.genres) ? meta.genres : [];
  if (!includeAdult && (meta.adult || meta.isAdult || genres.some((genre: string) => /^adult$/i.test(genre)))) return null;
  const { name, poster, background, logo, year, releaseInfo, released, description, runtime, certification, imdbRating } = meta;
  return { id: imdbId, imdb_id: imdbId, type: 'movie', name, genres, poster, background, logo, year,
    releaseInfo, released, description, runtime, certification, imdbRating };
}

/** Details fetched in verified-only mode have not been enriched by title.
 * Missing IDs are normal on TMDB-exclusive films. Keep a provider lookup's
 * known mapping, but never invent an ID from the movie name or year. */
export function hybridMovieIds(details: any, matchedImdbId?: string) {
  const imdbId = [details.external_ids?.imdb_id, details.imdb_id, matchedImdbId]
    .find(id => typeof id === 'string' && /^tt\d{7,8}$/.test(id));
  return { tmdbId: details.id, imdbId, tvdbId: details.external_ids?.tvdb_id };
}

/** A missing card is not enough to justify a retry. The ordinary hydration
 * path deliberately drops adult, unreleased and otherwise filtered movies. */
export function needsImdbFallback(row: MovieMatch, failedDetails: Set<number>, config: any): boolean {
  if (!row.imdbId || (row.tmdbId && !failedDetails.has(row.tmdbId))) return false;
  if (!config.includeAdult && row.media?.adult) return false;
  // Cinemeta cannot establish digital availability or TMDB exclusion keywords.
  return !config.hideUnreleasedDigitalSearch && !config.exclusionTmdbKeywords?.length;
}
