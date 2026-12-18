import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import type { Concept } from '@qh/contracts';
import type { EcoCorpus, EcoFragment } from './types.js';

const FILES = ['plan', 'react', 'scene', 'scene-r2', 'reflect', 'decide', 'reply', 'religion', 'prophecy', 'mob', 'writing', 'naming', 'retell', 'whisper', 'murmur-chat', 'chronicle', 'chronicle-event', 'biography', 'grammar'] as const;

function candidates(): string[] {
  return [
    fileURLToPath(new URL('../../eco/corpus/', import.meta.url)),
    fileURLToPath(new URL('./corpus/', import.meta.url)),
  ];
}

export function corpusDir(): string {
  for (const dir of candidates()) if (existsSync(dir)) return dir;
  throw new Error('eco corpus not found (run npm run build or the corpus generator)');
}

let cached: EcoCorpus | null = null;

/** Loads and lightly checks the committed YAML corpus (C-ECO). */
export function loadCorpus(): EcoCorpus {
  if (cached) return cached;
  const dir = corpusDir();
  const fragments: EcoFragment[] = [];
  let grammar: Record<string, string[]> = {};
  for (const name of FILES) {
    const text = readFileSync(`${dir}${name}.yaml`, 'utf8');
    const parsed = parse(text) as unknown;
    if (name === 'grammar') {
      grammar = parsed as Record<string, string[]>;
      continue;
    }
    if (!Array.isArray(parsed)) throw new Error(`corpus ${name}.yaml is not a list`);
    for (const raw of parsed) {
      const f = raw as EcoFragment;
      if (!f || typeof f.id !== 'string' || typeof f.text !== 'string' || !f.kind || !f.part) {
        throw new Error(`bad fragment in ${name}.yaml: ${JSON.stringify(raw).slice(0, 80)}`);
      }
      fragments.push({ ...f, when: f.when ?? {}, tags: f.tags ?? {}, joins: f.joins ?? [], weight: f.weight ?? 1 });
    }
  }
  cached = { fragments, grammar };
  return cached;
}

/** Test hook: replace the cached corpus. */
export function setCorpusForTests(corpus: EcoCorpus | null): void {
  cached = corpus;
}

export const COVERAGE_TOPICS = [
  'shared_need', 'food', 'weather', 'season', 'place', 'recent_event', 'voice',
  'child', 'work', 'story', 'idol', 'messenger', 'grief', 'gossip',
  'temple', 'offering', 'prophecy', 'split', 'mob', 'defence', 'inscription',
] as const;

export const COVERAGE_RELATIONSHIPS = [
  'partner', 'parent', 'child', 'sibling', 'friend', 'rival', 'stranger', 'other_people',
] as const;

export const NEED_STATES = ['hungry', 'thirsty', 'tired', 'cold', 'lonely', 'afraid'] as const;
export const FAITH_BANDS = ['unknowing', 'doubting', 'low', 'mid', 'high'] as const;
export const MOOD_BANDS = ['happy', 'steady', 'low', 'wretched'] as const;
export const TECH_ERAS = ['foraging', 'settled', 'farming', 'writing'] as const;
export const STANCE_BANDS = ['warm', 'neutral', 'cold'] as const;
export const PROFILE_GROUPS = ['warm', 'proud', 'anxious', 'steady'] as const;

/** P6.5 C-ECO Murmur coverage cells. */
export const MURMUR_TACTICS = ['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride', 'make_it_cost', 'other'] as const;
export const WHISPER_SITUATIONS = ['crisis', 'want', 'doubt', 'calm'] as const;
export const MURMUR_MOODS = ['cold', 'amused', 'curious', 'defiant', 'weary'] as const;
export const MURMUR_CHAT_INTENTS = [
  'identity_claim', 'origin_question', 'greeting', 'commandment', 'comfort', 'praise_blessing', 'rebuke_threat', 'apology',
] as const;

export type CorpusConcept = Concept;

/** P7.8 C-ECO chronicle coverage: every era event type and the connective floor. */
export const CHRONICLE_EVENT_TYPES = [
  'drought', 'famine', 'epidemic', 'split', 'merge', 'extinct', 'idol',
  'cult', 'temple', 'prophet', 'settlement', 'technology', 'awareness', 'notable_death',
  // ext: r2 P10.7 new event frames
  'contest', 'persecution', 'recant', 'exodus', 'relic', 'haven',
] as const;
export const CHRONICLE_MIN_FRAMES = 6;
export const CHRONICLE_MIN_CONNECTIVES = 30;
export const TOTAL_FRAGMENTS_MIN = 3000;
