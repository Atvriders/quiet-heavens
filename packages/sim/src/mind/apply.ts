import {
  clipText,
  CONCEPTS,
  CRUEL,
  DEITY_DOMAINS,
  Rng,
  type ActionKind,
  type Concept,
  type DeityDomain,
  type MindResult,
  type NewsKnown,
  type SimEvent,
  type TalkLeft,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { placeWhispers, queueMurmurPlan, type MurmurPlanInput } from '../murmur/state.js';
import { applyMurmurChat } from '../murmur/chat.js';
import { applyChronicle } from '../chronicle/apply.js';
import { applyBiography } from '../era/biography.js';
import { resolveFollowMessenger } from '../ages/follow.js';
import { contestProphecy } from '../religion/contest.js';
import { resolveRecantOrStand, startPersecution } from '../religion/persecution.js';
import { resolveExodusJoin, startExodus } from '../groups/exodus.js';
import { emit } from '../core/events.js';
import type { Human, PlanStep, TargetRef } from '../humans/model.js';
import { clamp01, clamp100, NAME_RE } from '../humans/model.js';
import { bondPair } from '../humans/life.js';
import { adjustRespect, getRegardRaw } from '../social/relationships.js';
import { natureChanged, warmed } from '../social/liking.js';
import { STRUCTURE_NAMES } from '../build/names.js';
import { emitViolation, knowsRule, recordTest, targetKey } from '../covenant/checker.js';
import { applySignatureTag } from '../metrics/awareness.js';
import { expiredAt } from './expire.js';
import { coinConcept, ECO_COIN_PRIORITY, hearWord, householdKey, lexOf } from '../lexicon/coin.js';
import { renderNative } from '../lexicon/render.js';
import { emitMemoryWrite, type MemoryWrite } from './memoryEvents.js';
import { applyRetellText, bestStoryForListener, tellStoryDirect } from '../story/stories.js';
import { ideaWarns, warn } from '../flood/warned.js';
import { takeDeal } from '../talk/deals.js';
import { callOff, takeErrand } from '../talk/errands.js';
import { noteMoment } from '../talk/diary.js';
import { recordGossipTold } from '../talk/gossip.js';
import { resolveGreatWater } from '../flood/decide.js';
import { resolveDoor } from '../flood/door.js';
import { createDeity, ecoDeityDomain } from '../religion/deities.js';
import { resolveFollow, resolveLeave } from '../groups/split.js';
import { namePeople, nameSettlement } from '../groups/peoples.js';
import { resolveJoin } from '../mob/mob.js';
import { resolveDefend } from '../mob/defend.js';
import { parseIdeaCommand } from './ideaCommand.js';
import { resolveDenounce } from '../story/canon.js';
import { resolveRescue } from '../mob/rescue.js';
import {
  resolveHideMessenger,
  resolveHuntFugitive,
  resolveMakeServants,
  resolveSendMissionary,
  resolveTakeTribute,
} from '../groups/kingdom.js';

/** Structural views of the P-SCHEMAS outputs; validation happened in @qh/mind. */
interface TagsOut {
  mentionsCreator: boolean;
  stanceToCreator: number;
  thinksOfCreator: boolean;
  signature: 'none' | 'pattern' | 'meaningful' | 'maker';
  emotions: string[];
}
interface MemoryOut {
  text: string;
  importance: number;
}
interface RelOut {
  name: string;
  affinity: number;
  trust: number;
  respect: number;
}
interface ActOut {
  action: ActionKind;
  target: string | null;
}
interface PlanOutput {
  thought: string;
  intentions: Array<ActOut & { when: PlanStep['when']; why: string }>;
  prayer: string | null;
  prayerTo: string | null;
  idea: { description: string; discovery: string | null } | null;
  coin: string[];
  tags: TagsOut;
}
interface ReactOutput {
  thought: string;
  says: Array<{ to: string | null; text: string }>;
  memory: MemoryOut;
  prayer: string | null;
  prayerTo: string | null;
  decision: ActOut | null;
  beliefUpdate: { conception: string | null; doubt: string | null };
  relationshipChanges: RelOut[];
  idea: { description: string; discovery: string | null } | null;
  coins?: string[];
  tags: TagsOut;
}
interface SceneOutput {
  lines: Array<{ speaker: string; text: string; gesture: string | null; mentionsCreator: boolean; stance: number }>;
  coined: Array<{ concept: string; by: string }>;
  /** C-GOSSIP: payload.news was told in this scene */
  told?: boolean;
  outcomes: Array<{
    name: string;
    memory: MemoryOut;
    relationshipChanges: RelOut[];
    taught: string | null;
    storyTold: boolean;
    tags: TagsOut;
  }>;
}
interface TurnOutput {
  says: string;
  gesture: string | null;
  thought: string;
  endConversation: boolean;
  memory: MemoryOut | null;
  relationshipChanges: RelOut[];
  coin: string[];
  tags: TagsOut;
}
interface ReflectOutput {
  insights: MemoryOut[];
  lifeSummary: string;
  conception: string;
  doubts: string[];
  devotionShift: Array<{ deity: string; delta: number }>;
  summary: string | null;
  traitShift: { trait: keyof Human['traits']; delta: number } | null;
  tags: TagsOut;
}
interface DecideOutput {
  choice: string;
  reason: string;
  says: string | null;
  tags: TagsOut;
}
interface ReplyOutput {
  reply: string;
  thought: string;
  memory: MemoryOut;
  conception: string;
  willDo: ActOut | null;
  tellOthers: boolean;
  coin: string[];
  tags: TagsOut;
  /** ext: r7 */
  left?: TalkLeft;
}
interface NameOutput {
  name: string;
  gloss: string;
  domain: string | null;
}
interface RetellOutput {
  text: string;
}
interface CompileOutput {
  rules: Array<Record<string, unknown> & { text?: string }>;
  notes: string;
}

const RESOURCE_KINDS = new Set([
  'berry_bush', 'fruit_tree', 'wild_grain', 'roots', 'reeds', 'clay', 'flint', 'stone', 'timber', 'fish', 'eggs', 'wonder_tree',
]);

function livingByName(state: WorldState, name: string): Human | null {
  const needle = name.trim().toLowerCase();
  return state.humans.find((h) => h.alive && h.name.toLowerCase() === needle) ?? null;
}

/** Resolve a free-text target (a person, landmark, resource or structure kind). */
export function resolveTarget(state: WorldState, h: Human, text: string | null): TargetRef | null {
  if (!text) return null;
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const person = livingByName(state, raw);
  if (person) return { kind: 'human', id: person.id };
  for (const l of state.map?.landmarks ?? []) {
    if (l.displayName.toLowerCase() === lower || l.id.toLowerCase() === lower) return { kind: 'landmark', id: l.id };
  }
  const structureKind = (Object.keys(STRUCTURE_NAMES) as Array<keyof typeof STRUCTURE_NAMES>).find(
    (k) => k === lower.replace(/ /g, '_') || STRUCTURE_NAMES[k]?.toLowerCase() === lower,
  );
  if (structureKind) {
    const near = state.structures
      .filter((s) => s.kind === structureKind)
      .sort((a, b) => {
        const da = Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y));
        const db = Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y));
        return da - db || a.id - b.id;
      })[0];
    if (near) return { kind: 'structure', id: near.id };
    return { kind: 'resourceKind', id: structureKind };
  }
  if (RESOURCE_KINDS.has(lower.replace(/ /g, '_'))) return { kind: 'resourceKind', id: lower.replace(/ /g, '_') };
  if (lower === 'river' || lower === 'sea' || lower === 'lake' || lower === 'spring') {
    const l = state.map?.landmarks.find((x) => x.id === lower);
    if (l) return { kind: 'landmark', id: l.id };
  }
  return null;
}

