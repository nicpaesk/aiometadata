// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
// Separate operator command. The running addon needs read access only.
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { elasticConnection, ElasticHttpError, reverseSpelling, spellingQuery, themeIndex } from './lib/movieThemeElastic';
import { keywordSnapshot, keywordSpelling, parseKeywordExport, cachedKeywordExport, type TmdbKeywordExportEntry } from './lib/tmdb-keyword-index';
import { translatedThemeTerms } from './lib/movieThemeLanguages';
import redis from './lib/redisClient';

type Transport = ReturnType<typeof elasticConnection>;

async function count(connection: Transport, name: string) {
  try {
    const response = await connection.send('/' + name + '/_count', 'GET');
    if (response?._shards?.failed !== 0 || !Number.isSafeInteger(response.count)) throw new Error('Count failed');
    return response.count as number;
  } catch (error) {
    if (error instanceof ElasticHttpError && error.status === 404) return null;
    throw error;
  }
}

// Exercise the real fuzzy query before switching readers over. A cluster can
// permit bulk writes but prohibit fuzzy searches or still be warming up.
async function checkSearch(connection: Transport, name: string, entry: TmdbKeywordExportEntry) {
  const check = await connection.send('/' + name + '/_search?allow_partial_search_results=false', 'POST', {
    size: 1, _source: false, query: spellingQuery(keywordSpelling(entry.name), true),
  });
  if (check?.timed_out !== false || check._shards?.failed !== 0 || !check.hits?.hits?.length) {
    throw new Error('Keyword search unavailable');
  }
}

export async function publishThemeIndex(entries: TmdbKeywordExportEntry[], connection: Transport) {
  const snapshot = keywordSnapshot(entries);
  const alias = themeIndex(snapshot);
  const index = alias + '-data';
  if (!entries.length || entries.some(e => !Number.isSafeInteger(e.id) || e.id <= 0 || !e.name?.trim()) ||
      new Set(entries.map(e => e.id)).size !== entries.length) throw new Error('Invalid keyword snapshot');
  const current = await count(connection, alias);
  const sample = entries.find(e => /^[a-z]{6,12}$/i.test(e.name)) ?? entries[0];
  if (current === entries.length) {
    await checkSearch(connection, alias, sample);
    return { alias, count: current, reused: true };
  }
  if (current !== null) throw new Error('Unexpected published index size');

  // A retry can resume an interrupted write to this exact generation. Never write
  // to a published alias, change a previous generation, or delete an index.
  if (await count(connection, index) === null) {
    const created = await connection.send('/' + index, 'PUT', {
      settings: { number_of_shards: 1, auto_expand_replicas: '0-1' },
      mappings: {
        dynamic: 'strict', _meta: { snapshot },
        properties: { spelling: { type: 'keyword' }, reversed: { type: 'keyword' }, translated: { type: 'keyword' } },
      },
    });
    if (!created?.acknowledged) throw new Error('Index not ready');
  } else {
    const mapping = await connection.send('/' + index + '/_mapping', 'GET');
    if (mapping?.[index]?.mappings?._meta?.snapshot !== snapshot) throw new Error('Unrecognized staging index');
  }
  for (let offset = 0; offset < entries.length; offset += 1000) {
    const lines: string[] = [];
    for (const { id, name } of entries.slice(offset, offset + 1000)) {
      const translated = translatedThemeTerms(name);
      const spelling = keywordSpelling(name);
      lines.push(JSON.stringify({ index: { _id: String(id) } }),
        JSON.stringify({ spelling, reversed: reverseSpelling(spelling), ...(translated.length ? { translated } : {}) }));
    }
    const result = await connection.send('/' + index + '/_bulk?filter_path=errors', 'POST', lines.join('\n') + '\n');
    if (result?.errors !== false) throw new Error('Bulk indexing failed');
  }
  const refresh = await connection.send('/' + index + '/_refresh', 'POST');
  if (refresh?._shards?.failed !== 0 || await count(connection, index) !== entries.length) {
    throw new Error('Incomplete staging index');
  }
  await checkSearch(connection, index, sample);
  const published = await connection.send('/' + index + '/_alias/' + alias, 'PUT');
  if (!published?.acknowledged) throw new Error('Alias not published');
  return { alias, count: entries.length, reused: false };
}

async function main(file?: string) {
  const connection = elasticConnection();
  try {
    // Read the same Redis snapshot the addon installed, including its default
    // localhost connection. Never silently substitute a newer daily export.
    if (!file) {
      const timeout = setTimeout(() => redis.disconnect(), 10_000);
      try { await redis.connect(); } finally { clearTimeout(timeout); }
    }
    const entries = file
      ? parseKeywordExport(gunzipSync(await readFile(file)).toString('utf8'))
      : (await cachedKeywordExport())?.entries;
    if (!entries?.length) {
      console.error('No cached keywords. Start AIOMetadata first or supply its keyword_ids file.');
      process.exitCode = 1;
      return;
    }
    const result = await publishThemeIndex(entries, connection);
    console.log(result.reused ? 'Already indexed' : 'Published', result.count, 'keywords at', result.alias);
  } finally {
    redis.disconnect();
    await connection.close();
  }
}

if (require.main === module) {
  main(process.argv[2]).catch((error: unknown) => {
    // Network exceptions can contain an endpoint or request headers.
    console.error('Movie Themes indexing failed.', error instanceof ElasticHttpError
      ? error.message : 'Check the Elasticsearch settings, snapshot and index permissions.');
    process.exitCode = 1;
  });
}
