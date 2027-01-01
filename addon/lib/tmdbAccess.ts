// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import type { UserConfig } from '../types';

/** Availability checks must not initialize the TMDB network client. */
export function effectiveApiKey(config: UserConfig | null | undefined): string | undefined {
  const key = config?.apiKeys?.tmdb;
  return (typeof key === 'string' && key.trim()) || process.env.TMDB_API_KEY?.trim() || process.env.TMDB_API?.trim()
    || process.env.BUILT_IN_TMDB_API_KEY?.trim() || undefined;
}

export function hasTmdbKey(config?: UserConfig): boolean {
  return !!effectiveApiKey(config);
}
