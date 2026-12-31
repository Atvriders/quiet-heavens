import { Rng, TICKS_PER_DAY, type Facet, type Moment, type MomentKind, type PersonContext, type PersonFacts, type PersonKnown, type TalkFacts } from '@qh/contracts';
import type { EcoWorldView } from '../../types.js';
import { daysBetween } from '../read.js';
import type { TalkData, Thought, Understood } from '../types.js';
import { momentText, whenText } from '../words.js';

/**
 * C-MATTERS: what somebody has to say. An answerer gets what the voice meant and what is true, and returns the thoughts that
 * would be an honest answer, the best one first. Each thought is a cell of matters.txt with the true words for its slots. A
 * thought whose cell has no lines yet is passed over, so an answerer may name cells that nobody has written for.
 */
export interface Knowing {
  talk: TalkFacts;
  me: PersonContext;
  /** needs, home and family (C-ASK) */
  facts: PersonFacts | null;
  view: EcoWorldView;
  data: TalkData;
  message: string;
}
export type Answerer = (u: Understood, k: Knowing) => Thought[];

type More = Partial<Omit<Thought, 'matter' | 'facet' | 'state' | 'slots'>> & { facet?: Facet; matter?: string };
/** One thought about what was asked. */
export const say = (u: Understood, state = 'any', slots: Record<string, string> = {}, more: More = {}): Thought => ({ matter: u.matter, facet: u.facet, state, slots, ...more });

/** 0 to 1; the same for the same person and key for ever, so that what they like today they like tomorrow. */
export const always = (k: Knowing, key: string): number => Rng.fromSeed(k.view.worldSeed >>> 0, `talk|${k.me.id}|${key}`).next();
/** ... and the same for this one day only */
export const thisDay = (k: Knowing, key: string): number => always(k, `${Math.floor((k.talk.tick + 36) / 144)}|${key}`);
export const oneOf = <T>(list: readonly T[], at: number): T => list[Math.min(list.length - 1, Math.floor(at * list.length))]!;

export const is = (k: Knowing, trait: string): boolean => k.talk.nature.includes(trait);
export const when = (k: Knowing, tick: number): string => whenText(k.talk.tick, tick);
export const happened = (k: Knowing, m: Moment): string => momentText(m, k.me.name);
export const needs = (k: Knowing): PersonFacts['needs'] | null => k.facts?.needs ?? null;
export const grown = (k: Knowing): boolean => k.me.stage === 'adult' || k.me.stage === 'elder';

export type Belief = 'devoted' | 'unsure' | 'doubting';
/** How they stand to the voice: from what it has said and done (their stance, C-ATTITUDE), and from their faith. */
export function belief(k: Knowing): Belief {
  const { faith, stance } = k.view;
  const trust = k.facts?.belief?.trust ?? faith / 100;
  if (stance < -0.2) return 'doubting';
  if (stance > 0.15 && (faith >= 60 || (stance > 0.5 && trust >= 0.5))) return 'devoted';
  // The voice is new to them. Most wait and see, but some take nothing on trust.
  const wary = is(k, 'pride') || is(k, 'courage') ? 0.4 : is(k, 'curiosity') || is(k, 'empathy') ? 0.15 : 0.28;
  return faith < 22 && k.talk.voice.times < 4 && always(k, 'takes nothing on trust') < wary ? 'doubting' : 'unsure';
}

/** After so many days one cruel word less hurts. */
const HEALS = 10 * TICKS_PER_DAY;
/** How many cruel things the voice has said to them that still hurt (C-ATTITUDE). */
export function hurting(k: Knowing): number {
  const hurt = k.talk.state?.hurt;
  return hurt ? Math.max(0, hurt.times - Math.floor((k.talk.tick - hurt.tick) / HEALS)) : 0;
}

export type Taste = 'like' | 'plain' | 'fear';
/** What a matter is to them. It stays the same for life, unless something happens (see world.ts). */
export function taste(k: Knowing, matter: string): Taste {
  const kind = k.data.matters.get(matter)?.taste ?? 'even';
  const at = always(k, `taste|${matter}`);
  const [fear, like] = kind === 'scary' ? [0.45, 0.28] : kind === 'sweet' ? [0.05, 0.68] : [0.13, 0.45];
  const afraid = fear * (is(k, 'courage') ? 0.5 : is(k, '-courage') || is(k, 'anxiety') ? 1.5 : 1);
  if (at < afraid) return 'fear';
  return at > 1 - like * (is(k, 'curiosity') ? 1.2 : is(k, '-curiosity') ? 0.8 : 1) ? 'like' : 'plain';
}
export type Mood = 'low' | 'plain' | 'good';
export const mood = (k: Knowing): Mood => (/wretched|low/.test(k.view.moodBand) ? 'low' : /happy/.test(k.view.moodBand) ? 'good' : 'plain');
export type Outlook = 'hopeful' | 'dark' | 'plain';
/** How they see one of the big questions: it is theirs and stays, but a hard time darkens it. */
export function outlook(k: Knowing, matter: string): Outlook {
  const bright = always(k, `view|${matter}`) + (is(k, '-anxiety') || is(k, 'courage') ? 0.12 : 0) - (is(k, 'anxiety') ? 0.15 : 0) + (belief(k) === 'devoted' ? 0.12 : 0) - (mood(k) === 'low' ? 0.18 : 0);
  return bright > 0.55 ? 'hopeful' : bright < 0.25 ? 'dark' : 'plain';
}

export const whoIs = (k: Knowing, id: number | undefined): PersonKnown | null => k.talk.people.find((p) => p.id === id) ?? null;
/** The one the talk is about. */
export const other = (u: Understood, k: Knowing): PersonKnown | null => whoIs(k, u.who[0]);
export const heShe = (p: Pick<PersonKnown, 'name' | 'sex'>): Record<'other' | 'he' | 'him' | 'his', string> =>
  p.sex === 'F' ? { other: p.name, he: 'she', him: 'her', his: 'her' } : { other: p.name, he: 'he', him: 'him', his: 'his' };
/** Whom they have somebody to forgive: an open quarrel first, then whoever they like least. */
export const atOdds = (k: Knowing): PersonKnown | null =>
  k.talk.people.filter((p) => p.alive && (p.open === true || p.liking <= -10)).sort((a, b) => Number(b.open === true) - Number(a.open === true) || a.liking - b.liking || a.id - b.id)[0] ?? null;
export const living = (k: Knowing, tie: PersonKnown['tie']): PersonKnown[] => k.talk.people.filter((p) => p.tie === tie && p.alive);

/** The newest moments of these kinds, the one the talk is about before all others. */
export function moments(k: Knowing, kinds: readonly MomentKind[], who: readonly number[] = []): Moment[] {
  const held = k.talk.state?.moment;
  const list = k.talk.life.filter((m) => kinds.includes(m.kind) && (who.length === 0 || m.who.some((w) => who.includes(w.id))));
  return list.sort((a, b) => Number(b.kind === held?.kind && b.tick === held.tick) - Number(a.kind === held?.kind && a.tick === held.tick) || b.tick - a.tick);
}
/** Their strongest moment of these kinds. */
export const strongest = (k: Knowing, kinds: readonly MomentKind[]): Moment | null =>
  k.talk.life.filter((m) => kinds.includes(m.kind)).sort((a, b) => b.weight - a.weight || b.tick - a.tick)[0] ?? null;
export const daysAgo = (k: Knowing, tick: number): number => daysBetween(tick, k.talk.tick);
/** Is the question about what was just talked about, and not a new one? */
export const goesOn = (u: Understood, k: Knowing): boolean => k.talk.state?.matter === u.matter;
