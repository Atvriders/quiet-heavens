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

/** The hand-written files hold one JSON object per line, which is read a hundred times faster than YAML. */
function perLine(text: string): unknown[] | null {
  const lines = text.split('\n').filter((line) => line.trim() && !line.startsWith('#'));
  return lines.length > 0 && lines.every((line) => line.startsWith('- {"')) ? lines.map((line) => JSON.parse(line.slice(2)) as unknown) : null;
}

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
    const parsed = perLine(text) ?? (parse(text) as unknown);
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

/**
 * r5: what can happen to people in the simulation, and to whom: "mob to_me" is a mob that comes for them, "mob by_me" one
 * that they called. Each needs lines to remember, to say and to think.
 */
export const REACT_MOMENTS = [
  'death', 'birth', 'discovery', 'bond', 'whisper', 'miracle', 'healing', 'voice_true', 'sighting', 'prophecy', 'prophecy_end',
  'messenger', 'rule_broken', 'split', 'persecution', 'idol', 'temple', 'mob to_me', 'mob by_me',
  'sign_seen', 'herald_idea', 'recitation', 'ship_built', 'copy_error_found', 'copy_error_found by_me',
  'messenger_denounced', 'messenger_denounced to_me', 'messenger_denounced by_me', 'missionary_preached', 'missionary_preached by_me',
  'taken_to_serve', 'taken_to_serve to_me', 'taken_to_serve by_me', 'made_servants', 'made_servants to_me', 'made_servants by_me',
  'household_punished', 'household_punished to_me', 'rescued', 'rescued to_me', 'rescued by_me',
] as const;
/**
 * r6 C-WONDERS / C-REFUGE: what round 6 adds. A moment without a single line of its own is still being written: people then
 * get a line that fits any moment. As soon as there is one, it needs as many as the others (validateCorpus).
 */
export const NEW_REACT_MOMENTS = [
  'storm_called', 'dry_spell', 'dark_noon', 'guiding_light', 'rainbow', 'spring', 'dry_way', 'great_water', 'water_falls',
  'good_harvest', 'plenty', 'wonder_tree', 'herd_comes', 'wolves_turn', 'lightning', 'quake', 'child_promised to_me',
  'eyes_opened to_me', 'dream_sent to_me', 'shielded to_me',
  'water_warning', 'home_lost to_me', 'came_aboard to_me', 'let_in to_me', 'turned_away to_me', 'turned_away by_me', 'land_back',
] as const;
/** r6 C-ECO-R6: the other new lines. Each of these is open until it has its first line; then it needs as many as validateCorpus says. */
export const NEW_REASONS = [
  'great_water build_ship', 'great_water build_house', 'great_water carry_up', 'great_water stay',
  'door_rule everyone', 'door_rule own_people', 'door_rule same_belief', 'door_rule helpers',
] as const;
export const WATER_TIMES = ['before', 'during', 'after'] as const;
/** what the Creator says about it: that it comes, that it never comes again, that the door should be opened */
export const WATER_MESSAGES = ['great_water', 'no_flood', 'open_door'] as const;
export const WATER_TACTICS = ['fear', 'grievance', 'tangible'] as const;
/** r5: talk with the one whom the topic is about */
export const TALK_WITH_ONE = ['to_messenger', 'to_prophet'] as const;

export const COVERAGE_TOPICS = [
  'shared_need', 'food', 'weather', 'season', 'place', 'recent_event', 'voice',
  'child', 'work', 'story', 'idol', 'messenger', 'grief', 'gossip',
  'temple', 'offering', 'prophecy', 'split', 'mob', 'defence', 'inscription',
] as const;

export const COVERAGE_RELATIONSHIPS = [
  'partner', 'parent', 'child', 'sibling', 'friend', 'rival', 'neighbour', 'stranger', 'other_people',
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

export const TOTAL_FRAGMENTS_MIN = 16000;