function remember(state: WorldState, humanId: number, mem: MemoryOut, extra: Partial<MemoryWrite> = {}): void {
  emitMemoryWrite(state, humanId, {
    kind: extra.kind ?? 'observation',
    text: mem.text,
    importance: mem.importance,
    people: extra.people,
    tags: extra.tags,
    core: extra.core,
  });
}

function say(state: WorldState, speaker: Human, toNames: readonly (string | null)[], text: string): void {
  const heard = toNames.map((n) => (n ? livingByName(state, n)?.id : undefined)).filter((id): id is number => id !== undefined);
  const toIds = [...new Set(heard)];
  const names = [speaker.name, ...toIds.map((id) => state.humans.find((h) => h.id === id)?.name ?? '')];
  emit(state, 'speech', { speakerId: speaker.id, toIds, english: text, native: renderNative(text, lexOf(state, speaker), names) });
  speaker.recentMoments = [...speaker.recentMoments, `You said: "${text}"`].slice(-8);
  // C-ECO: 30 game days is ~400 lines per person in a six-person world; keep
  // enough history that the composer never repeats their line inside 30 days.
  speaker.recentLines = [...speaker.recentLines, text].slice(-600);
  for (const id of toIds) {
    const other = state.humans.find((h) => h.id === id);
    if (other) other.recentMoments = [...other.recentMoments, `${speaker.name} said: "${text}"`].slice(-8);
  }
}

