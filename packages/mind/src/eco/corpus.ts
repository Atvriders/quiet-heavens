import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import type { Concept } from '@qh/contracts';
import type { EcoCorpus, EcoFragment } from './types.js';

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

/**
 * Loads and lightly checks the committed YAML corpus (C-ECO-R3 §1 "Loading").
 * Reads every *.yaml in the folder, grammar first; there is no fixed file list.
 */
export function loadCorpusFrom(dir: string): EcoCorpus {
  const fragments: EcoFragment[] = [];
  let grammar: Record<string, string[]> = {};
  const names = readdirSync(dir)
    .filter((n) => n.endsWith('.yaml'))
    .sort();
  const ordered = ['grammar.yaml', ...names.filter((n) => n !== 'grammar.yaml')];
  for (const file of ordered) {
    if (!names.includes(file)) continue;
    const text = readFileSync(`${dir}/${file}`, 'utf8');
    const parsed = parse(text) as unknown;
    if (file === 'grammar.yaml') {
      grammar = (parsed ?? {}) as Record<string, string[]>;
      continue;
    }
    if (!Array.isArray(parsed)) throw new Error(`corpus ${file} is not a list`);
    for (const raw of parsed) {
      const f = raw as EcoFragment;
      if (!f || typeof f.id !== 'string' || typeof f.text !== 'string' || !f.kind || !f.part) {
        throw new Error(`bad fragment in ${file}: ${JSON.stringify(raw).slice(0, 80)}`);
      }
      fragments.push({ ...f, when: f.when ?? {}, tags: f.tags ?? {}, joins: f.joins ?? [], weight: f.weight ?? 1 });
    }
  }
  return { fragments, grammar };
}

/** Loads and lightly checks the committed YAML corpus (C-ECO). */
export function loadCorpus(): EcoCorpus {
  if (cached) return cached;
  cached = loadCorpusFrom(corpusDir());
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
/** C-ECO-R3 §5 SPEAKER situations (REPLY/situation fragments). */
export const REPLY_SITUATIONS = ['marked', 'burned', 'exiled', 'persecuted', 'haven', 'witnessed_sign', 'servant', 'hunted'] as const;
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
  // ext: r3 C-STRUCTURES / C-CANON / C-KINGDOM corpus mapping
  'sign_seen', 'herald_idea', 'recitation', 'copy_error_found', 'messenger_denounced',
  'missionary_preached', 'taken_to_serve', 'made_servants', 'household_punished', 'rescued', 'ship_built',
] as const;
export const CHRONICLE_MIN_FRAMES = 6;
export const CHRONICLE_MIN_CONNECTIVES = 30;
export const TOTAL_FRAGMENTS_MIN = 3000;
