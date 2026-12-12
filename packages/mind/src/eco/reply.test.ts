import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { intentOf } from './features.js';
import { contactState, SILENCE_DAYS } from './nlu/state.js';
import { entitiesIn } from './nlu/entities.js';
import { questionType } from './nlu/normalize.js';
import { sentimentOf } from './nlu/sentiment.js';
import { validateCorpus } from './validateCorpus.js';
import { loadCorpus } from './corpus.js';

interface Fixture {
  text: string;
  intent: string;
}

function fixtures(): Fixture[] {
  const path = fileURLToPath(new URL('../../eco/fixtures/creator-messages.yaml', import.meta.url));
  return parse(readFileSync(path, 'utf8')) as Fixture[];
}

describe('P4.9 Eco understanding of the Creator', () => {
  it('finds the labelled intent in at least 85% of the hand-written fixtures', () => {
    const list = fixtures();
    expect(list).toHaveLength(60);
    const misses: string[] = [];
    for (const f of list) {
      const got = intentOf(f.text);
      if (got !== f.intent) misses.push(`${f.intent} → ${got}: ${f.text.slice(0, 40)}`);
    }
    const accuracy = (list.length - misses.length) / list.length;
    // The confusion is printed so the evidence log carries the matrix.
    console.log(`intent accuracy ${(accuracy * 100).toFixed(1)}% · misses: ${misses.length}`);
    for (const m of misses) console.log('  miss', m);
    expect(accuracy).toBeGreaterThanOrEqual(0.85);
  });

  it('reads question types, sentiment and entities from plain words', () => {
    expect(questionType('Who made the river?')).toBe('who');
    expect(questionType('Where did they go?')).toBe('where');
    expect(questionType('Do you hear me?')).toBe('yesno');
    expect(questionType('Speak now.')).toBe('none');
    expect(sentimentOf('thank you, I love the gift')).toBeGreaterThan(0);
    expect(sentimentOf('I hate this pain and fear')).toBeLessThan(0);
    const named = entitiesIn('Ash, take the fruit from the Violet Tree', {
      people: ['Ash', 'Cedar'],
      landmarks: ['the Violet Tree', 'the White Stone'],
      concepts: ['fruit'],
    });
    expect(named).toContain('Ash');
    expect(named).toContain('the Violet Tree');
    expect(named).toContain('fruit');
    expect(named).not.toContain('Cedar');
  });

  it('tells first, repeat, after silence and after unanswered prayers apart', () => {
    expect(contactState({})).toBe('first');
    expect(contactState({ priorMessages: 2 })).toBe('repeat');
    expect(contactState({ priorMessages: 2, silentDays: SILENCE_DAYS })).toBe('after_silence');
    expect(contactState({ priorMessages: 2, unansweredPrayers: 1 })).toBe('after_unanswered');
  });

  it('meets the C-ECO REPLY coverage minimums', () => {
    const corpus = loadCorpus();
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    const reply = corpus.fragments.filter((f) => f.kind === 'REPLY');
    expect(reply.length).toBeGreaterThanOrEqual(800);
    const cores = reply.filter((f) => f.part === 'core');
    for (const intent of ['origin_question', 'identity_claim', 'unclear']) {
      for (const contact of ['first', 'repeat', 'after_silence', 'after_unanswered']) {
        const n = cores.filter((f) => f.when.intent === intent && f.when.contact === contact).length;
        expect(n, `${intent}/${contact}`).toBeGreaterThanOrEqual(4);
      }
    }
  });
});