function pray(state: WorldState, h: Human, text: string | null): void {
  if (!text || !text.trim()) return;
  const id = state.nextPrayerId++;
  const text_ = text.trim();
  state.prayers.push({
    id,
    humanId: h.id,
    tick: state.tick,
    text: text_,
    status: 'open',
    chargedThroughDay: -1,
  });
  emit(state, 'prayer', {
    prayerId: id,
    humanId: h.id,
    text: text_,
    to: 'creator',
  });
  h.recentMoments = [...h.recentMoments, `You prayed: "${text_}"`].slice(-8);
}

function applyRelationships(state: WorldState, from: Human, changes: readonly RelOut[]): void {
  for (const c of changes) {
    const other = livingByName(state, c.name);
    if (!other) continue;
    const r = getRegardRaw(state, from.id, other.id);
    const before = r.respect;
    const change = Math.max(-15, Math.min(15, c.affinity));
    // r7 C-LIKING: up to 2.1.1 this ended at 0, so one friendly word wiped out every dislike.
    r.affinity = change > 0 ? warmed(state, from, other, r.affinity, change) : Math.max(-100, r.affinity + change);
    r.trust = clamp100(r.trust + Math.max(-15, Math.min(15, c.trust)));
    r.respect = clamp100(r.respect + Math.max(-10, Math.min(10, c.respect)));
    adjustRespect(state, r, before);
  }
}

/** mind tags set emotionBias (C-NEEDS) and the per-day counters P4 reads. */
function applyTags(state: WorldState, h: Human, tags: TagsOut | undefined): void {
  if (!tags) return;
  let bias = 0;
  for (const e of tags.emotions) {
    if (e === 'joy' || e === 'gratitude') bias += 10;
    else if (e === 'grief' || e === 'fear' || e === 'anger') bias -= 10;
  }
  h.emotionBias = Math.max(-20, Math.min(20, bias));
  if (tags.mentionsCreator) {
    h.belief.heardVoice = true;
    h.belief.stance = tags.stanceToCreator;
  } else if (tags.thinksOfCreator) {
    h.belief.heardVoice = true;
  }
  // C-AWARE: a tag may only raise someone who has seen the sigil themselves.
  applySignatureTag(state, h, tags.signature);
  const day = Math.floor((36 + state.tick) / 144);
  const key = `${day}:${h.id}`;
  const row =
    state.mindTagsDaily[key] ??
    (state.mindTagsDaily[key] = { count: 0, stanceSum: 0, mentions: 0, thinks: 0, emotions: {}, signatures: {} });
  row.count += 1;
  row.stanceSum += tags.stanceToCreator;
  if (tags.mentionsCreator) row.mentions += 1;
  if (tags.thinksOfCreator) row.thinks += 1;
  for (const e of tags.emotions) row.emotions[e] = (row.emotions[e] ?? 0) + 1;
  row.signatures[tags.signature] = (row.signatures[tags.signature] ?? 0) + 1;
}

function applyCoins(state: WorldState, h: Human, coins: readonly unknown[] | undefined): void {
  for (const concept of coins ?? []) {
    if (typeof concept === 'string') coinConcept(state, h, concept);
  }
}

function missingConcept(state: WorldState, people: readonly Human[]): Concept | null {
  const lacks = (p: Human, c: string) =>
    p.lexicon[c] === undefined && state.householdLexicons[householdKey(p)]?.[c] === undefined;
  const first = ECO_COIN_PRIORITY.find((c) => people.some((p) => lacks(p, c)));
  if (first) return first;
  const rng = new Rng([...state.rng.lexicon!] as [number, number, number, number]);
  const candidates = CONCEPTS.filter((c) => people.some((p) => lacks(p, c))) as Concept[];
  const pickOne = candidates.length > 0 ? rng.pick(candidates) : null;
  state.rng.lexicon = rng.s;
  return pickOne;
}

/**
 * C-LEXICON coining in a scene: the output's own coins, or (template/Eco) the
 * first missing priority concept. Every other participant hears it once.
 */
