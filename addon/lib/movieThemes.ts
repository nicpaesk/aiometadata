// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { tmdbCertificationFilter } from '../utils/ageRating';
import { excludesAdult, isAdultTmdbKeyword } from '../utils/adultContent';
import { keywordMatcher } from '../utils/keywordPatterns';
import { filterMetasByRegex } from '../utils/regexFilter';
import { searchCarriesTag, type TagScope } from './collectionBuilder/tagScope';
import { keywordSpelling, normalizeTmdbKeywordName, resolveTmdbKeywordById, tmdbKeywordLookup, type ResolvedTmdbKeyword } from './tmdb-keyword-index';
import { similarSpellingLabel, themeLocale, translatedThemeTitle } from './movieThemeLanguages';
import { originalThemeSubject, matchesThemeSubject, resolveMovieThemes, similarMovieTheme, movieThemeSpellingSuggestion, type TitleHit } from './movieThemeQuery';
import { hasTmdbKey } from './tmdbAccess';
import type { UserConfig } from '../types';
const { contentFilterPrint } = require('../utils/catalogFilters');

export const THEME_PREFIX = 'aiom.theme:';
export const THEME_CATALOG = 'aiom.themes';

export function movieThemesEnabled(config: UserConfig, scope: TagScope): boolean {
  const search = config.search;
  return search?.movieThemes === true && !config.catalogModeOnly && search.enabled !== false
    && search.engineEnabled?.[search.providers?.movie] !== false
    && searchCarriesTag(scope, search.tags, 'movie') && hasTmdbKey(config);
}

// Required, without options, so only a collection source can supply a keyword.
export function movieThemeSource() {
  return {
    id: THEME_CATALOG, type: 'movie', name: 'Movie Themes', showInHome: false,
    extra: [{ name: 'genre', isRequired: true }, { name: 'skip' }],
  };
}

function allowed(keyword: ResolvedTmdbKeyword | null, config: UserConfig) {
  const excluded = Array.isArray(config.exclusionTmdbKeywords) ? config.exclusionTmdbKeywords : [];
  if (!keyword || keywordMatcher(excluded).matches(keyword.label)) return null;
  if (excludesAdult(config) && isAdultTmdbKeyword(keyword.label)) return null;
  if (config.exclusionKeywords || config.regexExclusionFilter) {
    // Apply exclusions to both the default and the viewer-facing name.
    const previews = [themeCard(keyword, false), themeCard(keyword, false, config.language)]
      .map(card => ({ ...card, originalTitle: keyword.label }));
    if (filterMetasByRegex(previews, config.exclusionKeywords, config.regexExclusionFilter, '').length !== previews.length) return null;
  }
  return keyword;
}

const titles = new Map([
  ['artificial intelligence (a.i.)', 'Artificial Intelligence'],
  ['mixed martial arts (mma)', 'Mixed Martial Arts (MMA)'],
  ['based on true story', 'Based on a True Story'],
  ['romcom', 'Romantic Comedy'],
]);

function themeCard(keyword: ResolvedTmdbKeyword, full: boolean, language?: string) {
  const title = titles.get(keyword.label) ?? keyword.label.replace(/[\p{L}\p{M}'’]+/gu, (word, index) => {
    if (index && ['a', 'an', 'of', 'on', 'the', 'and', 'or', 'in'].includes(word)) return word;
    if (/^(?:ii|iii|iv|ufo|usa|tv|dna)$/.test(word)) return word.toUpperCase();
    return word[0].toUpperCase() + word.slice(1);
  });
  const locale = themeLocale(language);
  const appendMovies = (!locale || locale === 'en') && !title.includes(' ');
  return {
    id: THEME_PREFIX + keyword.id,
    type: 'movie',
    name: translatedThemeTitle(keyword.label, language) ?? (appendMovies ? `${title} Movies` : title),
    collection: full ? { sources: [{ type: 'movie', catalogId: THEME_CATALOG, genre: String(keyword.id), containsCollections: false }] } : {},
  };
}

async function visibleTopics(query: string, config: UserConfig, movies?: readonly TitleHit[]) {
  // Resolve first, then filter each ID independently. Never fall through
  // from a blocked exact spelling to a guess.
  const topics = await resolveMovieThemes(query, movies);
  return topics.filter(topic => allowed(topic, config));
}

export async function movieThemeForQuery(query: string, config: UserConfig, movies?: readonly TitleHit[]) {
  const topics = await visibleTopics(query, config, movies);
  return topics.length === 1 ? themeCard(topics[0], false, config.language) : null;
}

// This path sees the final visible titles without mutating the shared cache.
export async function movieThemesForSearch(
  query: string, config: UserConfig, movies: readonly TitleHit[],
  onLocal?: (cards: readonly ReturnType<typeof themeCard>[]) => void,
) {
  try {
    const topics = await resolveMovieThemes(query, movies);
    const cards = topics.filter(topic => allowed(topic, config))
      .map(topic => themeCard(topic, false, config.language));
    if (config.search?.movieThemesSimilarSpellings !== true || topics.length > 1 || cards.length !== topics.length) return cards;
    const preview = onLocal && (movies.length || cards.length) ? () => onLocal(cards.slice()) : undefined;
    const alternate = await movieThemeSpellingSuggestion(query, topics[0], preview).catch(() => null);
    if (alternate && allowed(alternate, config)) {
      const card = themeCard(alternate, false, config.language);
      cards.push({ ...card, name: similarSpellingLabel(config.language) + ' · ' + card.name });
    }
    return cards;
  } catch {
    // An optional preview must never turn a successful movie search into an error.
    return [];
  }
}

