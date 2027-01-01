// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { localizedTopic, translatedTopics } from './movieThemeLanguages';
import { getTmdbKeywordIndexStats, foldLatinAccents, keywordSpelling, accentedKeyword, normalizeTmdbKeywordName, tmdbKeywordLookup, type ResolvedTmdbKeyword } from './tmdb-keyword-index';

type Lookup = (key: string) => ResolvedTmdbKeyword | null;

// Prefer a single established tag even when TMDB also lists the abbreviation.
// Resolve labels against the installed export, never trust an ID from the query.
const aliases = new Map<string, string>();
function prefer(label: string, ...variants: string[]) {
  for (const variant of variants) aliases.set(normalizeTmdbKeywordName(variant), normalizeTmdbKeywordName(label));
}
prefer('christmas', 'xmas', 'x-mas', 'christmas movie');
prefer("new year's eve", 'new years eve', 'nye');
prefer("new year's day", 'new years day');
prefer('end of the world', 'end of world', 'the end of world', 'the end of the world');
prefer('time travel', 'timetravel', 'time travelling', 'time traveling', 'travel through time');
prefer('world war i', 'wwi', 'ww1', 'ww i', 'ww 1', 'world war 1', 'world war one', 'first world war');
prefer('world war ii', 'wwii', 'ww2', 'ww ii', 'ww 2', 'world war 2', 'world war two', 'second world war');
prefer('world war iii', 'wwiii', 'ww3', 'ww iii', 'ww 3', 'world war 3', 'world war three', 'third world war');
prefer('artificial intelligence (a.i.)', 'artificial intelligence', 'ai', 'a.i.');
prefer('mixed martial arts (mma)', 'mixed martial arts', 'mma');
prefer('science fiction', 'sci-fi', 'scifi');
prefer('romcom', 'rom com', 'rom coms', 'romcoms', 'romantic comedy', 'romantic comedies');
prefer('superhero', 'super hero', 'super heroes');
prefer('b movie', 'b movies');
prefer('road movie', 'road movies');
prefer('based on true story', 'based on a true story', 'true story', 'true stories', 'based on true events', 'based on real events');
prefer('based on novel or book', 'based on a novel', 'based on novels', 'based on a book', 'based on books');
prefer('based on comic', 'based on a comic', 'based on a comic book', 'based on comic books');
prefer('based on video game', 'based on a video game', 'based on video games');

function uniqueMatch(keys: Iterable<string>, lookup: Lookup): ResolvedTmdbKeyword | null | undefined {
  let match: ResolvedTmdbKeyword | null = null;
  for (const key of keys) {
    const found = lookup(key);
    if (!found) continue;
    if (match && found.id !== match.id) return undefined; // ambiguous, stop here
    match = found;
  }
  return match;
}

// Only inflect the last word. An indexed plural always wins over a guess.
function singulars(key: string): string[] {
  if (!/[a-z]{3}s$/.test(key) || /(?:ss|us|is|ous|news|series|species)$/.test(key)) return [];
  const forms = [key.slice(0, -1)];
  if (/(?:ches|shes|xes|zes|sses|oes)$/.test(key)) forms.push(key.slice(0, -2));
  if (key.endsWith('ies')) forms.push(key.slice(0, -3) + 'y');
  if (key.endsWith('ves')) forms.push(key.slice(0, -3) + 'f', key.slice(0, -3) + 'fe');
  return forms;
}

// Even one insertion or transposition can turn a real title into another
// word (Chocolat -> chocolate, Sliver -> silver). Reserve spelling recovery
// for recognized topics. Literal matches still use the whole keyword index.
const knownTopics = new Set([
  ...aliases.keys(), ...aliases.values(), ...translatedTopics,
  'halloween', 'thanksgiving', normalizeTmdbKeywordName("Valentine's Day"),
  'serial killer', 'murder mystery', 'psychological thriller', 'haunted house',
  'underwater cave', 'space exploration', 'treasure hunt', 'sword and sorcery',
]);

function knownTopic(keyword: ResolvedTmdbKeyword): boolean {
  return knownTopics.has(normalizeTmdbKeywordName(keyword.label));
}

// A small, bounded set of exact map probes for explicit theme requests only.
// Never scan the export, drop a word or guess between two different matches.
function* corrections(key: string) {
  if (key.length > 32 || !/^[a-z ]+$/.test(key)) return;
  for (const { 0: word, index } of key.matchAll(/[a-z]{6,}/g)) {
    const end = index + word.length;
    for (let i = index; i <= end; i++) {
      const left = key.slice(0, i);
      const right = key.slice(i);
      if (i > index && i < end) {
        if (key[i] === key[i - 1]) yield left + right.slice(1);
        else yield left.slice(0, -1) + key[i] + key[i - 1] + right.slice(1);
      }
      for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
        yield left + letter + right;
        if (i < end && letter !== key[i]) {
          const candidate = left + letter + right.slice(1);
          if (knownTopics.has(candidate)) yield candidate;
        }
      }
    }
  }
}

const generic = /^(?:(?:movies?|films?)(?: about| with| on| featuring| involving| based on)?|the|of|and|a|an|with|about|featuring|(?:imdb )?tt\d+|tmdb \d+|\d+)$/;
const prefix = /^(?:movies?|films?) (?:about |featuring |with |on |involving |(?=based on ))/;
const suffix = /(?: |[-–—])(movies?|films?)[.!?。！？]*$/u;
const singleTopic = /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]$/u;

