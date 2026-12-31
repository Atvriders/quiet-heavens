import { discoveryWords } from '../chronicle/text.js';
import { withGroupKnowledge } from '../tech/discoveries.js';
import {
  TICKS_PER_DAY,
  tierFor,
  type Lod,
  type MindKind,
  type MindRequest,
  type PersonContext,
  type Priority,
  type SimEvent,
  type Situation,
  type Tier,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, stageFor } from '../humans/model.js';
import { kinshipAllowed } from '../humans/life.js';
import { ensureTie, getRegardRaw, regardBetween, regardsTo, tieBetween, tieNeighbors } from '../social/relationships.js';
import { humanById } from '../core/humansIndex.js';
import { dayEndTick } from './expire.js';
import { effectiveLod, intervalMultiplier, recomputeLod } from './lod.js';
import { SALIENCE, salienceFor } from './salience.js';
import { tieTo } from '../creator/facts.js';
import { emitMemoryWrite } from './memoryEvents.js';
import { memoryQuery, personContext, situation } from './context.js';
import { speakerSituation } from './situation.js';
import { sampleWords } from '../lexicon/coin.js';
import { takeIntrusiveWhisper } from '../murmur/inject.js';
import { murmurPlanDue, murmurPlanPayload } from '../murmur/plan.js';
import { takeProxyIdea } from '../murmur/proxy.js';
import { forEachPairWithin } from '../social/spatial.js';
import { gossipDue, newsFor } from '../talk/gossip.js';

const BASE_DAYS: Record<Lod, number> = { FOCAL: 1, ACTIVE: 2, BACKGROUND: 4 };

const KIND_PRIORITY: Partial<Record<MindKind, Priority>> = {
  REPLY: 0,
  MURMUR_CHAT: 0,
  COMPILE: 1,
  CONVERSE_TURN: 2,
  PLAN: 3,
  CONVERSE_SCENE: 3,
  NAME: 3,
  RETELL: 3,
  REFLECT: 4,
  MURMUR_PLAN: 4,
  CHRONICLE: 5,
  BIOGRAPHY: 5,
};

function expiryFor(kind: MindKind, createdAt: number, payload: Record<string, unknown>): number | null {
  switch (kind) {
    case 'PLAN':
      return dayEndTick(createdAt);
    case 'REACT':
      return createdAt + 2 * TICKS_PER_DAY;
    case 'CONVERSE_SCENE':
    case 'CONVERSE_TURN':
      return createdAt + 36;
    case 'REFLECT':
      return createdAt + 3 * TICKS_PER_DAY;
    case 'DECIDE':
      return typeof payload.deadlineTick === 'number' ? payload.deadlineTick : null;
    case 'RETELL':
      return createdAt + TICKS_PER_DAY;
    case 'MURMUR_PLAN':
      return createdAt + 3 * TICKS_PER_DAY;
    default:
      return null;
  }
}

interface RequestContext {
  person: PersonContext;
  situation: Situation;
  query: string;
}
interface RequestContextCache {
  tick: number;
  byHuman: Map<number, RequestContext>;
}
const requestContexts = new WeakMap<WorldState, RequestContextCache>();
/**
 * P8.3: several triggers can ask for the same person's prompt context in one
 * tick (a crowded conversation trigger fires several scenes). Build each
 * person's PersonContext/Situation once per tick instead of once per request.
 */
function requestContextFor(state: WorldState, h: Human): RequestContext {
  let cache = requestContexts.get(state);
  if (!cache || cache.tick !== state.tick) {
    cache = { tick: state.tick, byHuman: new Map() };
    requestContexts.set(state, cache);
  }
  let hit = cache.byHuman.get(h.id);
  if (!hit) {
    const sit = situation(state, h);
    hit = {
      person: personContext(state, h),
      situation: sit,
      query: memoryQuery(state, h, sit),
    };
    cache.byHuman.set(h.id, hit);
  }
  return hit;
}

