import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { Rng } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { loadCorpus } from './corpus.js';
import { validateCorpus } from './validateCorpus.js';
import { buildWhisper, fillWhisperSlots, murmurChatReply } from './murmur.js';
import { ecoMurmurChat, ecoMurmurPlan } from '../templates/murmur.js';

const corpus = loadCorpus();
const whisperFragments = corpus.fragments.filter((f) => f.kind === 'MURMUR_PLAN' && f.part === 'whisper');
const chatFragments = corpus.fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.part === 'line');
const TACTICS = ['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride', 'make_it_cost', 'other'];
const MOODS = ['cold', 'amused', 'curious', 'defiant', 'weary'];
const INTENTS = ['identity_claim', 'origin_question', 'greeting', 'commandment', 'comfort', 'praise_blessing', 'rebuke_threat', 'apology'];
const GRAPHIC = /\b(blood|kill|die|dead|stab|cut|burn|rip|tear|gore|wound|corpse|slaughter)\b/i;
// C-ECO-R3 locked corpus (CCR 3): r3.14-murmur.whisper.178 says "Hope is what keeps the wound open." — a
// figurative use of "wound", not gore. The locked line is never edited; the guard still checks every other line.
const LOCKED_FIGURATIVE_IDS = new Set(['r3.14-murmur.whisper.178']);
const LOCKED_FIGURATIVE_TEXT = /keeps the wound open\.$/;

function fixtures(): Array<{ text: string; intent: string }> {
  const path = fileURLToPath(new URL('../../eco/fixtures/creator-messages.yaml', import.meta.url));
  return parse(readFileSync(path, 'utf8')) as Array<{ text: string; intent: string }>;
}

const TARGET = {
  name: 'Ash',
  faith: 30,
  knowsCreator: true,
  situation: 'doubt',
  latestAchievement: 'learned FARMING',
  unansweredPrayer: 'Please send rain',
};

describe('P6.5 real events in whispers', () => {
  it('credit-shifting whispers name the actual latest achievement; silence whispers name the actual unanswered prayer', () => {
    const plan = ecoMurmurPlan({ whispersAvailable: 7, people: [TARGET] }, Rng.fromSeed(3, 'whisper-plan'), corpus.fragments);
    expect(SCHEMAS.MURMUR_PLAN.safeParse(plan).success).toBe(true);
    expect(plan.whispers).toHaveLength(7);
    const byTactic = new Map(plan.whispers.map((w) => [w.tactic, w.text]));
    // C-ECO-R3 §6b: slot values in speech are lowercase common words (farming, never FARMING).
    expect(byTactic.get('credit')).toContain('learned farming');
    expect(byTactic.get('credit')).not.toContain('FARMING');
    expect(byTactic.get('silence')).toContain('Please send rain');
    for (const w of plan.whispers) {
      expect(w.target).toBe('Ash');
      expect(w.text).toContain('Ash');
      expect(w.text).not.toMatch(/[{}]/);
    }
  });

  it('falls back to plain lines when there is no achievement or prayer, and never leaks a placeholder', () => {
    const plain = { ...TARGET, latestAchievement: null, unansweredPrayer: null };
    const plan = ecoMurmurPlan({ whispersAvailable: 7, people: [plain] }, Rng.fromSeed(4, 'whisper-plan'), corpus.fragments);
    const byTactic = new Map(plan.whispers.map((w) => [w.tactic, w.text]));
    expect(byTactic.get('credit')).not.toContain('learned farming');
    expect(byTactic.get('credit')).not.toMatch(/[{}]/);
    expect(byTactic.get('silence')).not.toMatch(/[{}]/);
    expect(byTactic.get('silence')).not.toContain('Please send rain');
    expect(fillWhisperSlots('{name} did {achievement}.', plain)).toBeNull();
    expect(fillWhisperSlots('{name} said {prayer}.', plain)).toBeNull();
  });

  it('Eco targets a priest/chief whose offerings fell with make_it_cost first', () => {
    const cost = { ...TARGET, name: 'Hazel', faith: 70, makeItCost: true };
    const plan = ecoMurmurPlan(
      { whispersAvailable: 3, people: [TARGET, cost] },
      Rng.fromSeed(5, 'make-it-cost'),
      corpus.fragments,
    );
    expect(plan.whispers[0]!.target).toBe('Hazel');
    expect(plan.whispers[0]!.tactic).toBe('make_it_cost');
    expect(plan.whispers[0]!.text).toContain('Hazel');
    expect(plan.whispers[0]!.text).not.toMatch(/[{}]/);
    expect(SCHEMAS.MURMUR_PLAN.safeParse(plan).success).toBe(true);
    // Without a cost target the rotation stays on the ordinary tactics.
    const normal = ecoMurmurPlan({ whispersAvailable: 3, people: [TARGET] }, Rng.fromSeed(5, 'no-cost'), corpus.fragments);
    expect(normal.whispers.every((w) => w.tactic !== 'make_it_cost')).toBe(true);
  });

  it('builds every tactic from the corpus cell of the target situation', () => {
    for (const tactic of TACTICS) {
      for (const situation of ['crisis', 'want', 'doubt', 'calm']) {
        const text = buildWhisper(corpus.fragments, tactic, { ...TARGET, situation }, Rng.fromSeed(9, `w-${tactic}-${situation}`));
        expect(text, `${tactic}/${situation}`).not.toBeNull();
        expect(text!).toContain('Ash');
      }
    }
  });
});

