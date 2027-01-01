// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE

/** Older configurations without an explicit opt-in still exclude adult content. */
export function excludesAdult(config: { includeAdult?: boolean } | undefined): boolean {
  return config?.includeAdult !== true;
}

// TMDB sometimes omits the adult flag on titles carrying these keywords.
const ADULT_KEYWORDS = new Set([
  'porn', 'porno', 'soft porn', 'softcore', 'pinku-eiga',
  'erotica', 'erotic film', 'erotic movie', 'adult video', 'hentai',
]);
const ADULT_GENRES = new Set(['hentai', 'erotica', 'erotic', 'adult', 'pornographic', 'porn']);
const ADULT_THEME_LABELS = new Set([...ADULT_KEYWORDS, ...ADULT_GENRES].map(name => name.replace(/-/g, ' ')));

export function isAdultGenre(name: unknown): boolean {
  return typeof name === 'string' && ADULT_GENRES.has(name.toLowerCase());
}

function adultKeyword(name: unknown): boolean {
  return typeof name === 'string' && ADULT_KEYWORDS.has(name.toLowerCase());
}

/** A theme label can be a genre or a complete phrase such as "porn films". */
export function isAdultTmdbKeyword(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const label = name.trim().toLowerCase().replace(/[-\s]+/g, ' ');
  return ADULT_THEME_LABELS.has(label) || ADULT_THEME_LABELS.has(label.replace(/ (?:films?|movies?)$/, ''));
}

/** Raw movie/TV details carry keyword objects. Cached catalog rows carry their names. */
function matchesAdultPolicy(details: any, matchKeyword: (name: unknown) => boolean): boolean {
  if (details?.adult === true || details?.isAdult === true) return true;
  const block = details?.keywords;
  const names = Array.isArray(block) ? block : block?.results ?? block?.keywords;
  return Array.isArray(names) && names.some(keyword => matchKeyword(keyword?.name ?? keyword));
}

export function isAdultTmdbItem(details: any): boolean {
  return matchesAdultPolicy(details, adultKeyword);
}

export function isAdultThemeMovie(details: any): boolean {
  return matchesAdultPolicy(details, isAdultTmdbKeyword)
    || (Array.isArray(details?.genres) && details.genres.some(genre => isAdultGenre(genre?.name ?? genre)));
}
