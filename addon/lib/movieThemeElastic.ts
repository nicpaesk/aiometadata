// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { Pool } from 'undici';
import { LRUCache } from 'lru-cache';
import consola from 'consola';
import { currentThemeSnapshot } from './tmdb-keyword-index';

const logger = consola.withTag('MovieThemes');
const limit = 16;
const concurrency = 4;
const cooldownMs = 30_000;

// Bump the schema version when changing field normalization or translated aliases.
// Both processes derive the same immutable name without a cluster-wide "latest" alias.
export function themeIndex(snapshot: string) {
  return 'aiom-movie-themes-v2-' + snapshot;
}

/** Dedicated origin. Never inherit provider proxies, follow redirects or accept user URLs. */
export function elasticConnection() {
  const endpoint = new URL(process.env.MOVIE_THEMES_ELASTICSEARCH_URL || '');
  const apiKey = process.env.MOVIE_THEMES_ELASTICSEARCH_API_KEY?.trim();
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/' ||
      (endpoint.protocol !== 'https:' && !(loopback && endpoint.protocol === 'http:'))) {
    throw new Error('Invalid Elasticsearch endpoint');
  }
  const pool = new Pool(endpoint.origin, {
    connections: concurrency, pipelining: 1, maxResponseSize: 64 * 1024, allowH2: false,
  });
  return {
    close: () => pool.close(),
    async send(path: string, method: 'PUT' | 'GET' | 'POST', payload?: object | string, timeout = 30_000) {
      const bulk = typeof payload === 'string';
      const response = await pool.request({
        path, method, signal: AbortSignal.timeout(timeout),
        headers: {
          'content-type': bulk ? 'application/x-ndjson' : 'application/json',
          ...(apiKey ? { authorization: 'ApiKey ' + apiKey } : {}),
        },
        body: bulk ? payload : JSON.stringify(payload),
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        await response.body.dump();
        throw new ElasticHttpError(response.statusCode);
      }
      return response.body.json() as Promise<any>;
    },
  };
}

export class ElasticHttpError extends Error {
  constructor(readonly status: number) {
    super('Elasticsearch HTTP ' + status);
  }
}

export function reverseSpelling(term: string) {
  return Array.from(term).reverse().join('');
}

// For terms of at least six letters, one edit (even a swap) cannot change both
// the first and last two letters. Probe both directions so the prefix optimization
// doesn't hide ties like France -> Franco / Trance. The translation list is tiny.
export function spellingQuery(subject: string, localized: boolean) {
  const fuzzy = (field: string, value: string, prefix: number) => ({
    fuzzy: { [field]: { value, prefix_length: prefix, fuzziness: 1, transpositions: true, rewrite: 'constant_score' } },
  });
  const should = [fuzzy('spelling', subject, 2), fuzzy('reversed', reverseSpelling(subject), 2)];
  if (localized) should.push(fuzzy('translated', subject, 0));
  return { bool: { should, minimum_should_match: 1 } };
}

// Only cache public keyword IDs. User-specific policy is reapplied on every read.
export class ElasticThemeReader {
  private connection: ReturnType<typeof elasticConnection> | undefined;
  private retryAfter = 0;
  private readonly cache = new LRUCache<string, number[]>({ max: 512, ttl: 60_000 });
  private readonly pending = new Map<string, Promise<number[]>>();

  async close() {
    await this.connection?.close();
  }

  async candidates(subject: string, localized: boolean): Promise<number[]> {
    const snapshot = currentThemeSnapshot();
    if (!snapshot || !process.env.MOVIE_THEMES_ELASTICSEARCH_URL) return [];
    const key = JSON.stringify([snapshot, subject, localized]);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const existing = this.pending.get(key);
    if (existing) return existing;
    if (this.pending.size >= concurrency || Date.now() < this.retryAfter) return [];
    const job = this.search(snapshot, subject, localized).then(ids => {
      this.cache.set(key, ids);
      return ids;
    }).catch((error: unknown) => {
      if (Date.now() >= this.retryAfter) {
        const reason = error instanceof ElasticHttpError ? ' (HTTP ' + error.status + ')' : '';
        logger.warn('Elasticsearch unavailable' + reason + '. Using local spelling matching for 30 seconds.');
      }
      this.retryAfter = Date.now() + cooldownMs;
      return [];
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  private async search(snapshot: string, subject: string, localized: boolean): Promise<number[]> {
    this.connection ??= elasticConnection();
    const data = await this.connection.send('/' + themeIndex(snapshot) +
      '/_search?allow_partial_search_results=false', 'POST', {
      size: limit, track_total_hits: limit + 1, timeout: '250ms', _source: false,
      query: spellingQuery(subject, localized),
    }, 300);
    const hits = data?.hits;
    if (data?.timed_out !== false || data?._shards?.failed !== 0 || !Array.isArray(hits?.hits)) {
      throw new Error('Incomplete keyword response');
    }
    // Never let a truncated result set turn a tie into a unique suggestion.
    if (hits.total?.relation !== 'eq' || hits.total.value !== hits.hits.length || hits.hits.length > limit) return [];
    return hits.hits.map((hit: { _id?: string }) => {
      if (typeof hit?._id !== 'string' || !/^[1-9]\d*$/.test(hit._id) || !Number.isSafeInteger(Number(hit._id))) {
        throw new Error('Invalid keyword ID');
      }
      return Number(hit._id);
    });
  }
}

export const elasticThemes = new ElasticThemeReader();