function coinScene(
  state: WorldState,
  people: readonly Human[],
  coined: ReadonlyArray<{ concept: string; by: string }> | undefined,
  source: MindResult['source'],
): void {
  const made: Array<{ coiner: Human; concept: string; word: string }> = [];
  for (const c of coined ?? []) {
    const coiner = livingByName(state, c.by) ?? people[0];
    if (!coiner) continue;
    const word = coinConcept(state, coiner, c.concept);
    if (word) made.push({ coiner, concept: c.concept, word });
  }
  if (made.length === 0 && source === 'template' && people.length > 0) {
    const concept = missingConcept(state, people);
    if (concept) {
      const coiner = people[0]!;
      const word = coinConcept(state, coiner, concept);
      if (word) made.push({ coiner, concept, word });
    }
  }
  for (const { coiner, concept, word } of made) {
    for (const p of people) if (p.id !== coiner.id) hearWord(state, p, concept, word);
  }
}

function applyIdea(state: WorldState, h: Human, idea: { description: string; discovery: string | null } | null): void {
  if (!idea || !idea.description.trim()) return;
  emitMemoryWrite(state, h.id, {
    kind: 'thought',
    text: idea.description,
    importance: 5,
    tags: idea.discovery ? ['idea', 'discovery'] : ['idea'],
  });
}

function applyPlan(state: WorldState, h: Human, out: PlanOutput, source: MindResult['source']): void {
  if (typeof out.thought === 'string' && out.thought.trim()) {
    emit(state, 'thought', { humanId: h.id, text: clipText(out.thought, 240) });
    h.recentMoments = [...h.recentMoments, clipText(out.thought, 240)].slice(-8);
  }
  h.planSteps = out.intentions.slice(0, 5).map((i) => ({
    action: i.action,
    target: resolveTarget(state, h, i.target),
    when: i.when,
    source: source === 'llm' ? 'llm' : 'template',
    why: typeof i.why === 'string' ? i.why.slice(0, 100) : undefined,
  }));
  pray(state, h, out.prayer);
  applyIdea(state, h, out.idea);
  applyCoins(state, h, out.coin);
  applyTags(state, h, out.tags);
}

/** What a mind decides to do is done next, and to what it named (C-DAYS §4). */
function resolveTo(state: WorldState, h: Human, act: ActOut | null): void {
  if (!act) return;
  h.forcedAction = act.action;
  h.forcedTarget = resolveTarget(state, h, act.target);
}

function applyReact(state: WorldState, h: Human, out: ReactOutput): void {
  if (typeof out.thought === 'string' && out.thought.trim()) {
    emit(state, 'thought', { humanId: h.id, text: clipText(out.thought, 240) });
    h.recentMoments = [...h.recentMoments, clipText(out.thought, 240)].slice(-8);
  }
  for (const s of out.says) say(state, h, [s.to], s.text);
  if (out.memory?.text) remember(state, h.id, out.memory, { kind: 'observation' });
  pray(state, h, out.prayer);
  resolveTo(state, h, out.decision);
  if (out.beliefUpdate?.conception) h.belief.conception = out.beliefUpdate.conception;
  if (out.beliefUpdate?.doubt) {
    h.belief.doubts = [...h.belief.doubts, out.beliefUpdate.doubt].slice(-5);
  }
  applyRelationships(state, h, out.relationshipChanges ?? []);
  applyIdea(state, h, out.idea);
  applyCoins(state, h, out.coins ?? []);
  applyTags(state, h, out.tags);
}

