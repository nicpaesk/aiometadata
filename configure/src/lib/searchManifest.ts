// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import type { AppConfig } from '../contexts/config';

/** Search fields used by the reinstall prompt. A provider change can hide a row
 * without changing any of the engine switches. Credentials never enter the fingerprint.
 */
export function searchManifestSettings(config: AppConfig, hasBuiltInTmdb: boolean) {
  const search = config.search;
  const providers = search?.providers;
  const enabled = (provider?: string) => search?.engineEnabled?.[provider] !== false;
  const tags = Object.keys(search?.tags ?? {}).sort().flatMap(id => {
    const list = search.tags[id];
    if (!Array.isArray(list) || !list.length) return [];
    return [[id, [...new Set(list.map(tag => tag.toLowerCase()))].sort()]];
  });
  return {
    enabled: search?.enabled,
    engineEnabled: search?.engineEnabled,
    providerVisibility: [providers?.movie, providers?.series, providers?.anime_movie, providers?.anime_series].map(enabled),
    malSearch: [providers?.anime_movie, providers?.anime_series].some(id => id?.startsWith('mal.search') && enabled(id)),
    tags,
    searchNames: search?.searchNames,
    searchDisplayTypes: search?.searchDisplayTypes,
    searchOrder: search?.searchOrder,
    ai_enabled: search?.ai_enabled,
    movieThemes: search?.movieThemes === true && !config.catalogModeOnly && search.enabled !== false
      && enabled(providers?.movie) && (hasBuiltInTmdb || !!config.apiKeys?.tmdb?.trim()),
  };
}
