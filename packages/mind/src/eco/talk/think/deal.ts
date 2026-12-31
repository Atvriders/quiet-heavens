import { VOICE_WORKS, thingText, type ActionKind, type VoiceWork } from '@qh/contracts';
import { wordsOf } from '../../nlu/intent.js';
import type { Answerer, Knowing } from './core.js';
import { belief, daysAgo, hurting, is, needs, say, thisDay } from './core.js';
import { askedWonder, deedText, doText } from '../words.js';

const TARGETS: ReadonlyArray<readonly [RegExp, string]> = [[/\bsea|ocean|beach\b/, 'sea'], [/\briver|stream\b/, 'river'], [/\blake\b/, 'lake'], [/\bspring|well\b/, 'spring'], [/\bhut|house\b/, 'hut'], [/\bberr(?:y|ies)\b/, 'berry_bush'], [/\bfruit\b/, 'fruit_tree'], [/\broots?\b/, 'roots']];

/** C-DEAL: the thing a request in a bargain is aimed at, and its words in an answer. */
export function askedTarget(
  k: Knowing, message: string, act: { kind: ActionKind; aim: 'person' | 'place' | null }, p: { name: string } | null,
): string | null {
  const lower = message.toLowerCase();
  const text = wordsOf(message).words.join(' ');
  const place = k.talk.world.places.find((x) => lower.includes(x.name.toLowerCase().replace(/^the /, '')))?.name ?? null;
  return act.aim === 'person' || (p && !place) ? p?.name ?? null : place ?? TARGETS.find(([re]) => re.test(text))?.[1] ?? null;
}
/** C-DEAL: what they do for their part, and what they have done. */
export function dealDo(act: ActionKind, target: string | null, p: { name: string } | null): string {
  if (act === 'BUILD' && target) return `${doText('BUILD')} ${thingText(target)}`;
  return doText(act, p?.name ?? null);
}
export const dealDeed = (act: ActionKind, target: string | null, p: { name: string } | null): string =>
  act === 'BUILD' && target ? `built ${thingText(target)}` : deedText(act, p?.name ?? null);
export const workOption = (requested: VoiceWork, known: readonly string[]): { readonly kind: VoiceWork; readonly needs: readonly string[] } | null =>
  (VOICE_WORKS[requested] as ReadonlyArray<{ readonly kind: VoiceWork; readonly needs: readonly string[] }>).find((o) => o.needs.every((d) => known.includes(d))) ?? null;

const HELPS: Partial<Record<ActionKind, readonly string[]>> = {
  EAT: ['satiety'], FORAGE: ['satiety'], FISH: ['satiety'], HUNT: ['satiety'], HARVEST: ['satiety'], COOK: ['satiety'], DRINK: ['hydration'], SIT_BY_WATER: ['hydration'], SLEEP: ['energy'], REST: ['energy'], WARM: ['warmth'], MAKE_FIRE: ['warmth'],
};
const NIGHT_WORK = new Set<ActionKind>(['SLEEP', 'REST', 'PRAY', 'OBSERVE_SKY', 'WARM', 'MAKE_FIRE', 'EAT', 'DRINK', 'TALK', 'TELL_STORY', 'TEND_FIRE', 'CARE']);
const night = (k: Knowing): boolean => k.talk.world.timeOfDay === 'night';

/** C-DEAL §2: the same as `willing`, with half of its usual "no": a deal gives them something too. */
export function willingForDeal(k: Knowing, act: ActionKind, skill: string | null, to = false): string {
  const n = needs(k);
  const lack = to ? null : k.talk.lacks.find((l) => l.act === act)?.lack ?? null;
  if ((skill && !k.me.knowledge.some((d) => d === skill)) || lack === 'how') return 'no_skill';
  if (((act === 'HUNT' || act === 'CLIMB') && !['adult', 'elder', 'adolescent'].includes(k.me.stage)) || lack === 'young') return 'child';
  const lacks = n ? (['hydration', 'satiety', 'energy', 'warmth'] as const).filter((x) => n[x] < 22 && !HELPS[act]?.includes(x)) : [];
  if (lacks.length > 0 || (k.facts?.ill && !NIGHT_WORK.has(act))) return 'need';
  if (lack && lack !== 'late') return lack;
  const no = ({ devoted: 0.03, unsure: 0.16, doubting: 0.55 }[belief(k)] + (is(k, 'pride') ? 0.06 : 0) - (is(k, 'empathy') ? 0.05 : 0)) * 0.5;
  const hurt = hurting(k) > 0 && belief(k) !== 'devoted';
  if (thisDay(k, `willing|${act}`) < no + (hurt ? 0.25 : 0)) return hurt ? 'hurt' : 'no';
  const today = k.talk.life.find((m) => m.kind === 'errand' && m.thing === act && daysAgo(k, m.tick) === 0 && m.count !== 0);
  if (today) return 'busy';
  return lack === 'late' || ((night(k) || k.facts?.doing?.act === 'SLEEP') && !NIGHT_WORK.has(act)) ? 'later' : 'yes';
}

/** C-DEAL §5: what was agreed between them and the voice stands in every "Do we have a deal?". */
const deal: Answerer = (u, k) => {
  const d = k.talk.deal;
  if (u.facet === 'why') return [say({ ...u, facet: 'what' }, 'no')];
  // "Forget our deal", after they have done their part.
  if (d?.done && u.facet === 'next') return [say(u, 'late', { thing: askedWonder(d.wonder) })];
  const last = k.talk.lastDeal;
  if (!d && last && daysAgo(k, last.tick) <= 30) {
    // It is over, but nobody has forgotten it yet.
    if (last.ended === 'off') return [say({ ...u, facet: 'is' }, 'off')];
    const target = last.act === 'BUILD' ? null : last.who;
    return [say({ ...u, facet: 'next' }, { kept: 'kept', broken: 'late', failed: 'failed' }[last.ended], { do: dealDo(last.act, target, last.who ? { name: last.who } : null), thing: askedWonder(last.wonder) })];
  }
  if (!d) return [say({ ...u, facet: 'is' }, 'none')];
  const target = d.act === 'BUILD' ? null : d.who;
  return [say({ ...u, facet: 'is' }, 'open', { do: dealDo(d.act, target, d.who ? { name: d.who } : null), thing: askedWonder(d.wonder) })];
};
export const DEAL: Readonly<Record<string, Answerer>> = { deal };
