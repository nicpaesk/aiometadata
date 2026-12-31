// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { tmdbCertificationFilter } from '../utils/ageRating';
import { keywordMatcher } from '../utils/keywordPatterns';
import { filterMetasByRegex } from '../utils/regexFilter';
import { searchCarriesTag, type TagScope } from './collectionBuilder/tagScope';
import { normalizeTmdbKeywordName, resolveTmdbKeywordById, resolveTmdbKeywordByName, type ResolvedTmdbKeyword } from './tmdb-keyword-index';
import type { UserConfig } from '../types';

export const THEME_PREFIX = 'aiom.theme:';
export const THEME_CATALOG = 'aiom.themes';
const aliases = new Map([['end of world', 'end of the world']]);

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

function themeCard(keyword: ResolvedTmdbKeyword, full: boolean) {
  const title = keyword.label.replace(/\b[a-z]+/gi, (word, index) =>
    index && ['of', 'the', 'and'].includes(word) ? word : word[0].toUpperCase() + word.slice(1));
  return {
    id: THEME_PREFIX + keyword.id,
    type: 'movie',
    name: title.includes(' ') ? title : `${title} Movies`,
    collection: full ? { sources: [{ type: 'movie', catalogId: THEME_CATALOG, genre: String(keyword.id) }] } : {},
  };
}

export async function movieThemeForQuery(query: string, config: UserConfig) {
  if (/^(?:tt\d+|tmdb:\d+)$/i.test(query.trim())) return null;
  const key = normalizeTmdbKeywordName(query).replace(/(?:^| )movies$/, '');
  if (!key) return null;
  // A cold or unavailable export must not hold up the normal movie results.
  const keyword = allowed(await resolveTmdbKeywordByName(aliases.get(key) ?? key, 750).catch(() => null), config);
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