function applyScene(state: WorldState, req: { subjects: number[]; payload?: Record<string, unknown> }, out: SceneOutput, source: MindResult['source']): void {
  const names = out.lines.map((l) => l.speaker);
  const people = req.subjects
    .map((id) => state.humans.find((h) => h.id === id))
    .filter((h): h is Human => h !== undefined);
  for (const line of out.lines) {
    const speaker = livingByName(state, line.speaker);
    if (!speaker) continue;
    say(state, speaker, names.filter((n) => n !== line.speaker), line.text);
  }
  // C-GOSSIP §4-5: whoever heard it knows it, too, with two less weight, once.
  const news = out.told ? (req.payload?.news as NewsKnown | undefined) : undefined;
  if (news && typeof news === 'object' && news.moment && typeof news.teller === 'number') {
    const listenerId = req.subjects.find((id) => id !== news.teller);
    const listener = listenerId === undefined ? undefined : state.humans.find((h) => h.id === listenerId);
    if (listener?.alive) {
      const m = news.moment;
      const already = listener.diary?.life.some((x) => x.kind === m.kind && Math.abs(x.tick - m.tick) <= 1) ?? false;
      if (!already) {
        const ids = m.who.map((w) => w.id);
        const own = m.part !== 'saw';
        const who = own ? [news.teller, ...ids.filter((id) => id !== news.teller)] : ids;
        noteMoment(state, listener, m.tick, {
          kind: m.kind,
          part: 'saw',
          who,
          w: Math.max(0, m.weight - 2),
          ...(m.thing !== null ? { thing: m.thing } : {}),
          ...(m.count !== null ? { qty: m.count } : {}),
        });
      }
      recordGossipTold(state, news.teller, m.kind);
    }
  }
  for (const o of out.outcomes) {
    const person = livingByName(state, o.name);
    if (!person) continue;
    if (o.memory?.text) remember(state, person.id, o.memory, { kind: 'conversation' });
    applyRelationships(state, person, o.relationshipChanges ?? []);
    applyTags(state, person, o.tags);
    // C-HABITS storyTold: the listener receives the speaker's version through the
    // C-STORY budget rule, with deterministic truncation (no extra RETELL call).
    if (o.storyTold) {
      for (const speaker of people) {
        if (speaker.id === person.id) continue;
        const story = bestStoryForListener(state, speaker, person);
        if (!story) continue;
        tellStoryDirect(state, speaker, person, story);
        break;
      }
    }
  }
  coinScene(state, people, out.coined, source);
}

function applyTurn(state: WorldState, h: Human, payload: Record<string, unknown>, out: TurnOutput): void {
  const others = Array.isArray(payload.otherNames) ? (payload.otherNames as string[]) : [];
  say(state, h, others, out.says);
  if (out.memory?.text) remember(state, h.id, out.memory, { kind: 'conversation' });
  applyRelationships(state, h, out.relationshipChanges ?? []);
  for (const concept of out.coin ?? []) {
    const word = coinConcept(state, h, concept);
    if (!word) continue;
    for (const name of others) {
      const listener = livingByName(state, name);
      if (listener) hearWord(state, listener, concept, word);
    }
  }
  applyTags(state, h, out.tags);
}

function applyReflect(state: WorldState, h: Human, out: ReflectOutput): void {
  for (const insight of out.insights) remember(state, h.id, insight, { kind: 'reflection' });
  if (out.lifeSummary.trim()) h.lifeSummary = clipText(out.lifeSummary, 400);
  if (out.conception.trim()) h.belief.conception = clipText(out.conception, 200);
  for (const d of out.doubts) {
    if (d.trim() && !h.belief.doubts.includes(d)) h.belief.doubts = [...h.belief.doubts, d].slice(-5);
  }
  if (out.summary) {
    emitMemoryWrite(state, h.id, { kind: 'summary', text: out.summary, importance: 6, tags: ['summary'], core: true });
  }
  if (out.traitShift) {
    const key = out.traitShift.trait;
    h.traits[key] = clamp01(h.traits[key] + Math.max(-0.05, Math.min(0.05, out.traitShift.delta)));
    natureChanged(state);
  }
  applyTags(state, h, out.tags);
}