/** The one place MindRequests are born (C-MIND); the id is `${worldId}:${seq}`. */
export function createMindRequest(
  state: WorldState,
  kind: MindKind,
  people: Human[],
  payload: Record<string, unknown> = {},
  opts: { priority?: Priority; lods?: Lod[] } = {},
): MindRequest {
  const id = `${state.worldId}:${++state.mindSeq}`;
  const lods = opts.lods ?? people.map((p) => effectiveLod(state, p));
  const tier: Tier = tierFor(kind, lods);
  const first = people[0];
  const enriched: Record<string, unknown> = {
    ...payload,
    recentLines: people.flatMap((p) => p.recentLines),
    // P8.6: scene speakers need their own faith for consistent tags.
    participantBeliefs: people.map((p) => ({
      name: p.name,
      faith: p.belief.faith,
      heardVoice: p.belief.heardVoice,
      stance: p.belief.stance,
    })),
  };
  if (first) {
    // C-MURMUR: a perceived whisper rides on the person's next request.
    const intrusive = takeIntrusiveWhisper(state, first.id);
    if (intrusive) enriched.intrusive = intrusive.text;
    // ext: r3 C-HERALD: a perceived idea rides on the person's next request.
    if (first.pendingHeraldIdea !== undefined) {
      enriched.heraldIdea = first.pendingHeraldIdea;
      first.pendingHeraldIdea = undefined;
    }
    enriched.belief = {
      peopleId: first.peopleId,
      heardVoice: first.belief.heardVoice,
      faith: first.belief.faith,
      stance: first.belief.stance,
      awareness: first.belief.awareness,
      conception: first.belief.conception,
    };
    // C-ECO-R3 §5: the speaker's most recent situation rides on the request.
    const speakerSit = speakerSituation(state, first);
    if (speakerSit) enriched.situation = speakerSit;
  }
  const contexts = people.map((p) => requestContextFor(state, p));
  const firstCtx = first ? contexts[0] : undefined;
  const req: MindRequest = {
    id,
    worldId: state.worldId,
    kind,
    tier,
    priority: opts.priority ?? KIND_PRIORITY[kind] ?? 3,
    createdTick: state.tick,
    expiresTick: expiryFor(kind, state.tick, enriched),
    subjects: people.map((p) => p.id),
    persons: contexts.map((c) => c.person),
    situation: firstCtx ? firstCtx.situation : null,
    payload: enriched,
    memoryQuery: firstCtx ? firstCtx.query : '',
  };
  state.mindRequests.push(req);
  state.newMindRequests.push(req);
  // P6.3: the proxy idea hint is consumed by the next PLAN or REACT (personContext read it).
  if (first && (kind === 'PLAN' || kind === 'REACT')) {
    takeProxyIdea(first);
    requestContexts.get(state)?.byHuman.delete(first.id);
  }
  return req;
}

function hasOutstanding(state: WorldState, kind: MindKind, subjectId: number): boolean {
  return state.mindRequests.some((r) => r.kind === kind && r.subjects.includes(subjectId));
}

function isAdultish(h: Human, tick: number): boolean {
  const stage = stageFor(ageOf(h, tick));
  return stage === 'adolescent' || stage === 'adult' || stage === 'elder';
}

/** PLAN at dawn; the base interval is stretched by the pacing multiplier m. */
function planTriggers(state: WorldState): void {
  const m = intervalMultiplier(state);
  for (const h of state.humans) {
    if (!h.alive || !isAdultish(h, state.tick)) continue;
    if (hasOutstanding(state, 'PLAN', h.id)) continue;
    const lod = effectiveLod(state, h);
    h.mind.planDebt += 1;
    const due = BASE_DAYS[lod] * m;
    if (h.mind.planDebt + 1e-9 < due) continue;
    h.mind.planDebt = 0;
    h.mind.lastPlanTick = state.tick;
    createMindRequest(state, 'PLAN', [h]);
  }
}