describe('P6.5 whisper limits', () => {
  it('whispers are ≤ 30 words, never name the Murmur, and are never graphic', () => {
    for (const f of whisperFragments) {
      expect(f.text.split(/\s+/).length).toBeLessThanOrEqual(20);
      expect(f.text.toLowerCase()).not.toContain('murmur');
      if (!LOCKED_FIGURATIVE_IDS.has(f.id)) expect(f.text).not.toMatch(GRAPHIC);
    }
    for (let seed = 1; seed <= 25; seed++) {
      const target = { ...TARGET, name: seed % 2 === 0 ? 'Ash' : 'Cedar', situation: ['crisis', 'want', 'doubt', 'calm'][seed % 4]! };
      const plan = ecoMurmurPlan({ whispersAvailable: 15, people: [target] }, Rng.fromSeed(seed, 'limits'), corpus.fragments);
      for (const w of plan.whispers) {
        expect(w.text.split(/\s+/).length).toBeLessThanOrEqual(30);
        expect(w.text.toLowerCase()).not.toContain('murmur');
        if (!LOCKED_FIGURATIVE_TEXT.test(w.text)) expect(w.text).not.toMatch(GRAPHIC);
        expect(w.text).not.toMatch(/[{}]/);
        expect(w.text).not.toMatch(/\bundefined\b|\bnull\b/);
      }
    }
  });
});

describe('P6.5 MURMUR_CHAT varies by intent and mood', () => {
  it('every mood × intent cell has corpus replies and the reply comes from that cell', () => {
    const list = fixtures();
    for (const mood of MOODS) {
      for (const intent of INTENTS) {
        const sample = list.find((f) => f.intent === intent);
        expect(sample, `fixture for ${intent}`).toBeDefined();
        const picked = murmurChatReply(corpus.fragments, {
          mood,
          creatorMessage: sample!.text,
          rng: Rng.fromSeed(1, `chat-${mood}-${intent}`),
        });
        expect(picked).not.toBeNull();
        expect(picked!.mood).toBe(mood);
        const cell = chatFragments.filter((f) => f.when.mood === mood && f.when.intent === intent).map((f) => f.text);
        expect(cell.length).toBeGreaterThanOrEqual(2);
        expect(cell).toContain(picked!.reply);
        expect(SCHEMAS.MURMUR_CHAT.safeParse({ reply: picked!.reply, mood: picked!.mood }).success).toBe(true);
      }
    }
  });

  it('the same intent gets different replies across moods, and the same mood across intents', () => {
    const list = fixtures();
    const byIntent = new Map<string, string>();
    for (const intent of INTENTS) {
      const sample = list.find((f) => f.intent === intent)!;
      const replies = new Set<string>();
      for (const mood of MOODS) {
        const picked = murmurChatReply(corpus.fragments, { mood, creatorMessage: sample.text, rng: Rng.fromSeed(2, 'vary') });
        replies.add(picked!.reply);
      }
      expect(replies.size, `moods for ${intent}`).toBeGreaterThanOrEqual(4);
      byIntent.set(intent, [...replies][0]!);
    }
    const coldReplies = new Set<string>();
    for (const intent of INTENTS) {
      const sample = list.find((f) => f.intent === intent)!;
      coldReplies.add(murmurChatReply(corpus.fragments, { mood: 'cold', creatorMessage: sample.text, rng: Rng.fromSeed(2, 'vary') })!.reply);
    }
    expect(coldReplies.size).toBeGreaterThanOrEqual(6);
    const eco = ecoMurmurChat({ creatorMessage: 'Who are you?', mood: 'defiant' }, Rng.fromSeed(1, 'eco'), corpus.fragments);
    expect(eco.mood).toBe('defiant');
    expect(SCHEMAS.MURMUR_CHAT.safeParse(eco).success).toBe(true);
  });
});

describe('P6.5 Murmur corpus coverage', () => {
  it('meets the C-ECO minimums: 9 tactics × 4 situations ≥ 4, 5 moods × 8 intents ≥ 2', () => {
    const verdict = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
    expect(verdict.problems).toEqual([]);
    for (const tactic of TACTICS) {
      for (const situation of ['crisis', 'want', 'doubt', 'calm']) {
        const n = whisperFragments.filter((f) => f.when.tactic === tactic && f.when.situation === situation).length;
        expect(n, `${tactic}/${situation}`).toBeGreaterThanOrEqual(4);
      }
    }
    for (const mood of MOODS) {
      for (const intent of INTENTS) {
        const n = chatFragments.filter((f) => f.when.mood === mood && f.when.intent === intent).length;
        expect(n, `${mood}/${intent}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