function applyDecide(state: WorldState, h: Human, payload: Record<string, unknown>, out: DecideOutput): void {
  const decision = String(payload.decision ?? '');
  if (decision === 'great_water') {
    resolveGreatWater(state, h, out.choice);
    return;
  }
  if (decision === 'door_rule') {
    const s = state.structures.find((x) => x.id === Number(payload.structureId));
    if (s) resolveDoor(state, s, out.choice);
    return;
  }
  // ext: r3 C-KINGDOM: king/priest decisions.
  if (decision === 'make_servants') {
    resolveMakeServants(state, h, Number(payload.targetPeopleId), out.choice);
    return;
  }
  if (decision === 'take_tribute') {
    resolveTakeTribute(state, h, out.choice);
    return;
  }
  if (decision === 'send_missionary') {
    resolveSendMissionary(state, h, Number(payload.targetPeopleId), out.choice, payload);
    return;
  }
  if (decision === 'hunt_fugitive') {
    resolveHuntFugitive(state, h, Number(payload.messengerId), out.choice);
    return;
  }
  if (decision === 'hide_messenger') {
    resolveHideMessenger(state, h, Number(payload.huntId), out.choice);
    return;
  }
  // ext: r3 C-CANON 3: an elder denounces a new messenger.
  if (decision === 'denounce_messenger') {
    resolveDenounce(state, h, Number(payload.messengerId), out.choice);
    return;
  }
  // ext: r3 C-CANON 4: a rescuer pulls the target away.
  if (decision === 'rescue_messenger') {
    resolveRescue(state, h, Number(payload.mobId), out.choice);
    return;
  }
  // ext: r3 C-HERALD: accepting an idea adds one plan step when it names an act.
  if (decision === 'accept_idea') {
    const choice = out.choice.toLowerCase();
    const accepts = /act|yes|accept/.test(choice) && !/ignore|no|refuse/.test(choice);
    if (!accepts) return;
    const text = typeof payload.ideaText === 'string' ? payload.ideaText : '';
    if (ideaWarns(text)) warn(state, h, 'idea', null, 0.4);
    const parsed = parseIdeaCommand(state, h, text);
    if (!parsed) return;
    h.planSteps = [
      {
        action: parsed.action,
        target: parsed.target,
        when: 'any' as const,
        source: 'template' as const,
        why: 'An idea came in the night.',
      },
      ...h.planSteps,
    ].slice(0, 5);
    return;
  }
  // C-GROUPS: leave_people and follow_leader drive a split.
  if (decision === 'leave_people') {
    resolveLeave(state, h, out.choice);
    return;
  }
  if (decision === 'follow_leader') {
    resolveFollow(state, h, out.choice);
    return;
  }
  if (decision === 'follow_messenger') {
    resolveFollowMessenger(state, h, Number(payload.messengerId), out.choice);
    return;
  }
  if (decision === 'contest_prophecy') {
    if (/contest/i.test(out.choice) && !/pass|decline|refuse/i.test(out.choice)) {
      contestProphecy(state, h, Number(payload.prophecyId));
    }
    return;
  }
  if (decision === 'persecute') {
    if (/persecute/i.test(out.choice) && !/pass|decline|refuse/i.test(out.choice)) {
      startPersecution(state, h);
    }
    return;
  }
  if (decision === 'recant_or_stand') {
    resolveRecantOrStand(state, h, Number(payload.persecutionId), out.choice);
    return;
  }
  if (decision === 'lead_exodus') {
    if (/lead|go/i.test(out.choice) && !/stay|refuse|no/i.test(out.choice)) startExodus(state, h);
    return;
  }
  if (decision === 'join_exodus') {
    resolveExodusJoin(state, h, Number(payload.exodusId), out.choice);
    return;
  }
  if (decision === 'join_mob') {
    resolveJoin(state, h, out.choice);
    return;
  }
  if (decision === 'defend_mob') {
    const mob = state.mobs.find((m) => m.id === Number(payload.mobId));
    resolveDefend(state, h, mob, out.choice);
    return;
  }
  const otherId = typeof payload.otherId === 'number' ? payload.otherId : null;
  const other = otherId !== null ? state.humans.find((o) => o.id === otherId && o.alive) : null;
  if (decision === 'bond' && other) {
    if (out.choice === 'yes') {
      bondPair(state, h, other);
      emitMemoryWrite(state, h.id, { kind: 'observation', text: `I bonded with ${other.name}.`, importance: 8, people: [other.id], core: true });
      emitMemoryWrite(state, other.id, { kind: 'observation', text: `I bonded with ${h.name}.`, importance: 8, people: [h.id], core: true });
    }
  }
  // C-COVENANT: the person has decided about a rule they know.
  const ruleId = typeof payload.ruleId === 'number' ? payload.ruleId : null;
  if (ruleId !== null) {
    const rule = state.rules.find((r) => (r as { id?: number }).id === ruleId) as
      | { id: number; action: string; target: Parameters<typeof targetKey>[0] }
      | undefined;
    if (rule) {
      const keep = /keep|yes|obey|refuse/i.test(out.choice) && !/break|no/i.test(out.choice);
      if (keep) {
        h.ruleKeeps.push({
          ruleId,
          action: rule.action,
          target: targetKey(rule.target as never),
          untilTick: state.tick + 144,
        });
        recordTest(state, h, ruleId, true);
      } else {
        recordTest(state, h, ruleId, false);
        emitViolation(state, h, rule as never, knowsRule(h, ruleId));
      }
    }
  }
  if (out.says) say(state, h, [other?.name ?? null], out.says);
  applyTags(state, h, out.tags);
}

