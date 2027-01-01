// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { localizedTopic, translatedTopics, translatedThemeTerms } from './movieThemeLanguages';
import { currentThemeSnapshot, getTmdbKeywordIndexStats, foldLatinAccents, keywordSpelling, keywordChoices, accentedKeyword, normalizeTmdbKeywordName, resolveTmdbKeywordById, tmdbKeywordLookup, type ResolvedTmdbKeyword } from './tmdb-keyword-index';
import { elasticThemes } from './movieThemeElastic';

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

// Only inflect the final English word. A literal plural always wins.
// Even a name such as "Frances" can suggest France in a separate row.
// Never use the singular as the movie search term.
function singulars(key: string): string[] {
  if (!/(?:^|[ -])[a-z]{2,}s$/.test(key) || /(?:ss|us|is|ous|news|series|species)$/.test(key)) return [];
  const forms: string[] = [];
  if (!/(?:[sxz]|ch|sh|[^aeiou]y)s$/.test(key)) forms.push(key.slice(0, -1));
  if (/(?:ches|shes|[xzs]es|[^aeiou]oes)$/.test(key)) forms.push(key.slice(0, -2));
  if (/[^aeiou]ies$/.test(key)) forms.push(key.slice(0, -3) + 'y');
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

// A small, bounded set of exact map probes for spelling suggestions.
// Never scan the export, drop a word or guess between two different matches.
function* corrections(key: string, includeAlternatives = false) {
  if (key.length > 32 || !/^[a-z ]+$/.test(key)) return;
  for (const { 0: word, index } of key.matchAll(/[a-z]{6,}/g)) {
    const end = index + word.length;
    for (let i = index; i <= end; i++) {
      const left = key.slice(0, i);
      const right = key.slice(i);
      if (includeAlternatives && i < end) yield left + right.slice(1);
      if (i > index && i < end) {
        if (key[i] === key[i - 1]) yield left + right.slice(1);
        else yield left.slice(0, -1) + key[i] + key[i - 1] + right.slice(1);
      }
      for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
        yield left + letter + right;
        if (i < end && letter !== key[i]) {
          const candidate = left + letter + right.slice(1);
          if (includeAlternatives || knownTopics.has(candidate)) yield candidate;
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

// A plural can legitimately name two different indexed topics. Never
// collapse them to one arbitrary ID, and never expand a spelling guess.
function inflections(subject: string, lookup: Lookup): ResolvedTmdbKeyword[] | null {
  const found = new Map<number, ResolvedTmdbKeyword>();
  for (const form of singulars(subject)) {
    if (!searchable(normalizeTmdbKeywordName(form), false)) continue;
    const match = lookup(form);
    if (match) found.set(match.id, match);
  }
  return found.size ? Array.from(found.values()) : null;
}

// Passing movie results applies the stricter public search policy, even for
// an empty result set. A direct keyword query has no title search context.
async function resolveTopic(query: string, movies?: readonly TitleHit[]): Promise<ResolvedTmdbKeyword | readonly ResolvedTmdbKeyword[] | null> {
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
    // For "Gremlins movies" keep Gremlins in the movie row and look for
    // the indexed singular below. Preserve punctuation before attempting
    // any nested grammar, regardless of whether a film was returned.
    if (plural) {
      const alias = aliases.get(full);
      const exact = (alias ? lookup(alias) : null) ?? literal(spelling) ?? literal(plural);
      if (exact) return exact;
      // An omitted accent can represent two indexed plurals ("bebes" can
      // represent "bébés" or "bebês"). Resolve that before removing an s.
      const key = normalizeTmdbKeywordName(plural);
      const choices = keywordChoices(key, !lookup(key));
      if (!aliases.has(key) && choices.length > 1) return choices;
      const match = inflections(plural, literal);
      if (match) return match;
      if (!prefix.test(spelling) && titleMatches(plural, movies)) return null;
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
    if (literal) {
      if (!aliases.has(key) && keywordSpelling(literal.label) !== original) {
        const choices = keywordChoices(key);
        if (choices.length > 1) return choices;
      }
      return literal;
    }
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
    if (accented === null) return keywordChoices(subject, true);
    if (accented !== undefined) return accented;
  }
  const singular = inflections(subject, preferred);
  if (singular !== null || !explicit) return singular ?? null;
  // Only a failed explicit topic search can suggest a different spelling.
  // Never send a correction to a movie provider.
  if (movies?.length) return null;
  // Keep alternative spellings in the ambiguity check, even when they
  // would not qualify as a correction on their own.
  const correction = uniqueMatch(corrections(subject), preferred);
  return correction && knownTopic(correction) ? correction : null;
}

export async function resolveMovieThemes(query: string, movies?: readonly TitleHit[]): Promise<readonly ResolvedTmdbKeyword[]> {
  const result = await resolveTopic(query, movies);
  if (!result) return [];
  return 'id' in result ? [result] : result.slice(0, 2);
}

// Keep the same exclusions, canonical aliases and tie handling for either engine.
function chooseSuggestion(candidates: Iterable<ResolvedTmdbKeyword>, lookup: Lookup, primary?: ResolvedTmdbKeyword) {
  const alternatives = new Map<number, ResolvedTmdbKeyword>();
  const familiar = new Map<number, ResolvedTmdbKeyword>();
  for (const literal of candidates) {
    const canonical = aliases.get(normalizeTmdbKeywordName(literal.label));
    const topic = (canonical && lookup(canonical)) || literal;
    if (topic.id === primary?.id) continue;
    alternatives.set(topic.id, topic);
    if (knownTopic(topic)) familiar.set(topic.id, topic);
  }
  const choices = familiar.size ? familiar : alternatives;
  return choices.size === 1 ? choices.values().next().value : null;
}

// A title retry is always local. Only the optional display path below can call Elasticsearch.
export async function similarMovieTheme(query: string, primary?: ResolvedTmdbKeyword) {
  if (!getTmdbKeywordIndexStats().initialized || typeof query !== 'string' || query.length > 512) return null;
  const phrase = keywordSpelling(query);
  const subject = pluralSubject(phrase) ?? phrase.replace(prefix, '');
  if (!searchable(subject, false) || !/^[a-z ]{6,32}$/.test(subject)) return null;
  const lookup = await tmdbKeywordLookup();
  const found: ResolvedTmdbKeyword[] = [];
  for (const candidate of corrections(subject, true)) {
    if (candidate === subject || !searchable(candidate, false)) continue;
    const literal = lookup(candidate, candidate);
    if (literal && keywordSpelling(literal.label) === candidate) found.push(literal);
  }
  return chooseSuggestion(found, lookup, primary);
}

// Verify the edit locally against the installed spelling, including Unicode code points.
// In particular, a fuzzy hit may not add or remove a word, or edit a short word.
function oneLetterEdit(subject: string, candidate: string): boolean {
  const words = subject.split(' ');
  const other = candidate.split(' ');
  if (words.length !== other.length || !/^[\p{L} ]+$/u.test(candidate)) return false;
  const pos = words.findIndex((word, i) => word !== other[i]);
  if (pos < 0 || words.some((word, i) => i !== pos && word !== other[i])) return false;
  const a = Array.from(words[pos]);
  const b = Array.from(other[pos]);
  if (a.length < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1).join('') === b.slice(i).join('');
  if (a.length < b.length) return b.slice(i + 1).join('') === a.slice(i).join('');
  if (a.slice(i + 1).join('') === b.slice(i + 1).join('')) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2).join('') === b.slice(i + 2).join('');
}

async function indexedSuggestion(query: string, primary?: ResolvedTmdbKeyword, onLookup?: () => void) {
  if (!currentThemeSnapshot() || typeof query !== 'string' || query.length > 512) return null;
  const phrase = keywordSpelling(query);
  const localized = localizedTopic(phrase);
  const subject = localized ? foldLatinAccents(normalizeTmdbKeywordName(localized.literal))
    : pluralSubject(phrase) ?? (prefix.test(phrase) ? phrase.replace(prefix, '') : '');
  // Bare titles, IDs, short words and punctuation-only searches stay entirely local.
  if (!subject || subject.length > 64 || !/^[\p{L} ]+$/u.test(subject) || !/\p{L}{6}/u.test(subject) ||
      !searchable(subject, false)) return null;
  onLookup?.();
  const ids = await elasticThemes.candidates(subject, !!localized);
  if (!ids.length) return null;
  const lookup = await tmdbKeywordLookup();
  const found: ResolvedTmdbKeyword[] = [];
  for (const id of ids) {
    const topic = await resolveTmdbKeywordById(id);
    if (!topic) return null;
    const label = keywordSpelling(topic.label);
    if (!searchable(label, false)) continue;
    if (oneLetterEdit(subject, label) ||
        (localized && translatedThemeTerms(label).some(term => oneLetterEdit(subject, term)))) {
      found.push(topic);
    }
  }
  return chooseSuggestion(found, lookup, primary);
}

export async function movieThemeSpellingSuggestion(query: string, primary?: ResolvedTmdbKeyword, onLookup?: () => void) {
  const indexed = await indexedSuggestion(query, primary, onLookup).catch(() => null);
  return indexed ?? similarMovieTheme(query, primary);
}

// Only the subject as typed can become a title search, never a keyword label.
export function originalThemeSubject(query: string): string | null {
  const subject = query.trim().match(/^(.+?)\s+(?:movies|films)[.?!]*$/iu)?.[1];
  if (!subject || prefix.test(keywordSpelling(query))) return null;
  return subject;
}

export function matchesThemeSubject(subject: string, keyword: ResolvedTmdbKeyword): boolean {
  const key = keywordSpelling(subject);
  const label = keywordSpelling(keyword.label);
  return key === label || singulars(key).includes(label);
}
