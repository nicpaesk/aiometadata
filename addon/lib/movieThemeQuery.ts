// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { normalizeTmdbKeywordName, tmdbKeywordLookup, type ResolvedTmdbKeyword } from './tmdb-keyword-index';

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

function uniqueMatch(keys: Iterable<string>, lookup: Lookup): ResolvedTmdbKeyword | null {
  let match: ResolvedTmdbKeyword | null = null;
  for (const key of keys) {
    const found = lookup(key);
    if (!found) continue;
    if (match && found.id !== match.id) return null;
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

// A small, bounded set of exact map probes for explicit theme requests only.
// Never scan the export, drop a word or guess between two different matches.
function* corrections(key: string) {
  if (key.length > 32 || !/^[a-z ]+$/.test(key)) return;
  for (const { 0: word, index } of key.matchAll(/[a-z]{6,}/g)) {
    for (let i = index + 1; i < index + word.length; i++) {
      const left = key.slice(0, i);
      const right = key.slice(i);
      if (key[i] === key[i - 1]) yield left + right.slice(1);
      else yield left.slice(0, -1) + key[i] + key[i - 1] + right.slice(1);
      for (const letter of 'abcdefghijklmnopqrstuvwxyz') yield left + letter + right;
    }
  }
}

const generic = /^(?:(?:movies?|films?)(?: about| with| on| featuring| involving| based on)?|the|of|and|a|an|with|about|featuring|(?:imdb )?tt\d+|tmdb \d+|\d+)$/;
const prefix = /^(?:movies?|films?) (?:about |featuring |with |on |involving |(?=based on ))/;
const suffix = /(?: themed)? (?:movies?|films?)$/;

export async function resolveMovieTheme(query: string): Promise<ResolvedTmdbKeyword | null> {
  const full = normalizeTmdbKeywordName(query);
  if (!full || generic.test(full)) return null;
  const phrase = full.replace(prefix, '');
  const topic = phrase.replace(suffix, '');
  if (!topic || generic.test(topic)) return null;

  // One cold-index budget for the entire query. No external keyword search.
  const lookup = await tmdbKeywordLookup(750).catch(() => null);
  if (!lookup) return null;
  const preferred = (key: string) => {
    const canonical = aliases.get(key);
    return (canonical && lookup(canonical)) || lookup(key);
  };

  // "Home movies" and "silent film" are keywords in their own right.
  for (const key of new Set([full, phrase, topic])) {
    if (key.length < 2) continue;
    const exact = preferred(key);
    if (exact) return exact;
  }

  // Only ignore a leading article in a request such as "films about the
  // second world war", never in a bare movie title.
  const subject = phrase !== full ? topic.replace(/^(?:the|an?) /, '') : topic;
  if (subject.length < 2 || generic.test(subject)) return null;
  if (subject !== topic) {
    const withoutArticle = preferred(subject);
    if (withoutArticle) return withoutArticle;
  }
  const singular = uniqueMatch(singulars(subject), preferred);
  if (singular || full === topic) return singular;
  return uniqueMatch(corrections(subject), lookup);
}