/** C-ATTITUDE: every message brings a little trust (deliver.ts), but cruel words cost more than that, and they are a reason to doubt until they are made good. */
const CRUEL_DOUBT = 'Cruel words came from the sky.';
function heardTone(h: Human, tone: number): void {
  if (tone <= CRUEL) h.belief.trustInVoice = Math.max(0, h.belief.trustInVoice - 0.15);
  const others = h.belief.doubts.filter((d) => d !== CRUEL_DOUBT);
  if (h.talk?.hurt) h.belief.doubts = [...others, CRUEL_DOUBT].slice(-8);
  else if (others.length < h.belief.doubts.length) h.belief.doubts = others;
}

function applyReply(state: WorldState, h: Human, payload: Record<string, unknown>, out: ReplyOutput): void {
  h.recentLines = [...h.recentLines, out.reply].slice(-600);
  emit(state, 'creator.reply', {
    threadId: typeof payload.threadId === 'number' ? payload.threadId : 0,
    messageId: typeof payload.messageId === 'number' ? payload.messageId : 0,
    humanId: h.id,
    text: out.reply,
    native: renderNative(out.reply, lexOf(state, h), [h.name]),
  });
  if (typeof out.thought === 'string' && out.thought.trim()) {
    emit(state, 'thought', { humanId: h.id, text: clipText(out.thought, 240) });
  }
  if (out.memory?.text) remember(state, h.id, out.memory, { kind: 'revelation', core: true });
  if (out.conception.trim()) h.belief.conception = clipText(out.conception, 200);
  h.belief.heardVoice = true;
  h.belief.firstHeardTick ??= state.tick;
  // r7 C-MATTERS: only an Eco answer has this; an AI model says what they do in willDo.
  if (out.left) {
    h.talk = out.left.state;
    heardTone(h, out.left.tone);
    if (out.left.off) callOff(state, h, out.left.off);
    if (out.left.errand) takeErrand(state, h, out.left.errand, resolveTarget(state, h, out.left.errand.target), { threadId: Number(payload.threadId ?? 0), messageId: Number(payload.messageId ?? 0) });
    if (out.left.deal) takeDeal(state, h, out.left.deal, resolveTarget(state, h, out.left.deal.target), { threadId: Number(payload.threadId ?? 0), messageId: Number(payload.messageId ?? 0) });
    if (out.left.foretold) {
      // The words belong to what this very message announced: people also answer while the world stands still.
      const newest = h.foretold?.find((f) => f.status === 'open' && f.messageId === Number(payload.messageId ?? 0));
      if (newest) {
        newest.came = out.left.foretold.came;
        newest.not = out.left.foretold.not;
      }
    }
  }
  resolveTo(state, h, out.willDo);
  applyCoins(state, h, out.coin);
  applyTags(state, h, out.tags);
}

function applyName(state: WorldState, payload: Record<string, unknown>, out: NameOutput): void {
  // C-GROUPS: a daughter people or a new settlement gets its NAME.
  if (typeof payload.peopleId === 'number') {
    namePeople(state, payload.peopleId, out.name, out.gloss);
    return;
  }
  if (typeof payload.settlementId === 'number') {
    nameSettlement(state, payload.settlementId, out.name);
    return;
  }
  // C-RELIGION: an idol's NAME names a new deity (domain river or sun/stone/sky).
  const artifactId = typeof payload.artifactId === 'number' ? payload.artifactId : null;
  if (artifactId !== null) {
    const artifact = state.artifacts.find((a) => a.id === artifactId);
    if (!artifact || artifact.deityId !== null) return;
    const maker = state.humans.find((h) => h.id === artifact.makerId);
    if (!maker) return;
    const raw = out.domain;
    const domain: DeityDomain =
      raw && (DEITY_DOMAINS as readonly string[]).includes(raw) ? (raw as DeityDomain) : ecoDeityDomain(state, artifact.x, artifact.y);
    const deity = createDeity(state, {
      name: out.name.trim().slice(0, 24) || 'The Nameless',
      gloss: out.gloss.trim().slice(0, 60) || 'a name',
      domain,
      peopleId: maker.peopleId,
      origin: { kind: 'idol', artifactId },
    });
    artifact.deityId = deity.id;
    return;
  }
  const childId = typeof payload.childId === 'number' ? payload.childId : null;
  if (childId === null) return;
  const child = state.humans.find((h) => h.id === childId);
  if (!child) return;
  const name = out.name.trim();
  if (!NAME_RE.test(name)) return;
  child.name = name;
}

