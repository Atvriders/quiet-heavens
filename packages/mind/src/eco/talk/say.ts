import type { Rng } from '@qh/contracts';
import type { EcoPartRecord } from '../types.js';
import { capitalizeSentences, fillSlots, fixDoubledArticles } from '../grammar.js';
import { stageLimit } from '../voice.js';
import { canSpeakOf, knownTo, namedIn } from '../known.js';
import { always, belief, daysAgo, heShe, is, living, mood, needs, whoIs, type Knowing } from './think/core.js';
import { cellOf } from './think/index.js';
import type { Line, Thought } from './types.js';

/** C-MATTERS: how somebody says a thought. Every sentence is a written line; nothing is cut and nothing is added to it. */

/** An answer has at most this many characters and sentences. */
export const ROOM = { chars: 200, sentences: 3 } as const;
/** A line with more words than this stands alone. */
export const LONG_LINE = 20;
/** Children speak in short sentences; a line that is written for them may be a little longer. */
const CHILD_LINE = 5;
/** ... and so may any line when there is no short one: a child would sooner say something long than something vague. What nobody says in few words, a story for example, may be this long at most. */
const AT_A_STRETCH = 1.7;
const AT_MOST = 3;

export interface Spoken {
  /** the answer of a riddle */
  answer?: string;
  text: string;
  parts: EcoPartRecord[];
}
export const sentencesIn = (text: string): number => text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim()).length;
export const fits = (text: string): boolean => text.length <= ROOM.chars && sentencesIn(text) <= ROOM.sentences;

/** Which tags of a line are true of this person at this moment. */
export function tagsOf(k: Knowing, thought: Thought): ReadonlySet<string> {
  const now = new Set<string>();
  const add = (tag: string, holds: boolean): void => void (holds && now.add(tag));
  add('child', k.me.stage === 'child' || k.me.stage === 'adolescent' || k.me.stage === 'infant');
  add('old', k.me.stage === 'elder');
  add('shy', is(k, '-sociability'));
  add('proud', is(k, 'pride'));
  add('funny', is(k, 'sociability') || always(k, 'funny') < 0.2);
  add('warm', is(k, 'empathy') || belief(k) === 'devoted');
  add('cold', is(k, '-empathy') || k.view.stance < -0.3);
  add('faithful', belief(k) === 'devoted');
  add('doubting', belief(k) === 'doubting');
  add('glad', mood(k) === 'good' && thought.mood !== 'sad');
  add('sad', mood(k) === 'low' || thought.mood === 'sad');
  add('afraid', is(k, 'anxiety') || (needs(k)?.safety ?? 60) < 40);
  add('angry', k.view.stance < -0.4);
  add('first', k.talk.voice.times === 0);
  add('chief', k.me.roles.some((r) => r === 'chief' || r === 'king'));
  return now;
}

/** Words that any line may use when they are true: {people}, {season}, {called}, {partner}, {child}. */
export function commonSlots(k: Knowing): Record<string, string> {
  const partner = living(k, 'partner')[0];
  const child = living(k, 'child')[0];
  const name = k.talk.state?.name;
  return {
    people: k.talk.village.people, season: k.talk.world.season, ...(k.talk.village.village ? { village: k.talk.village.village } : {}), ...(name ? { called: name } : {}),
    ...(partner ? { partner: partner.name } : {}), ...(child ? { child: child.name } : {}),
  };
}

/** {he} {him} {his} for the one person a line names. */
function pronouns(t: Thought, k: Knowing): Record<string, string> {
  const p = whoIs(k, t.who?.[0]);
  if (!p || ![t.slots.who, t.slots.other, t.slots.it].includes(p.name)) return {};
  const { he, him, his } = heShe(p);
  return { he, him, his };
}

/** A line for every request says less than one for this request. */
const SHARED_WEIGHT = 0.4;
interface Choice {
  line: Line;
  text: string;
  weight: number;
}
/** Every line of the cell that this person could say now. */
function choices(t: Thought, k: Knowing, after: string): Choice[] {
  const limit = stageLimit(k.me.stage);
  for (const more of limit === Infinity ? [1] : k.me.stage === 'infant' ? [1, AT_A_STRETCH] : [1, AT_A_STRETCH, AT_MOST]) {
    const found = within(Math.round(limit * more), t, k, after);
    if (found.length > 0) return found;
  }
  return [];
}
/** Is there anything that this person could say to it? */
export const canSay = (t: Thought, k: Knowing): boolean => choices(t, k, '').length > 0;

function within(limit: number, t: Thought, k: Knowing, after: string): Choice[] {
  const tags = tagsOf(k, t);
  const slots = { ...commonSlots(k), ...pronouns(t, k), ...t.slots };
  const known = knownTo(k.me, namedIn(k.message, ...Object.values(t.slots)));
  const out: Choice[] = [];
  const own = k.data.lines(cellOf(t));
  const beforeWorld = t.matter === 'day.before' && (t.day ?? 0) > daysAgo(k, 0);
  // C-WORKS: what they answer about a temple or a boat is from that matter, not the shared request cells.
  const shared = t.matter === 'ask.temple' || t.matter === 'ask.boat' || t.matter.startsWith('turn.advice_') ? null : k.data.shared(cellOf(t));
  for (const line of shared ? [...own, ...k.data.lines(shared.key)] : own) {
    // Only a line admitting ignorance fits. Even an uneventful day would be invented.
    if (beforeWorld && !/^(I don.t know|I can.t remember)\b/i.test(line.text)) continue;
    if (line.tags.some((tag) => !tags.has(tag))) continue;
    if (known && line.needs.length > 0 && !canSpeakOf(line.needs, known)) continue;
    if (line.words > limit + (line.tags.includes('child') ? CHILD_LINE : 0)) continue;
    if (after && line.words > LONG_LINE) continue;
    const text = fillSlots(line.text, slots);
    if (!text) continue;
    const said = fixDoubledArticles(capitalizeSentences(text));
    if (!fits(after ? `${after} ${said}` : said)) continue;
    out.push({ line, text: said, weight: (line.tags.length > 0 ? 2.2 : 1) * (own.includes(line) || own.length === 0 ? 1 : SHARED_WEIGHT) });
  }
  return out;
}

/** One line for the thought: not one they used in the last thirty days, and rather one that nobody near them has just used. */
export function lineFor(t: Thought, k: Knowing, rng: Rng, after = '', freshOnly = false): Spoken | null {
  const all = choices(t, k, after);
  const own = (c: Choice): number | undefined => k.view.recent.own(k.me.id, c.line.id);
  const fresh = all.filter((c) => own(c) === undefined);
  let pick: Choice | undefined;
  if (fresh.length > 0) {
    const quiet = fresh.filter((c) => !k.view.recent.air(c.line.id));
    const pool = quiet.length > 0 ? quiet : fresh;
    pick = rng.weighted(pool, pool.map((c) => c.weight));
  }
  else if (!freshOnly) pick = [...all].sort((a, b) => own(a)! - own(b)!)[0];
  if (!pick) return null;
  const values = { ...commonSlots(k), ...pronouns(t, k), ...t.slots };
  const used = Object.fromEntries(pick.line.slots.map((s) => [s, values[s] ?? '']));
  return { ...(pick.line.answer ? { answer: pick.line.answer } : {}), text: pick.text, parts: [{ fragmentId: pick.line.id, text: pick.text, slots: used }] };
}