/** REFLECT at night (20:00), on the same pacing as PLAN. */
function reflectTriggers(state: WorldState): void {
  const m = intervalMultiplier(state);
  for (const h of state.humans) {
    if (!h.alive || !isAdultish(h, state.tick)) continue;
    if (hasOutstanding(state, 'REFLECT', h.id)) continue;
    const lod = effectiveLod(state, h);
    h.mind.reflectDebt += 1;
    const due = BASE_DAYS[lod] * m;
    if (h.mind.reflectDebt + 1e-9 < due) continue;
    h.mind.reflectDebt = 0;
    h.mind.lastReflectTick = state.tick;
    const top = Object.entries(h.actionCounts)
      .filter(([kind]) => !['WANDER', 'SIT', 'SIT_BY_WATER', 'MOVE'].includes(kind))
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0];
    const s = h.belief.sightings;
    const places = [s.sky, s.riverbed, s.summit].filter((t) => t !== null).length;
    createMindRequest(state, 'REFLECT', [h], {
      ...(top ? { todayAction: top } : {}),
      // C-AWARE: someone who has seen it in two places gets that fact named.
      ...(places >= 2 ? { signatureHint: 'two_places' } : {}),
    });
  }
}

/**
 * C-SOCIAL pair cooldown by LOD (times C-LOD pacing m): FOCAL pair 6 game
 * hours, ACTIVE 1 day, any BACKGROUND participant 3 days.
 */
function conversationCooldownFor(state: WorldState, a: Human, b: Human, m: number): number {
  const la = effectiveLod(state, a);
  const lb = effectiveLod(state, b);
  const base =
    la === 'BACKGROUND' || lb === 'BACKGROUND'
      ? 3 * TICKS_PER_DAY
      : la === 'ACTIVE' || lb === 'ACTIVE'
        ? TICKS_PER_DAY
        : 36;
  return Math.round(base * m);
}

/** P5.9: what this person has on their mind today (idol, temple, prophecy, mob, inscription, split, messenger). */
function hotTopicsFor(state: WorldState, h: Human): string[] {
  const out: string[] = [];
  const sameDay = (tick: number) => Math.floor((36 + tick) / 144) === Math.floor((36 + state.tick) / 144);
  if (state.messengerId === h.id) out.push('messenger');
  if (state.artifacts.some((a) => a.kind === 'idol' && sameDay(a.createdTick))) out.push('idol');
  if (state.structures.some((s) => s.kind === 'temple' && s.builtTick !== null && sameDay(s.builtTick))) out.push('temple');
  for (const p of state.prophecies) {
    if (!sameDay(p.claimTick)) continue;
    const claimant = state.humans.find((x) => x.id === p.claimantId);
    if (claimant && claimant.peopleId === h.peopleId) out.push('prophecy');
  }
  if (state.mobs.some((m) => m.active && sameDay(m.formedTick))) out.push('mob');
  if (state.artifacts.some((a) => (a.kind === 'stele' || a.kind === 'tablet') && a.text && sameDay(a.createdTick))) {
    out.push('inscription');
  }
  if (state.people.some((p) => p.parentId !== null && sameDay(p.foundedTick))) out.push('split');
  return out;
}

/**
 * The CONVERSE trigger (C-SOCIAL): two people within 2 tiles talk. One of them
 * followed by the player → CONVERSE_TURN for that person; otherwise a scene.
 */