function applyRetell(state: WorldState, h: Human, payload: Record<string, unknown>, out: RetellOutput): void {
  const storyId = typeof payload.storyId === 'number' ? payload.storyId : null;
  const story = storyId !== null ? state.stories.find((s) => s.id === storyId) : undefined;
  if (!story) return;
  const listenerIds = Array.isArray(payload.listenerIds)
    ? (payload.listenerIds as unknown[]).filter((id): id is number => typeof id === 'number')
    : [];
  const tellerVersion = typeof payload.tellerVersion === 'string' ? payload.tellerVersion : undefined;
  // C-STORY: online RETELL output longer than the listener's budget is cut to the budget.
  applyRetellText(state, h, story, listenerIds, out.text.trim(), { budgetOverrideText: tellerVersion });
}

function applyCompile(state: WorldState, payload: Record<string, unknown>, out: CompileOutput): void {
  const messageId = typeof payload.messageId === 'number' ? payload.messageId : 0;
  const ruleIds: number[] = [];
  for (const rule of out.rules) {
    const id = ++state.counters.rule!;
    ruleIds.push(id);
    state.rules.push({ id, messageId, source: 'compile', ...rule });
  }
  // Everyone who heard the commandment knows what it says (C-COVENANT knowledge).
  const story = state.stories.find((s) => s.messageId === messageId);
  if (story) {
    for (const v of story.versions) {
      const holder = state.humans.find((h) => h.id === v.holderId);
      if (!holder) continue;
      for (const id of ruleIds) {
        if (!holder.belief.knownRules.some((k) => k.ruleId === id)) {
          holder.belief.knownRules.push({ ruleId: id, fidelity: Math.max(0.3, v.fidelity) });
        }
      }
    }
  }
  emit(state, 'covenant.compiled', { messageId, ruleIds });
}

/**
 * Apply one validated MindResult (C-SIM). Expired or unknown results are
 * dropped; every effect lands in the event buffer, never in stored memory text.
 */
export function applyMindOutput(state: WorldState, result: MindResult): SimEvent[] {
  const index = state.mindRequests.findIndex((r) => r.id === result.requestId);
  if (index < 0) return [];
  const req = state.mindRequests[index]!;
  state.mindRequests.splice(index, 1);
  if (result.error === 'expired' || expiredAt(req, state)) return [];
  if (!result.ok || result.output === null || typeof result.output !== 'object') return [];

  const subject = state.humans.find((h) => h.id === req.subjects[0]);
  const out = result.output as Record<string, unknown>;
  switch (req.kind) {
    case 'PLAN':
      if (subject) applyPlan(state, subject, out as unknown as PlanOutput, result.source);
      break;
    case 'REACT':
      if (subject) applyReact(state, subject, out as unknown as ReactOutput);
      break;
    case 'CONVERSE_SCENE':
      applyScene(state, req, out as unknown as SceneOutput, result.source);
      break;
    case 'CONVERSE_TURN':
      if (subject) applyTurn(state, subject, req.payload, out as unknown as TurnOutput);
      break;
    case 'REFLECT':
      if (subject) applyReflect(state, subject, out as unknown as ReflectOutput);
      break;
    case 'DECIDE':
      if (subject) applyDecide(state, subject, req.payload, out as unknown as DecideOutput);
      break;
    case 'REPLY':
      if (subject) applyReply(state, subject, req.payload, out as unknown as ReplyOutput);
      break;
    case 'NAME':
      applyName(state, req.payload, out as unknown as NameOutput);
      break;
    case 'RETELL':
      if (subject) applyRetell(state, subject, req.payload, out as unknown as RetellOutput);
      break;
    case 'COMPILE':
      applyCompile(state, req.payload, out as unknown as CompileOutput);
      break;
    case 'MURMUR_PLAN':
      // P6.1: queue the plan and place what today's budget allows.
      queueMurmurPlan(state, out as unknown as MurmurPlanInput);
      state.murmur.lastPlanTick = state.tick;
      state.murmur.planCount += 1;
      placeWhispers(state);
      break;
    case 'MURMUR_CHAT':
      // P6.4: the Murmur answers the Creator in its own thread.
      applyMurmurChat(state, req.payload, out as unknown as { reply: string; mood: string });
      break;
    case 'CHRONICLE':
      // P7.3: one history entry (live season or era chunk).
      applyChronicle(state, req.payload, out as unknown as { title?: unknown; text?: unknown }, result.source);
      break;
    case 'BIOGRAPHY':
      // P7.4: life sketches for the notables named in the request.
      applyBiography(state, out as { people?: unknown });
      break;
    default:
      break;
  }
  return state.eventBuffer.splice(0);
}

