// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE

/** Older configurations without an explicit opt-in still exclude adult content. */
export function excludesAdult(config: { includeAdult?: boolean } | undefined): boolean {
  return config?.includeAdult !== true;
}

// TMDB sometimes omits the adult flag on titles carrying these keywords.
const ADULT_KEYWORDS = new Set([
  'porn', 'porno', 'soft porn', 'softcore', 'pinku eiga',
  'erotica', 'erotic film', 'erotic movie', 'adult video', 'hentai',
]);

export function isAdultTmdbKeyword(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const label = name.trim().toLowerCase().replace(/[-\s]+/g, ' ');
  return ADULT_KEYWORDS.has(label) || ADULT_KEYWORDS.has(label.replace(/ (?:films?|movies?)$/, ''));
}

/** Raw movie/TV details carry keyword objects. Cached catalog rows carry their names. */
export function isAdultTmdbItem(details: any): boolean {
  if (details?.adult === true || details?.isAdult === true) return true;
  const block = details?.keywords;
  const names = Array.isArray(block) ? block : block?.results ?? block?.keywords;
  return Array.isArray(names) && names.some(keyword => isAdultTmdbKeyword(keyword?.name ?? keyword));
}