function conversationTriggers(state: WorldState): void {
  // r5 C-CONVERSATION: adults talk with anyone nearby; children join short scenes with family or carers.
  const living = state.humans.filter((h) => {
    if (!h.alive) return false;
    if (isAdultish(h, state.tick)) return true;
    return stageFor(ageOf(h, state.tick)) === 'child' && ageOf(h, state.tick) >= 4;
  });
  const m = intervalMultiplier(state);
  // pairs already waiting for a scene: a set keeps the dense-village walk fast
  const pending = new Set<number>();
  // P8.3: one active conversation per person at a time. In a dense crowd
  // (warmth around fires, night camps) O(k²) pair combinations would otherwise
  // spawn hundreds of scenes for a single person in one trigger.
  const busy = new Set<number>();
  for (const r of state.mindRequests) {
    if (r.kind !== 'CONVERSE_SCENE' && r.kind !== 'CONVERSE_TURN') continue;
    for (const id of r.subjects) busy.add(id);
    if (r.subjects.length >= 2) {
      const x = r.subjects[0]!;
      const y = r.subjects[1]!;
      pending.add(x < y ? x * 10_000_000 + y : y * 10_000_000 + x);
    }
  }
  // Rotate the starting village each hour so a large gathering cannot monopolise
  // every background conversation. Always allow the followed person's turn.
  const large=living.length>60;
  const offset=large ? (Math.floor(state.tick/6)*17)%living.length : 0;
  const speakers=offset ? living.slice(offset).concat(living.slice(0,offset)) : living;
  let remaining=large ? 4 : Infinity;
  forEachPairWithin(state, speakers, 2, (a0, b0) => {
    if(remaining===0 && a0.id!==state.focus.followedId && b0.id!==state.focus.followedId) return;
    const a = a0.id <= b0.id ? a0 : b0;
    const b = a0.id <= b0.id ? b0 : a0;
    const childPair = !isAdultish(a, state.tick) || !isAdultish(b, state.tick);
    if (childPair) {
      const family =
        a.parents.includes(b.id) || b.parents.includes(a.id) || a.carerId === b.id || b.carerId === a.id ||
        (a.householdId !== null && a.householdId === b.householdId);
      if (!family) return;
    }
    if (busy.has(a.id) || busy.has(b.id)) return;
    // C-QUARREL §2: two with an open quarrel have no small talk.
    if (tieBetween(state, a.id, b.id)?.quarrel) return;
    if (a.action?.kind === 'SLEEP' || b.action?.kind === 'SLEEP') return;
    if (a.action?.kind === 'FLEE' || b.action?.kind === 'FLEE') return;
    const ra = getRegardRaw(state, a.id, b.id);
    const rb = getRegardRaw(state, b.id, a.id);
    const last = Math.max(ra.lastTalkTick ?? -Infinity, rb.lastTalkTick ?? -Infinity);
    if (state.tick - last < conversationCooldownFor(state, a, b, m)) return;
    const pairKey = a.id < b.id ? a.id * 10_000_000 + b.id : b.id * 10_000_000 + a.id;
    if (pending.has(pairKey)) return;
    pending.add(pairKey);
    busy.add(a.id);
    busy.add(b.id);
    ra.lastTalkTick = state.tick;
    rb.lastTalkTick = state.tick;
    ensureTie(state, a.id, b.id);
    const followed = state.focus.followedId;
    const watched = followed === a.id || followed === b.id;
    // An AI speaks the followed person's own lines one by one. In Eco mode a whole talk costs nothing, so there both speak.
    if (watched && !state.mindRuntime.ecoMode) {
      const speaker = followed === a.id ? a : b;
      const other = speaker === a ? b : a;
      createMindRequest(state, 'CONVERSE_TURN', [speaker], {
        otherNames: [other.name],
        transcript: [],
      }, { priority: 2 });
    } else {
      if (!watched) remaining--;
      const hotTopics = [...new Set([...hotTopicsFor(state, a), ...hotTopicsFor(state, b)])];
      const payload: Record<string, unknown> = {
        ...(hotTopics.length > 0 ? { hotTopics } : {}),
        tie: tieTo(state, a, b),
        littleOnes: [littleOneOf(state, a), littleOneOf(state, b)],
      };
      if (gossipDue(state, a, b)) {
        const news = newsFor(state, a, b);
        if (news) payload.news = news;
      }
      createMindRequest(state, 'CONVERSE_SCENE', [a, b], payload, watched ? { priority: 2 } : {});
    }
  });
}

