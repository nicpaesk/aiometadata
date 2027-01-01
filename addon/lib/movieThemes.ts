// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { tmdbCertificationFilter } from '../utils/ageRating';
import { keywordMatcher } from '../utils/keywordPatterns';
import { filterMetasByRegex } from '../utils/regexFilter';
import { searchCarriesTag, type TagScope } from './collectionBuilder/tagScope';
import { resolveTmdbKeywordById, type ResolvedTmdbKeyword } from './tmdb-keyword-index';
import { resolveMovieTheme } from './movieThemeQuery';
import type { UserConfig } from '../types';

export const THEME_PREFIX = 'aiom.theme:';
export const THEME_CATALOG = 'aiom.themes';

export function movieThemesEnabled(config: UserConfig, scope: TagScope): boolean {
  const search = config.search;
  return search?.movieThemes === true && !config.catalogModeOnly && search.enabled !== false
    && search.engineEnabled?.[search.providers?.movie] !== false
    && searchCarriesTag(scope, search.tags, 'movie');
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
  if (config.exclusionKeywords || config.regexExclusionFilter) {
    const preview = themeCard(keyword, false);
    if (!filterMetasByRegex([preview], config.exclusionKeywords, config.regexExclusionFilter, '').length) return null;
  }
  return keyword;
}

const titles = new Map([
  ['artificial intelligence (a.i.)', 'Artificial Intelligence'],
  ['mixed martial arts (mma)', 'Mixed Martial Arts (MMA)'],
  ['based on true story', 'Based on a True Story'],
  ['romcom', 'Romantic Comedy'],
]);

function themeCard(keyword: ResolvedTmdbKeyword, full: boolean) {
  const title = titles.get(keyword.label) ?? keyword.label.replace(/[\p{L}\p{M}'’]+/gu, (word, index) => {
    if (index && ['a', 'an', 'of', 'on', 'the', 'and', 'or', 'in'].includes(word)) return word;
    if (/^(?:ii|iii|iv|ufo|usa|tv|dna)$/.test(word)) return word.toUpperCase();
    return word[0].toUpperCase() + word.slice(1);
  });
  return {
    id: THEME_PREFIX + keyword.id,
    type: 'movie',
    name: title.includes(' ') ? title : `${title} Movies`,
    collection: full ? { sources: [{ type: 'movie', catalogId: THEME_CATALOG, genre: String(keyword.id) }] } : {},
  };
}

export async function movieThemeForQuery(query: string, config: UserConfig) {
  // Filter the selected keyword exactly once. A blocked match must not fall
  // through to a differently spelled tag and reveal the same theme.
  const keyword = allowed(await resolveMovieTheme(query), config);
  return keyword ? themeCard(keyword, false) : null;
}

async function keywordForId(value: string, config: UserConfig) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return null;
  return allowed(await resolveTmdbKeywordById(Number(value)).catch(() => null), config);
}

export async function movieThemeMeta(id: string, config: UserConfig) {
  if (!id.startsWith(THEME_PREFIX)) return null;
  const keyword = await keywordForId(id.slice(THEME_PREFIX.length), config);
  return keyword ? themeCard(keyword, true) : null;
}

/** A request-local Discover definition. The catalog route applies the usual filters and paging. */
export async function movieThemeCatalog(genre: string, config: UserConfig) {
  const keyword = await keywordForId(genre, config);
  if (!keyword) return null;
  return {
    id: 'tmdb.discover.aiom-theme', type: 'movie',
    metadata: {
      discover: { params: { with_keywords: String(keyword.id), ...tmdbCertificationFilter(config.ageRating, 'movie') } },
      ...(config.search?.movieThemesIncludeWatched === true && {
        hideWatchedTrakt: false, hideWatchedMdblist: false, hideWatchedAnilist: false, hideWatchedSimkl: false,
      }),
    },
  };
}
