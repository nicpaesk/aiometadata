// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE

export type SearchIntent = 'ordinary' | 'ambiguous' | 'descriptive';

interface ModelEntry {
  title: string;
  searchIntent?: unknown;
  requestPhrase?: unknown;
}

const words = new Intl.Segmenter('und', { granularity: 'word' });
const compactScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

function titleKey(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/** Only the first suggestion may describe the query. The model interprets the
 * language. We verify the quoted span, never treating it as proof of intent. */
export function verifiedSearchIntent(query: string, entries: readonly ModelEntry[]): SearchIntent | undefined {
  const [first, ...others] = entries;
  if (!first || others.some(entry => 'searchIntent' in entry || 'requestPhrase' in entry)) return;
  const { searchIntent, requestPhrase } = first;
  if (searchIntent === 'ordinary') return searchIntent;
  if (searchIntent !== 'descriptive' && searchIntent !== 'ambiguous') return;
  if (typeof query !== 'string' || query.length > 512 || typeof requestPhrase !== 'string'
    || !requestPhrase || requestPhrase.length > 80 || requestPhrase.trim() !== requestPhrase
    || /[\p{Cc}\p{N}]/u.test(requestPhrase)) return;

  const start = query.indexOf(requestPhrase);
  if (start < 0) return;
  const end = start + requestPhrase.length;
  const subject = query.slice(0, start) + query.slice(end);
  if (!/\p{L}/u.test(subject)) return;

  // Reject partial words, isolated topic words and quoted suggestion titles.
  // A complete request verb can be a single segment in unspaced scripts.
  const segments = words.segment(query);
  if (segments.containing(start)?.index !== start || (end < query.length && segments.containing(end)?.index !== end)) return;
  const cueWords = [...words.segment(requestPhrase)].filter(word => word.isWordLike);
  if (cueWords.length < 2 && !(compactScript.test(requestPhrase) && /\p{L}.*\p{L}/u.test(requestPhrase))) return;
  const phraseKey = titleKey(requestPhrase);
  const queryKey = titleKey(query);
  if (entries.some(entry => {
    const key = titleKey(entry.title);
    return key === phraseKey || key === queryKey;
  })) return;
  return searchIntent;
}

/** Intent belongs to a search response. A title can be reused by many queries. */
export function aiSearchPreviews<T extends object>(metas: T[], searchIntent?: SearchIntent) {
  return searchIntent ? metas.map(meta => ({ ...meta, searchIntent })) : metas;
}