/** A child of theirs who runs about and is not grown yet: the one whom Eco lines about "{child}" are for. */
function littleOneOf(state: WorldState, h: Human): string | null {
  const children = h.children.map((id) => humanById(state, id));
  return children.find((c) => c?.alive && stageFor(ageOf(c, state.tick)) === 'child')?.name ?? null;
}

/** One REACT per person per tick, at the highest salience the tick offered. */
const SALIENCE_EVENT_TYPES = new Set([
  'human.died', 'human.born', 'human.discovered', 'whisper', 'miracle', 'revelation.verified',
  'signature.sighted', 'prophecy.claimed', 'prophecy.resolved', 'preaching.heard', 'people.founded',
  'mob.incited', 'covenant.violated', 'human.bonded', 'artifact.made', 'inscription.made', 'structure.built',
  // ext: r3 events that can trigger a REACT
  'herald.delivered', 'recitation', 'copy_error_found', 'messenger_denounced', 'rescued',
  'missionary_preached', 'taken_to_serve', 'made_servants', 'household_punished',
]);
function reactionTriggers(state: WorldState, events: readonly SimEvent[]): void {
  if (events.length === 0) return;
  const best = new Map<number, { salience: number; text: string; people: number[]; eventClass?: string }>();
  const record = (
    h: Human,
    hit: { salience: number; text: string; people: number[]; eventClass?: string } | null,
  ) => {
    if (!hit) return;
    if (hit.salience >= 8) state.lastBigSalienceTick[h.id] = state.tick;
    const prev = best.get(h.id);
    if (!prev || hit.salience > prev.salience) {
      best.set(h.id, {
        salience: hit.salience,
        text: hit.text,
        people: hit.people,
        ...(hit.eventClass ? { eventClass: hit.eventClass } : {}),
      });
    }
  };
  for (const ev of events) {
    if (!SALIENCE_EVENT_TYPES.has(ev.type)) continue;
    if (ev.type === 'human.discovered') {
      // Only the discoverer and people who know them can react; avoid an
      // O(humans) salience scan per discovery.
      const subject = ev.humanId;
      const subjectHuman = humanById(state, subject);
      const seen = new Set<number>();
      if (subjectHuman && subjectHuman.alive) {
        seen.add(subject);
        record(subjectHuman, {
          salience: SALIENCE.ownDiscovery,
          text: `You learned ${discoveryWords(ev.discovery)}.`,
          people: [],
        });
      }
      if (subjectHuman) {
        const text = `${subjectHuman.name} learned ${discoveryWords(ev.discovery)}.`;
        for (const r of regardsTo(state, subject)) {
          if (seen.has(r.from)) continue;
          seen.add(r.from);
          const h = humanById(state, r.from);
          if (h && h.alive) record(h, { salience: SALIENCE.anothersDiscovery, text, people: [subject] });
        }
        for (const t of tieNeighbors(state, subject)) {
          if (t.familiarity <= 0) continue;
          const other = t.a === subject ? t.b : t.a;
          if (seen.has(other)) continue;
          seen.add(other);
          const h = humanById(state, other);
          if (h && h.alive) record(h, { salience: SALIENCE.anothersDiscovery, text, people: [subject] });
        }
      }
      continue;
    }
    for (const h of state.humans) {
      if (!h.alive) continue;
      record(h, salienceFor(state, h, ev));
    }
  }
  for (const [humanId, hit] of [...best.entries()].sort((x, y) => x[0] - y[0])) {
    const h = humanById(state, humanId);
    if (!h) continue;
    const lod = effectiveLod(state, h);
    const wantsReact =
      hit.salience >= 9 ||
      (hit.salience >= 8 && (lod === 'FOCAL' || lod === 'ACTIVE')) ||
      (hit.salience >= 6 && lod === 'FOCAL');
    if (wantsReact) {
      const priority: Priority = hit.salience >= 9 ? 1 : 2;
      const lods: Lod[] = [hit.salience >= 9 && lod === 'BACKGROUND' ? 'ACTIVE' : lod];
      createMindRequest(
        state,
        'REACT',
        [h],
        { eventText: hit.text, ...(hit.eventClass ? { eventClass: hit.eventClass } : {}) },
        { priority, lods },
      );
    } else {
      emitMemoryWrite(state, h.id, {
        kind: 'observation',
        text: hit.text,
        importance: Math.min(10, Math.max(2, hit.salience)),
        people: hit.people,
        tags: ['event'],
      });
    }
  }

  // NAME at birth: a FOCAL/ACTIVE mother names her child (fallback is the
  // procedural name she already gave it).
  for (const ev of events) {
    if (ev.type !== 'human.born') continue;
    const mother = humanById(state, ev.motherId);
    const child = humanById(state, ev.humanId);
    if (!mother || !child) continue;
    const lod = effectiveLod(state, mother);
    if (lod === 'BACKGROUND') continue;
    if (state.mindRequests.some((r) => r.kind === 'NAME' && r.payload.childId === child.id)) continue;
    createMindRequest(state, 'NAME', [mother], {
      childId: child.id,
      nameQuestion: `A child was born to you. Name ${child.sex === 'F' ? 'her' : 'him'}.`,
      exampleWords: sampleWords(state, mother.peopleId, String(mother.id)),
    });
  }
}

