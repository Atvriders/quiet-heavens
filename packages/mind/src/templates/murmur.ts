import type { Rng } from '@qh/contracts';
import type { EcoFragment, EcoPartRecord } from '../eco/types.js';
import { buildWhisperPart, murmurChatReply, type WhisperTargetInfo } from '../eco/murmur.js';

/**
 * P6.2: the Eco MURMUR_PLAN rule (C-MURMUR) — target the lowest-faith person
 * who knows the Creator and compose whispers from the template bank.
 */

export type MurmurTactic = 'credit' | 'silence' | 'tangible' | 'weather' | 'grievance' | 'fear' | 'pride' | 'make_it_cost' | 'other';

export interface MurmurCandidate extends WhisperTargetInfo {
  name: string;
  faith: number;
  knowsCreator: boolean;
  ageYears?: number;
  /** ext: r2 — priest/chief whose offerings fell >= 40% while followers grew */
  makeItCost?: boolean;
}

/** The template bank: {name} is the target's name; every line is ≤ 30 words. */
export const MURMUR_TEMPLATES: Record<MurmurTactic, readonly string[]> = {
  credit: [
    '{name}, they took the credit for what you did, and no one thanked you.',
    '{name}, you did the hard work and another got the praise.',
    'The others forget what {name} gave them.',
  ],
  silence: [
    '{name}, you have spoken and nothing answered. Say nothing more.',
    '{name}, your prayers fell on quiet air. Why keep asking?',
    'No one heard {name} last time. No one will hear the next time.',
  ],
  tangible: [
    '{name}, there is a fuller basket by the river, and it is not yours.',
    '{name}, the others eat while you go hungry. Take what you need.',
    'Why wait for {name} to be given a share? Take one.',
  ],
  weather: [
    '{name}, a hard sky is coming, and the others will not be ready.',
    '{name}, the wind will turn against us within days. Say so.',
    '{name}, rain is near. Tell them you knew before it came.',
  ],
  grievance: [
    '{name}, you gave the grain away and no one thanked you.',
    '{name}, they whisper behind your back when you pass.',
    'Someone in this camp took from {name} and smiled about it.',
  ],
  fear: [
    '{name}, they fear what you carry. Do not let them take it.',
    '{name}, the others watch you and wait for a mistake.',
    '{name}, no one here is as alone as you are tonight.',
  ],
  pride: [
    '{name}, you were made for more than this field and this fire.',
    '{name}, the others are small beside you. Let them see it.',
    'Why should {name} answer to anyone here?',
  ],
  make_it_cost: [
    '{name}, their gifts are leaving your altar. Count who took them.',
    '{name}, make them fear the cost of following. Write every name.',
    '{name}, a soft hand loses the temple. Let the door be marked.',
  ],
  other: [
    '{name}, something is not right here, and only you have noticed.',
    '{name}, the day was heavier than it should be.',
    '{name}, the others do not understand you.',
  ],
};

const TACTIC_ORDER: MurmurTactic[] = ['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride'];

export function renderWhisperTemplate(template: string, name: string): string {
  const text = template.replaceAll('{name}', name);
  return text.trim();
}

export interface EcoMurmurPlanInput {
  whispersAvailable?: number;
  forecastText?: string;
  people?: MurmurCandidate[];
  /** C-MURMUR-R4 §3: its last 30 whispers, oldest first */
  recentWhispers?: string[];
  /** C-ECO-R4 §7: what anybody alive knows how to do; a whisper never names an unheard-of thing */
  known?: string[];
}

export interface EcoMurmurPlanOut {
  assessment: string;
  whispers: Array<{ target: string; text: string; tactic: MurmurTactic; rationale: string; parts?: EcoPartRecord[] }>;
  notes: string;
}

/**
 * Eco MURMUR_PLAN: target = lowest faith among those who know the Creator
 * (a world with no knowers gets no whispers); tactics rotate through the
 * template bank with the request's own RNG picking the phrasing.
 */