// Callers requiring one unique keyword must never choose between two IDs.
export async function movieThemeForSearch(query: string, config: UserConfig, movies: readonly TitleHit[]) {
  const cards = await movieThemesForSearch(query, config, movies);
  return cards.length === 1 ? cards[0] : null;
}

// A provider may know "Gremlins" but return nothing for "Gremlins movies".
// Offer exact titles from one cached subject lookup on an otherwise empty
// first page. Keep the original search ranking and continuation independent.
export async function themeTitleSuggestions(
  query: string, config: UserConfig, provider: string,
  page: { metas?: TitleHit[]; error?: string; partial?: boolean; hybridRanking?: { first?: unknown[] } },
  search: (subject: string) => Promise<{ metas?: TitleHit[]; error?: string }>,
): Promise<TitleHit[]> {
  if (typeof query !== 'string' || !['tmdb.search', 'hybrid.search', 'imdb.suggestions.search'].includes(provider)
    || !Array.isArray(page?.metas) || page.metas.length || page.error || page.partial
    || page.hybridRanking?.first?.length || !/\s(?:movies|films)[.?!]*$/i.test(query.trim())) return [];
  try {
    const subject = originalThemeSubject(query);
    if (!subject) return [];
    const topics = await resolveMovieThemes(query, []);
    if (topics.length) {
      if (!topics.some(topic => matchesThemeSubject(subject, topic) && allowed(topic, config))) return [];
    } else {
      // "Knowing movies" can offer Snowing as a labeled alternative, but
      // only "Knowing" may be used to find the movie.
      if (config.search?.movieThemesSimilarSpellings !== true) return [];
      const alternative = await similarMovieTheme(query);
      if (!alternative || !allowed(alternative, config)) return [];
    }
    const result = await search(subject);
    if (result?.error || !Array.isArray(result?.metas)) return [];
    const exact = keywordSpelling(subject);
    return result.metas.filter(movie => !movie?.collection &&
      [movie?.name, movie?.title, movie?.originalTitle, movie?.original_title]
        .some(name => typeof name === 'string' && keywordSpelling(name) === exact));
  } catch {
    // The optional title suggestion must not suppress a valid collection.
    return [];
  }
}

async function keywordForId(value: string, config: UserConfig) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return null;
  return allowed(await resolveTmdbKeywordById(Number(value)).catch(() => null), config);
}

export async function movieThemeMeta(id: string, config: UserConfig) {
  if (!id.startsWith(THEME_PREFIX)) return null;
  const keyword = await keywordForId(id.slice(THEME_PREFIX.length), config);
  return keyword ? themeCard(keyword, true, config.language) : null;
}

// One-way additions to an opened theme. A search alias can point at the
// primary keyword, but here we need the distinct tags in the installed export.
const relatedKeywords = new Map<string, string[]>([
  ['christmas', [
    'santa claus', 'saving christmas', 'christmas spirit', 'christmas story',
    'christmas magic', 'christmas special', 'christmas movie', 'xmas',
  ]],
  ['time travel', ['time machine', 'time paradox']],
  ['end of the world', ['end of world', 'armageddon', 'doomsday']],
  ['world war ii', ['wwii', 'ww2']],
  ['zombie', ['zombie apocalypse', 'zombie outbreak']],
  ['romcom', ['romantic comedy']],
  ['world war i', ['wwi', 'ww1']],
]);

async function discoverKeywords(keyword: ResolvedTmdbKeyword, config: UserConfig) {
  if (config.search?.movieThemesRelatedKeywords !== true) return String(keyword.id);
  const labels = relatedKeywords.get(normalizeTmdbKeywordName(keyword.label));
  if (!labels) return String(keyword.id);

  // The primary ID lookup already loaded the index. Never expand a related tag in turn.
  const lookup = await tmdbKeywordLookup();
  const ids = new Set([keyword.id]);
  for (const label of labels) {
    const related = allowed(lookup(normalizeTmdbKeywordName(label)), config);
    if (related) ids.add(related.id);
  }
  return [...ids].join('|');
}

/** A request-local Discover definition. The catalog route applies the usual filters and paging. */
export async function movieThemeCatalog(genre: string, config: UserConfig) {
  const keyword = await keywordForId(genre, config);
  if (!keyword) return null;
  const withKeywords = await discoverKeywords(keyword, config);
  const includeWatched = config.search?.movieThemesIncludeWatched === true;
  const watchedOverride = {
    hideWatchedTrakt: false, hideWatchedMdblist: false, hideWatchedAnilist: false, hideWatchedSimkl: false,
  };
  // These filters also move the cursor, but aren't part of contentFilterPrint.
  const flags = [
    !excludesAdult(config), config.hideUnreleasedDigital, includeWatched,
    ...Object.keys(watchedOverride).map(flag => !includeWatched && config[flag]),
  ].map(value => value ? '1' : '0').join('');
  // Older pages and cursors predate the adult checks on individual titles.
  const pageKey = ['v2', withKeywords, contentFilterPrint(config), flags].join('~');
  return {
    id: 'tmdb.discover.aiom-theme', type: 'movie', pageKey,
    metadata: {
      filterAdultKeywords: true,
      discover: { params: { with_keywords: withKeywords, ...tmdbCertificationFilter(config.ageRating, 'movie') } },
      ...(includeWatched && watchedOverride),
    },
  };
}
