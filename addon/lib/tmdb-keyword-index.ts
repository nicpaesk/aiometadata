// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { gunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { request } from 'undici';
import consola from 'consola';
import { LRUCache } from 'lru-cache';
import redis from './redisClient';

const logger = consola.withTag('TMDB-Keywords');
const gunzipAsync = promisify(gunzip);

const EXPORT_BASE_URL = 'https://files.tmdb.org/p/exports';
function keywordExportTtl(): number {
  return parseInt(process.env.TMDB_KEYWORD_EXPORT_TTL || String(7 * 24 * 60 * 60), 10);
}

function keywordExportLookbackDays(): number {
  return parseInt(process.env.TMDB_KEYWORD_EXPORT_LOOKBACK_DAYS || '7', 10);
}

export interface TmdbKeywordExportEntry {
  id: number;
  name: string;
}

interface KeywordIndexPayload {
  exportDate: string;
  entries: TmdbKeywordExportEntry[];
}

export interface ResolvedTmdbKeyword {
  id: number;
  label: string;
}

const entriesByNormalizedName = new Map<string, ResolvedTmdbKeyword>();
const alternateSpellings: ResolvedTmdbKeyword[] = [];
// Secondary indexes are sparse. Only collisions need punctuation-preserving
// spellings, and only accented Latin names need an accent-free fallback.
const exactSpellings = new Map<string, ResolvedTmdbKeyword>();
const accentedNames = new Map<string, ResolvedTmdbKeyword | null>();
// Only collisions need a list. A literal spelling always takes precedence.
const punctuationChoices = new Map<string, ResolvedTmdbKeyword[]>();
const accentChoices = new Map<string, ResolvedTmdbKeyword[]>();

function rememberChoices(index: Map<string, ResolvedTmdbKeyword[]>, key: string,
  previous: ResolvedTmdbKeyword | null, current: ResolvedTmdbKeyword) {
  const choices = index.get(key) ?? (previous ? [previous] : []);
  const spelling = keywordSpelling(current.label);
  const pos = choices.findIndex(item => keywordSpelling(item.label) === spelling);
  if (pos === -1) choices.push(current);
  else if (current.id < choices[pos].id) choices[pos] = current;
  index.set(key, choices.sort((a, b) => a.id - b.id));
}

export function keywordChoices(key: string, accents = false): readonly ResolvedTmdbKeyword[] {
  return (accents ? accentChoices : punctuationChoices).get(key) ?? [];
}
let entriesById: Map<number, ResolvedTmdbKeyword> | undefined;
let initialized = false;
let initializePromise: Promise<void> | null = null;
let lastExportDate: string | null = null;
let themeSnapshot: string | undefined;

/** Match the actual cached export, even when two servers load different data on the same day. */
export function keywordSnapshot(entries: readonly TmdbKeywordExportEntry[]) {
  return createHash('sha256').update(JSON.stringify(entries, ['id', 'name'])).digest('hex');
}

export function currentThemeSnapshot() {
  return themeSnapshot;
}
let loadedKeywordCount = 0;

export function normalizeTmdbKeywordName(value: string): string {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/&/g, ' and ')
    // Dropping non-ASCII letters turned unrelated names such as "école" into "cole".
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function keywordSpelling(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
}

export function foldLatinAccents(value: string): string {
  return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC');
}

function rememberSpelling(keyword: ResolvedTmdbKeyword): void {
  const key = keywordSpelling(keyword.label);
  const prior = exactSpellings.get(key);
  if (!prior || keyword.id < prior.id) exactSpellings.set(key, keyword);
}

function uniqueNormalizedValues(values: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    const trimmed = String(value || '').trim();
    if (!trimmed) continue;
    const key = normalizeTmdbKeywordName(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique;
}

export function parseTmdbKeywordNames(values: string[] = []): string[] {
  const parts: string[] = [];
  for (const value of values) {
    parts.push(...String(value || '').split(/[|,;]/).map(part => part.trim()).filter(Boolean));
  }
  return uniqueNormalizedValues(parts);
}

function getExportDateCandidates(): Array<{ display: string; pathDate: string }> {
  const candidates: Array<{ display: string; pathDate: string }> = [];
  const now = new Date();
  const lookbackDays = Number.isFinite(keywordExportLookbackDays())
    ? Math.max(1, keywordExportLookbackDays())
    : 7;

  for (let offset = 0; offset < lookbackDays; offset++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const yyyy = String(date.getUTCFullYear());
    candidates.push({
      display: `${yyyy}-${mm}-${dd}`,
      pathDate: `${mm}_${dd}_${yyyy}`,
    });
  }

  return candidates;
}

export function parseKeywordExport(text: string): TmdbKeywordExportEntry[] {
  const entries: TmdbKeywordExportEntry[] = [];

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const item = JSON.parse(trimmed);
    const id = Number(item?.id);
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (Number.isFinite(id) && id > 0 && name) {
      entries.push({ id, name });
    }
  }

  return entries;
}