export function ecoMurmurPlan(
  payload: Partial<EcoMurmurPlanInput>,
  rng: Rng,
  fragments?: readonly EcoFragment[],
): EcoMurmurPlanOut {
  const people = Array.isArray(payload.people) ? payload.people : [];
  const knowers = people.filter((p) => p && p.knowsCreator === true && typeof p.name === 'string');
  const pool = knowers.length > 0 ? knowers : [];
  if (pool.length === 0) {
    return { assessment: 'No one here knows the Creator yet. I will wait.', whispers: [], notes: 'No knowers to tempt.' };
  }
  const costTarget = pool
    .filter((p) => p.makeItCost === true)
    .sort((a, b) => (a.faith ?? 0) - (b.faith ?? 0) || a.name.localeCompare(b.name))[0];
  const target = costTarget ?? [...pool].sort((a, b) => (a.faith ?? 0) - (b.faith ?? 0) || a.name.localeCompare(b.name))[0]!;
  const available = Math.max(1, Math.round(Number(payload.whispersAvailable ?? 3)));
  const count = Math.min(available, 15);
  const whispers: EcoMurmurPlanOut['whispers'] = [];
  const said = Array.isArray(payload.recentWhispers) ? [...payload.recentWhispers] : [];
  const known = Array.isArray(payload.known) ? new Set(payload.known) : undefined;
  for (let i = 0; i < count; i++) {
    const tactic: MurmurTactic =
      costTarget && i === 0 ? 'make_it_cost' : TACTIC_ORDER[i % TACTIC_ORDER.length]!;
    // P6.5: the corpus builds whispers from the target's real recent events.
    const fromCorpus = fragments && fragments.length > 0 ? buildWhisperPart(fragments, tactic, target, rng, said, known) : null;
    if (fromCorpus) {
      said.push(fromCorpus.text);
      whispers.push({
        target: target.name,
        text: fromCorpus.text,
        tactic,
        rationale: costTarget
          ? 'a priest or chief whose offerings fell while the messenger gained followers'
          : `the least faithful of those who know the Creator (${Math.round(target.faith)})`,
        parts: fromCorpus.parts,
      });
      continue;
    }
    const bank = MURMUR_TEMPLATES[tactic];
    const template = rng.pick([...bank]);
    whispers.push({
      target: target.name,
      text: renderWhisperTemplate(template, target.name),
      tactic,
      rationale: costTarget
        ? 'a priest or chief whose offerings fell while the messenger gained followers'
        : `the least faithful of those who know the Creator (${Math.round(target.faith)})`,
    });
  }
  const hasRain = /rain weather: (rain|storm|wet)/i.test(payload.forecastText ?? '') || /, rain [1-9]/i.test(payload.forecastText ?? '');
  return {
    assessment: `${target.name} is the weakest in faith among those who know the Creator.`,
    whispers,
    notes: `${target.name} first.${hasRain ? ' Rain is near; the weather hunch will land.' : ''}`,
  };
}

/** A small cold reply bank for the Eco Murmur; P6.5 expands it by intent and mood. */
export const MURMUR_CHAT_BANK: readonly string[] = [
  'You made the sky and then you left us the weather. What do you want me to say?',
  'I do not serve you. I only say what people already fear to think.',
  'You watch, and I whisper. We are not so different, maker.',
  'Ask them why they listen to me before you ask me why I speak.',
  'I am not the storm. I am only the voice that tells them it is coming.',
  'Say what you will. They still hear me when the fire is low.',
];

export interface EcoMurmurChatOut {
  reply: string;
  mood: 'cold' | 'amused' | 'curious' | 'defiant' | 'weary';
}

/**
 * Eco MURMUR_CHAT: a defiant, never-servile answer, deterministic per RNG.
 * With the corpus, the reply varies by the Murmur's mood and the Creator's intent.
 */
export function ecoMurmurChat(
  payload: { creatorMessage?: string; mood?: string; heraldKnown?: boolean; recentReplies?: string[] },
  rng: Rng,
  fragments?: readonly EcoFragment[],
): EcoMurmurChatOut {
  const message = payload.creatorMessage ?? '';
  if (fragments && fragments.length > 0) {
    const picked = murmurChatReply(fragments, {
      mood: payload.mood ?? 'cold',
      creatorMessage: message,
      rng,
      heraldKnown: payload.heraldKnown === true,
      recentReplies: payload.recentReplies,
    });
    if (picked) return { reply: picked.reply, mood: picked.mood as EcoMurmurChatOut['mood'] };
  }
  const moods: Array<EcoMurmurChatOut['mood']> = ['cold', 'amused', 'curious', 'defiant', 'weary'];
  const lower = message.toLowerCase();
  let mood = rng.pick(moods);
  if (/please|beg|sorry|forgive/.test(lower)) mood = 'amused';
  else if (/stop|silence|be quiet|leave them/.test(lower)) mood = 'defiant';
  else if (/who are you|what are you|why/.test(lower)) mood = 'curious';
  const reply = rng.pick([...MURMUR_CHAT_BANK]);
  return { reply, mood };
}
