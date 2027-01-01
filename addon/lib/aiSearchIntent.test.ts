// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPrompt, parseAIResponse } from '../utils/gemini-service';
import { aiSearchPreviews } from '../utils/aiSearchIntent';

const suggestion = { type: 'movie', title: 'Arrival', year: 2016 };
const other = { type: 'series', title: 'The Expanse', year: 2015 };
const query = 'Ningependa kutazama filamu inayofanana na Interstellar';
const hint = { searchIntent: 'descriptive', requestPhrase: 'Ningependa kutazama filamu' };
const reply = JSON.stringify([{ ...suggestion, ...hint }, other]);

test('only the mixed search prompt requests intent and legacy arrays still work', () => {
  for (const mode of [false, 'context', 'gemini'] as const) {
    assert.match(buildPrompt(query, 'mixed', 20, mode), /"requestPhrase"/);
    assert.doesNotMatch(buildPrompt(query, 'movie', 20, mode), /"requestPhrase"/);
  }
  assert.deepEqual(parseAIResponse(JSON.stringify([suggestion, other]), 'mixed', query), [suggestion, other]);
  assert.deepEqual(parseAIResponse(reply, 'mixed'), [suggestion, other]);
  assert.deepEqual(parseAIResponse(reply, 'movie', query), [suggestion, other]);
  for (const reason of ['stop', 'STOP']) {
    assert.equal(parseAIResponse(reply, 'mixed', query, reason)[0].searchIntent, 'descriptive');
  }
  for (const reason of ['length', 'MAX_TOKENS', 'SAFETY']) {
    assert.deepEqual(parseAIResponse(reply, 'mixed', query, reason), [suggestion, other]);
  }
});

test('the first result can supply a literal request cue across languages and scripts', () => {
  for (const [text, requestPhrase] of [
    [query, hint.requestPhrase],
    ['films qui ressemblent à Interstellar', 'films qui ressemblent à'],
    ['أريد أفلاما مثل إنترستيلار', 'أريد أفلاما'],
    ['मुझे अंतरिक्ष की फिल्में दिखाओ', 'फिल्में दिखाओ'],
    ['推荐和星际穿越类似的电影', '推荐'],
    ['宇宙の映画をおすすめして', 'おすすめして'],
    ['อยากดูหนังเหมือนอินเตอร์สเตลลาร์', 'อยากดูหนัง'],
  ]) {
    const raw = JSON.stringify([{ ...suggestion, ...hint, requestPhrase, arbitrary: text }, other]);
    assert.deepEqual(parseAIResponse(raw, 'mixed', text), [{ ...suggestion, searchIntent: 'descriptive' }, other], text);
  }
});

test('ordinary and ambiguous replies remain distinct', () => {
  for (const [text, searchIntent, requestPhrase] of [
    ['Arrival', 'ordinary', undefined],
    ['películas de navidad', 'ambiguous', 'películas de'],
  ]) {
    const raw = JSON.stringify([{ ...suggestion, searchIntent, requestPhrase }]);
    assert.deepEqual(parseAIResponse(raw, 'mixed', text), [{ ...suggestion, searchIntent }]);
  }
});

test('invalid, ungrounded and topic-only evidence cannot boost a search', () => {
  for (const searchIntent of ['descriptive', 'ambiguous']) {
    for (const [text, requestPhrase] of [
      [query, undefined], [query, 123], [query, {}], [query, ''], [query, query],
      [query, 'Ningependa KUTAZAMA'], [query, 'Show me'], [query, 'Ningependa kutaza'],
      [query, 'Interstellar'], ['White Christmas', 'Christmas'], ['Arrival', 'Arrival'],
      ['The Expanse sequel', 'The Expanse'], ['films sur 2002', 'films sur'],
      ['show me arrival', 'show me '], ['星际穿越', '星际穿越'],
    ] as const) {
      const raw = JSON.stringify([{ ...suggestion, searchIntent, requestPhrase }, other]);
      assert.deepEqual(parseAIResponse(raw, 'mixed', text), [suggestion, other], text);
    }
  }
  const movie = { ...suggestion, title: 'In the Mood for Love', ...hint, requestPhrase: 'in the mood' };
  assert.equal(parseAIResponse(JSON.stringify([movie]), 'mixed', 'in the mood for love?')[0].searchIntent, undefined);
});

test('malformed, conflicting or unknown hints preserve usable suggestions without intent', () => {
  for (const raw of [
    'Here you go ' + reply, reply.slice(0, -1), '```json\n' + reply + '\n```',
    JSON.stringify([suggestion, { ...other, ...hint }]),
    JSON.stringify([{ ...suggestion, ...hint }, { ...other, searchIntent: 'ordinary' }]),
    JSON.stringify([{ ...suggestion, ...hint }, null, other]),
    JSON.stringify([{ ...suggestion, ...hint, year: '2016' }, other]),
    JSON.stringify([{ ...suggestion, ...hint, searchIntent: 'priority' }, other]),
  ]) {
    assert.deepEqual(parseAIResponse(raw, 'mixed', query), [suggestion, other]);
  }
});

test('every surviving preview gets only the enum and shared title metadata stays unchanged', () => {
  const first = parseAIResponse(reply, 'mixed', query)[0];
  // The first suggestion may have disappeared during TMDB matching or filtering.
  const shared = Object.freeze({ id: 'tt3230854', name: other.title });
  const results = aiSearchPreviews([shared], first.searchIntent);
  assert.deepEqual(results, [{ ...shared, searchIntent: 'descriptive' }]);
  assert.notEqual(results[0], shared);
  assert.deepEqual(aiSearchPreviews([shared]), [{ id: 'tt3230854', name: other.title }]);
  assert.deepEqual(aiSearchPreviews([], first.searchIntent), []);
});