async function downloadKeywordExport(): Promise<KeywordIndexPayload> {
  let lastError: Error | null = null;

  for (const candidate of getExportDateCandidates()) {
    const url = `${EXPORT_BASE_URL}/keyword_ids_${candidate.pathDate}.json.gz`;
    try {
      logger.info(`Fetching TMDB keyword export ${candidate.display}`);
      const { statusCode, body } = await request(url, {
        headersTimeout: 30000,
        bodyTimeout: 30000,
      });

      if (statusCode === 404) {
        lastError = new Error(`TMDB keyword export not found for ${candidate.display}`);
        continue;
      }

      if (statusCode < 200 || statusCode >= 300) {
        throw new Error(`TMDB keyword export request failed with HTTP ${statusCode}`);
      }

      const chunks: Buffer[] = [];
      for await (const chunk of body) {
        chunks.push(Buffer.from(chunk));
      }
      const decompressed = await gunzipAsync(Buffer.concat(chunks));
      const entries = parseKeywordExport(decompressed.toString('utf8'));
      if (!entries.length) {
        throw new Error(`TMDB keyword export ${candidate.display} was empty`);
      }

      return { exportDate: candidate.display, entries };
    } catch (error: any) {
      lastError = error;
      logger.warn(`Failed to load TMDB keyword export ${candidate.display}: ${error.message}`);
    }
  }

  throw lastError || new Error('No TMDB keyword export could be loaded');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const cacheKey = 'tmdb:keywords:export:index';

export async function cachedKeywordExport(): Promise<KeywordIndexPayload | null> {
  const cached = await withTimeout(redis.get(cacheKey), 1500, 'TMDB keyword cache read');
  if (!cached) return null;
  const parsed = JSON.parse(cached);
  return Array.isArray(parsed?.entries) && parsed.entries.length ? parsed : null;
}

async function loadKeywordExport(): Promise<KeywordIndexPayload> {
  if (redis?.status === 'ready') {
    try {
      const parsed = await cachedKeywordExport();
      if (parsed) {
        logger.debug(`Using cached TMDB keyword export${parsed.exportDate ? ` from ${parsed.exportDate}` : ''}.`);
        return parsed;
      }
    } catch (error: any) {
      logger.warn(`Failed to read TMDB keyword cache: ${error.message}`);
    }
  }

  const payload = await downloadKeywordExport();

  if (redis?.status === 'ready') {
    try {
      await withTimeout(redis.setex(cacheKey, keywordExportTtl(), JSON.stringify(payload)), 1500, 'TMDB keyword cache write');
    } catch (error: any) {
      logger.warn(`Failed to write TMDB keyword cache: ${error.message}`);
    }
  }

  return payload;
}

function rebuildIndex(payload: KeywordIndexPayload): void {
  entriesByNormalizedName.clear();
  alternateSpellings.length = 0;
  exactSpellings.clear();
  accentedNames.clear();
  punctuationChoices.clear();
  accentChoices.clear();
  patternPreviews.clear();
  entriesById = undefined;
  loadedKeywordCount = 0;

  for (const entry of payload.entries || []) {
    const normalized = normalizeTmdbKeywordName(entry.name);
    if (!entry.name?.trim() || !Number.isSafeInteger(entry.id) || entry.id <= 0) continue;

    const resolved = { id: Number(entry.id), label: entry.name };
    // A symbol-only name can still be opened by its verified ID, but must
    // never turn an empty text request into a search result.
    if (!normalized) {
      alternateSpellings.push(resolved);
      continue;
    }
    const existing = entriesByNormalizedName.get(normalized);
    // Search has one deterministic winner. Older cards can still point at
    // another valid ID with the same spelling after normalization.
    if (existing) {
      alternateSpellings.push(resolved.id < existing.id ? existing : resolved);
      rememberSpelling(existing);
      rememberSpelling(resolved);
      rememberChoices(punctuationChoices, normalized, existing, resolved);
    }
    if (/\P{ASCII}/u.test(normalized)) {
      const folded = foldLatinAccents(normalized);
      if (folded !== normalized) {
        const prior = accentedNames.get(folded);
        if (prior !== undefined) rememberChoices(accentChoices, folded, prior, resolved);
        accentedNames.set(folded, prior === undefined || prior?.id === resolved.id ? resolved : null);
      }
    }
    if (!existing || resolved.id < existing.id) {
      entriesByNormalizedName.set(normalized, resolved);
    }
    loadedKeywordCount++;
  }

  lastExportDate = payload.exportDate || null;
  themeSnapshot = process.env.MOVIE_THEMES_ELASTICSEARCH_URL ? keywordSnapshot(payload.entries) : undefined;
  initialized = true;
}

export async function initializeTmdbKeywordIndex(): Promise<void> {
  if (initialized) return;
  if (!initializePromise) {
    initializePromise = loadKeywordExport()
      .then((payload) => {
        rebuildIndex(payload);
        logger.success(`Loaded ${payload.entries.length} TMDB keywords${payload.exportDate ? ` from ${payload.exportDate}` : ''}.`);
      })
      .finally(() => {
        initializePromise = null;
      });
  }
  await initializePromise;
}

/** Wait once per query, even when trying several normalized spellings. */
export async function tmdbKeywordLookup(timeoutMs?: number) {
  if (!initialized) {
    const loading = initializeTmdbKeywordIndex();
    await (timeoutMs ? withTimeout(loading, timeoutMs, 'TMDB keyword lookup') : loading);
  }
  return (key: string, spelling?: string) => {
    const winner = entriesByNormalizedName.get(key);
    if (!winner || !spelling) return winner ?? null;
    const exact = exactSpellings.get(keywordSpelling(spelling));
    return exact && normalizeTmdbKeywordName(exact.label) === key ? exact : winner;
  };
}

/** After an exact miss, null means competing accents, undefined means no entry. */
export function accentedKeyword(key: string): ResolvedTmdbKeyword | null | undefined {
  return accentedNames.get(key);
}

export async function resolveTmdbKeywordByName(
  name: string,
  timeoutMs?: number
): Promise<ResolvedTmdbKeyword | null> {
  const normalized = normalizeTmdbKeywordName(name);
  return normalized ? (await tmdbKeywordLookup(timeoutMs))(normalized) : null;
}

/** Allocate a reverse lookup only on instances that open a keyword by ID. */
export async function resolveTmdbKeywordById(id: number): Promise<ResolvedTmdbKeyword | null> {
  if (!initialized) await initializeTmdbKeywordIndex();
  if (!entriesById) {
    entriesById = new Map();
    for (const keyword of entriesByNormalizedName.values()) entriesById.set(keyword.id, keyword);
    for (const keyword of alternateSpellings) entriesById.set(keyword.id, keyword);
  }
  return entriesById.get(id) ?? null;
}

const patternPreviews = new LRUCache<string, { count: number; sample: string[] }>({ max: 200 });

/** How many TMDB keyword names a pattern fits, with the shortest few as a sample. */
export async function previewTmdbKeywordPattern(pattern: RegExp, sampleSize = 8): Promise<{ count: number; sample: string[] }> {
  if (!initialized) await initializeTmdbKeywordIndex();
  const key = `${lastExportDate}|${pattern.source}`;
  const held = patternPreviews.get(key);
  if (held) return held;
  let count = 0;
  const hits: string[] = [];
  for (const entry of entriesByNormalizedName.values()) {
    if (!pattern.test(entry.label.toLowerCase())) continue;
    count++;
    if (hits.length < 500) hits.push(entry.label);
  }
  hits.sort((a, b) => a.length - b.length || a.localeCompare(b));
  const preview = { count, sample: hits.slice(0, sampleSize) };
  patternPreviews.set(key, preview);
  return preview;
}

export function getTmdbKeywordIndexStats() {
  return {
    initialized,
    count: loadedKeywordCount,
    uniqueNames: entriesByNormalizedName.size,
    exportDate: lastExportDate,
  };
}

export const __privateTmdbKeywordIndex = {
  normalizeTmdbKeywordName,
  parseKeywordExport,
  rebuildIndex,
};