/** Bond offers for mind-tier adults (BACKGROUND keeps the Eco rule in lifeDaily). */
function bondTriggers(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive || h.partnerId !== null) continue;
    if (stageFor(ageOf(h, state.tick)) !== 'adult') continue;
    if (effectiveLod(state, h) === 'BACKGROUND') continue;
    for (const o of state.humans) {
      if (o.id <= h.id || !o.alive || o.partnerId !== null) continue;
      if (stageFor(ageOf(o, state.tick)) !== 'adult') continue;
      if (o.sex === h.sex) continue;
      if (!kinshipAllowed(state, h, o)) continue;
      const regard = regardBetween(state, h.id, o.id);
      const regardBack = regardBetween(state, o.id, h.id);
      const tie = tieBetween(state, h.id, o.id);
      if (!regard || !regardBack || !tie || regard.affinity < 60 || regardBack.affinity < 60 || tie.familiarity < 50) continue;
      if (state.mindRequests.some((r) => r.kind === 'DECIDE' && r.payload.decision === 'bond' && r.subjects.includes(h.id))) continue;
      createMindRequest(state, 'DECIDE', [h], {
        decision: 'bond',
        otherId: o.id,
        questionText: `Will you bond with ${o.name}?`,
        options: [
          { id: 'yes', label: 'bond' },
          { id: 'no', label: 'refuse' },
          { id: 'not_yet', label: 'wait' },
        ],
        deadlineTick: state.tick + 2 * TICKS_PER_DAY,
      }, { priority: 2 });
      break;
    }
  }
}

/** Called once per sim tick, after the humans have acted. */
export function mindTick(state: WorldState): void {
  if (state.tick % 6 === 0) withGroupKnowledge(state, () => collectRequests(state));
  else collectRequests(state);
}

function collectRequests(state: WorldState): void {
  const events = state.eventBuffer.slice();
  const inEra = state.eraFraction !== null;
  if (state.tick % 6 === 0) {
    recomputeLod(state);
    if (!inEra) conversationTriggers(state);
  }
  if (!inEra) {
    if (state.tick % 144 === 0) {
      planTriggers(state);
      bondTriggers(state);
    }
    if (state.tick % 144 === 84) reflectTriggers(state);
    // P6.2: MURMUR_PLAN every 3 game days while the Murmur is awake.
    if (murmurPlanDue(state)) {
      createMindRequest(state, 'MURMUR_PLAN', [], { ...murmurPlanPayload(state) }, { priority: 4 });
    }
  }
  reactionTriggers(state, events);
}

export { BASE_DAYS };