// Search intent is separate from keyword resolution. A bare title can be
// an exact TMDB keyword, even when the title search returns nothing.
function pluralSubject(spelling: string): string | undefined {
  const match = suffix.exec(spelling);
  return match?.[1].endsWith('s') ? spelling.slice(0, match.index) : undefined;
}

export type TitleHit = {
  name?: string; title?: string; originalTitle?: string; original_title?: string;
  collection?: unknown;
};

function titleKey(title: string): string {
  return foldLatinAccents(normalizeTmdbKeywordName(title)).replace(/^(?:the|an?) /, '');
}

// Title matching is a veto on guessing, never an identity or ranking signal.
function titleMatches(spelling: string, movies: readonly TitleHit[]): boolean {
  const title = titleKey(spelling);
  return movies.some(movie => !movie?.collection &&
    [movie?.name, movie?.title, movie?.originalTitle, movie?.original_title].some(name => {
      if (typeof name !== 'string' || !name.trim()) return false;
      const key = titleKey(name);
      return key === title || key.replace(/ (?:18|19|20)\d{2}$/, '') === title;
    }));
}

function searchable(key: string, explicit: boolean) {
  return !generic.test(key) && (Array.from(key).length >= 2 || (explicit && singleTopic.test(key)));
}

// Passing movie results applies the stricter public search policy, even for
// an empty result set. A direct keyword query has no title search context.
export async function resolveMovieTheme(query: string, movies?: readonly TitleHit[]): Promise<ResolvedTmdbKeyword | null> {
  if (typeof query !== 'string' || !query || query.length > 512) return null;
  const spelling = keywordSpelling(query);
  const full = normalizeTmdbKeywordName(spelling);
  if (!searchable(full, false)) return null;

  const localized = localizedTopic(spelling);
  const plural = pluralSubject(spelling);
  const framed = !!plural || prefix.test(spelling) || !!localized;
  // The server warms the index separately. Never hold ordinary title results
  // for a cold keyword export, or try to correct a title during startup.
  if (movies && !framed && !getTmdbKeywordIndexStats().initialized) return null;

  // One cold-index budget for the entire query. No external keyword search.
  const lookup = await tmdbKeywordLookup(750).catch(() => null);
  if (!lookup) return null;
  const preferred = (key: string, original?: string) => {
    const canonical = aliases.get(key);
    return (canonical && lookup(canonical)) || lookup(key, original);
  };

  if (movies) {
    // Bare titles can also be keywords. Match their entire spelling, including
    // punctuation. Never strip "Movie" from "Bee Movie" or singularize "Cats".
    const literal = (text: string) => {
      const key = normalizeTmdbKeywordName(text);
      if (!searchable(key, false)) return null;
      const found = lookup(key, text);
      if (!found || keywordSpelling(found.label) !== text) return null;
      // Preserve the single canonical ID and its exclusions for known aliases.
      return preferred(key, text);
    };
    if (!framed || titleMatches(spelling, movies)) return literal(spelling);
    // Also protect a title followed by "movies". An explicit prefix such as
    // "movies about Christmas" continues to denote a topic.
    if (plural && !prefix.test(spelling) && titleMatches(plural, movies)) {
      return literal(spelling) ?? literal(plural);
    }
  }

  // "Home movies" and "silent film" are keywords in their own right.
  const whole = preferred(full, spelling);
  if (whole) return whole;

  // Try the literal inside each frame before interpreting any more grammar.
  // This preserves punctuation and names such as "film about film".
  if (localized?.canonical) {
    const translated = lookup(localized.canonical);
    if (translated) return translated;
  }
  const phrase = localized?.literal ?? spelling.replace(prefix, '');
  const inner = phrase.replace(suffix, '');
  const explicit = inner !== spelling;
  for (const original of new Set([spelling.replace(suffix, ''), phrase, inner])) {
    if (original === spelling) continue;
    const key = normalizeTmdbKeywordName(original);
    if (!searchable(key, true)) continue;
    const literal = preferred(key, original);
    if (literal) return literal;
  }

  const topic = normalizeTmdbKeywordName(inner);
  const withoutTheme = explicit ? topic.replace(/ themed$/, '') : topic;
  const subject = phrase !== spelling ? withoutTheme.replace(/^(?:the|an?) /, '') : withoutTheme;
  if (!searchable(subject, explicit)) return null;
  if (subject !== topic) {
    const exact = preferred(subject);
    if (exact) return exact;
  }
  if (explicit) {
    const accented = accentedKeyword(subject);
    if (accented !== undefined) return accented;
  }
  const singular = uniqueMatch(singulars(subject), preferred);
  // "Gremlins movies" could be a title search even when the provider
  // missed it. "Movies about gremlins" explicitly asks for a topic.
  if (singular && plural && phrase === spelling && !knownTopic(singular)) return null;
  if (singular !== null || !explicit) return singular ?? null;
  // Only a failed explicit topic search can suggest a different spelling.
  // Never send corrected text to a movie provider or retry a search.
  if (movies?.length) return null;
  // Keep alternative spellings in the ambiguity check, even when they
  // would not qualify as a correction on their own.
  const correction = uniqueMatch(corrections(subject), preferred);
  return correction && knownTopic(correction) ? correction : null;
}
