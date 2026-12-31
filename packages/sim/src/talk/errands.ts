import { LACKS, Rng, TICKS_PER_DAY, VOICE_WORKS, thingText, type ActionKind, type DealEnded, type ErrandAsked, type ItemKind, type Lack, type VoiceWork } from '@qh/contracts';
import { emit } from '../core/events.js';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import type { ActionOutcome } from '../humans/actions.js';
import type { Human, TargetRef } from '../humans/model.js';
import { planSite } from '../build/sites.js';
import { addItemForce, NUTRITION, removeItem } from '../humans/items.js';
import { makePeace } from '../social/quarrel.js';
import { tieBetween } from '../social/relationships.js';
import { noteMoment, diaryDay } from './diary.js';
import { nextStep } from './means.js';
import { tellTheVoice } from './tell.js';

/**
 * C-ERRAND (round 7): the voice asked for something and this person agreed. They do it with the same acts as everybody else,
 * and when it is done, or could not be done, they tell the voice in the words that were chosen when they agreed.
 */
export interface Errand {
  act: ActionKind;
  target: TargetRef | null;
  /** what to do on arrival: end a quarrel, or give something to eat */
  then?: 'peace' | 'gift' | null;
  askedTick: number;
  /** they do not start before this */
  fromTick: number;
  dueTick: number;
  /** what they are about to do for it: the act, or what has to come first; null when nothing can be done at the moment, and why */
  step: ActionKind | null;
  lack: Lack | null;
  /** when they look at it again, if something else came between */
  againTick: number;
  /** how often they have set out for a step */
  steps: number;
  /** ... in a row without getting to it */
  tries: number;
  /** how often the act came to its end with nothing to show for it */
  empty: number;
  /** the building they work on, once they have carried something there or put their hands to it */
  siteId: number | null;
  /** C-WORKS: at most four hours a day of work and fetching for a building asked for by the voice */
  today?: { day: number; ticks: number };
  threadId: number;
  messageId: number;
  done: string;
  failed: string;
  lacking: string;
  /** C-DEAL §3: this is their part of the deal; no other errand settles it */
  forDeal?: true;
}
export interface Gained {
  thing: string | null;
  qty: number;
}

/** After this many days they give up, and say so. */
const PATIENCE: Partial<Record<ActionKind, number>> = { BUILD: 4 };
const TRIES = 4;
const AN_HOUR = 6;
/** Hunters and fishers know that it takes more than one go. */
const GOES: Partial<Record<ActionKind, number>> = { HUNT: 4, FISH: 4 };
/** Nobody goes to and fro for one thing for ever. */
const STEPS = 30;
/** These bring something home, or they were for nothing. */
const FOR_SOMETHING = new Set<ActionKind>(['FORAGE', 'HUNT', 'FISH', 'HARVEST', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'CRAFT', 'COOK']);
/** Nobody is torn out of these. */
const LEFT_ALONE = new Set<ActionKind>(['SLEEP', 'FLEE', 'BURY', 'CARE', 'DEFEND', 'DRINK', 'EAT']);
/** the next time that it is six in the morning, which is where a day of ticks begins */
const nextMorning = (tick: number): number => (Math.floor(tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY;
const isVoiceWork = (s: string | null | undefined): s is VoiceWork =>
  typeof s === 'string' && Object.prototype.hasOwnProperty.call(VOICE_WORKS, s);
const FETCH_STEPS = new Set<ActionKind>(['GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'FORAGE']);

export function takeErrand(state: WorldState, h: Human, asked: ErrandAsked, target: TargetRef | null, thread: { threadId: number; messageId: number }): void {
  let errandTarget = target;
  let voiceKind: VoiceWork | null = null;
  let siteId: number | null = null;
  if (asked.act === 'BUILD' && isVoiceWork(asked.target)) {
    voiceKind = asked.target;
    errandTarget = { kind: 'resourceKind', id: voiceKind };
    const home = { x: h.homeX, y: h.homeY };
    const farOf = (s: { x: number; y: number }): number => Math.max(Math.abs(s.x - home.x), Math.abs(s.y - home.y));
    // Somebody else may already have begun it: help with that site instead.
    let site = state.structures.find((s) => s.kind === voiceKind && s.builtTick === null && farOf(s) <= 18);
    const stands = state.structures.some((s) => s.kind === voiceKind && s.builtTick !== null && s.condition > 0 && farOf(s) <= 18);
    if (stands) return;
    if (!site) {
      if (state.structures.some((s) => s.builtTick === null && farOf(s) <= 18 && s.kind !== voiceKind)) return;
      const needs = VOICE_WORKS[voiceKind][0]!.needs as readonly string[];
      const known = new Set<string>(state.humans.filter((o) => o.alive && o.peopleId === h.peopleId).flatMap((o) => o.knowledge));
      if (!needs.every((d) => known.has(d))) return;
      site = planSite(state, h, voiceKind as import('../build/basic.js').StructureKind) ?? undefined;
      if (site) site.data.forVoice = h.id;
    }
    if (!site) return;
    siteId = site.id;
    if (site.data.forVoice === undefined || site.data.forVoice === null) site.data.forVoice = h.id;
  }
  const fromTick = asked.later ? nextMorning(state.tick) : state.tick;
  h.errand = {
    act: asked.act, target: errandTarget ?? target, then: asked.then ?? undefined, askedTick: state.tick, fromTick,
    dueTick: fromTick + (voiceKind ? 30 : PATIENCE[asked.act] ?? 1) * TICKS_PER_DAY,
    step: null, lack: null, againTick: fromTick, steps: 0, tries: 0, empty: 0, siteId,
    ...(voiceKind ? { today: { day: diaryDay(state.tick), ticks: 0 } } : {}),
    ...thread, done: asked.done, failed: asked.failed, lacking: asked.lacking,
  };
  // While it is their turn in a deal, the same thing asked once more ("Go and get the wood now!") is still that one deal.
  const deal = h.deal;
  if (deal && deal.act === asked.act && deal.targetText === asked.target && (deal.first === 'they' ? !deal.done : deal.errandStarted)) {
    Object.assign(h.errand, { forDeal: true, done: deal.doneWord, failed: deal.failedWord, lacking: deal.lackingWord });
  }
  if (!asked.later) setOut(state, h);
}

/** The next thing to do for it: the act itself, or what has to come first. */
function setOut(state: WorldState, h: Human): void {
  const e = h.errand!;
  const next = nextStep(state, h, e.act, e.target);
  e.tries += 1;
  e.steps += 1;
  e.againTick = state.tick + AN_HOUR;
  e.lack = typeof next === 'string' ? next : null;
  if (typeof next === 'string') {
    e.step = null;
    // Too late to get there and back today: at first light.
    if (next === 'late') [e.fromTick, e.dueTick, e.tries] = [nextMorning(state.tick), Math.max(e.dueTick, nextMorning(state.tick) + TICKS_PER_DAY), 0];
    return;
  }
  e.step = next.act;
  h.forcedAction = next.act;
  h.forcedTarget = next.target;
  if (h.action && !LEFT_ALONE.has(h.action.kind) && e.steps === 1) {
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
  }
}

/** "{got}. My arms are shaking." -> "Three fish. My arms are shaking." */
const filled = (text: string, slot: '{got}' | '{why}', value: string): string => text.replaceAll(slot, value).replace(/(^|[.!?…]\s+)([a-z])/g, (_all, before: string, letter: string) => `${before}${letter.toUpperCase()}`);

/** C-DEAL §5: a deal is over, and they keep in mind how it ended. */
export function endDeal(state: WorldState, h: Human, ended: DealEnded['ended']): void {
  const { act, who, wonder } = h.deal!;
  h.deal = undefined;
  h.lastDeal = { act, who, wonder, ended, tick: state.tick };
}

/** C-ERRAND §6: the voice has taken back what it asked for. They leave it, and nobody owes anything. */
export function callOff(state: WorldState, h: Human, what: 'errand' | 'deal'): void {
  const e = h.errand;
  // Their own part is all that was left of a deal in which the voice has done its own: they are even.
  if (h.deal && !h.deal.done && (what === 'deal' || e?.forDeal)) endDeal(state, h, h.deal.errandStarted ? 'kept' : 'off');
  if (!e || (what === 'deal' && !e.forDeal)) return;
  h.errand = undefined;
  if (e.step === null) return;
  if (h.forcedAction === e.step) {
    h.forcedAction = null;
    h.forcedTarget = undefined;
  }
  if (h.action?.kind === e.step && !LEFT_ALONE.has(e.step)) {
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
  }
}

function report(state: WorldState, h: Human, ok: boolean, got = 'it'): void {
  const e = h.errand!;
  const deal = h.deal;
  const text = ok ? filled(e.done, '{got}', got) : e.lack ? filled(e.lacking, '{why}', LACKS[e.lack]) : e.failed;
  h.errand = undefined;
  noteMoment(state, h, state.tick, { kind: 'errand', part: 'did', who: e.target?.kind === 'human' && e.target.id !== undefined ? [e.target.id] : [], thing: e.act, qty: ok ? 1 : 0, w: 5 });
  if (deal && e.forDeal) {
    if (deal.first === 'they') {
      if (ok) {
        deal.done = true;
        deal.doneTick = state.tick;
      } else endDeal(state, h, 'failed');
    } else {
      // C-DEAL §3: when the voice began, their part is the end of the deal.
      endDeal(state, h, ok ? 'kept' : 'failed');
    }
  }
  tellTheVoice(state, h, text, e, true);
}

/** Once a tick, after the tick's own act, for everybody who has an errand. */
export function errandStep(state: WorldState, h: Human, outcome: ActionOutcome | null, gained: Gained | null): void {
  const e = h.errand;
  if (!e || state.tick < e.fromTick) return;
  const voiceKind = e.act === 'BUILD' && e.target?.kind === 'resourceKind' && isVoiceWork(e.target.id) ? e.target.id : null;
  if (voiceKind) {
    const today = diaryDay(state.tick);
    if (!e.today || e.today.day !== today) e.today = { day: today, ticks: 0 };
    const worked = outcome?.kind ?? null;
    if (worked === 'BUILD' || (e.step !== null && worked === e.step && FETCH_STEPS.has(e.step))) e.today.ticks += 1;
    const site = e.siteId !== null ? state.structures.find((s) => s.id === e.siteId) : undefined;
    if (!(site && site.builtTick !== null) && e.today.ticks >= 24) {
      const next = nextMorning(state.tick);
      if (e.fromTick < next) {
        e.fromTick = next;
        e.againTick = next;
        e.tries = 0;
        e.steps = 0;
        h.forcedAction = null;
        h.forcedTarget = undefined;
        if (h.action && (h.action.kind === 'BUILD' || h.action.kind === e.step)) {
          h.action = null;
          h.path = null;
          h.pathIndex = 0;
        }
      }
      return;
    }
  }
  const ended = outcome?.completed === true ? outcome.kind : null;
  // C-QUARREL §4: when the talk ends beside the other one, they agree as their nature allows.
  if (e.then === 'peace' && ended === 'TALK') {
    const other = e.target?.kind === 'human' && typeof e.target.id === 'number' ? humanById(state, e.target.id) : undefined;
    if (!other || !other.alive || Math.max(Math.abs(other.x - h.x), Math.abs(other.y - h.y)) > 3) return report(state, h, false);
    const tie = tieBetween(state, h.id, other.id);
    if (!tie?.quarrel) return report(state, h, true, 'it');
    const rng = new Rng([...state.rng.social!] as [number, number, number, number]);
    const r = rng.next();
    state.rng.social = rng.s;
    if (r < 0.4 + 0.5 * other.traits.empathy) {
      makePeace(state, h, other);
      return report(state, h, true, 'it');
    }
    return report(state, h, false);
  }
  // C-ADVICE §3: a gift is one or two units of what they carry, eaten by the one who was hungry.
  if (e.then === 'gift' && ended === 'TALK') {
    const other = e.target?.kind === 'human' && typeof e.target.id === 'number' ? humanById(state, e.target.id) : undefined;
    if (!other || !other.alive || Math.max(Math.abs(other.x - h.x), Math.abs(other.y - h.y)) > 3) return report(state, h, false);
    const slot = h.inventory
      .filter((s) => s.qty > 0 && (NUTRITION[s.item as ItemKind] ?? 0) > 0)
      .sort((a, b) => (NUTRITION[b.item as ItemKind] ?? 0) - (NUTRITION[a.item as ItemKind] ?? 0) || a.item.localeCompare(b.item))[0];
    const qty = Math.min(2, slot?.qty ?? 0);
    if (!slot || qty <= 0) return report(state, h, false);
    const item = slot.item as ItemKind;
    removeItem(h, item, qty);
    addItemForce(state, other, item, qty);
    emit(state, 'food.shared', { fromId: h.id, toId: other.id, item, qty });
    return report(state, h, true, 'it');
  }
  if (e.act === 'BUILD') {
    // Asked for a building, they come back to it until it stands, whoever lays the last stone.
    const at = outcome?.kind !== 'BUILD' ? null : outcome.target?.kind === 'structure' ? outcome.target.id : h.action?.data?.sid;
    const here = typeof at === 'number' ? state.structures.find((s) => s.id === at) : undefined;
    if (here && Math.max(Math.abs(here.x - h.x), Math.abs(here.y - h.y)) <= 2) e.siteId = here.id;
    const site = e.siteId === null ? undefined : state.structures.find((s) => s.id === e.siteId);
    if (site && site.builtTick !== null) return report(state, h, true);
    if (ended === 'BUILD' && site) return setOut(state, h);
  }
  if (ended === e.act) {
    if (!FOR_SOMETHING.has(e.act) || (gained?.qty ?? 0) > 0) return report(state, h, true, gained?.thing ? thingText(gained.thing, gained.qty) : 'it');
    if (++e.empty >= (GOES[e.act] ?? 2)) return report(state, h, false);
    return setOut(state, h);
  }
  if (h.action && (h.action.kind === e.act || h.action.kind === e.step)) {
    e.tries = 0;
    return;
  }
  if (ended !== null && ended === e.step) return setOut(state, h);
  // Neither under way nor about to be: hunger, a wolf or a wall came between.
  if (e.step === null || h.forcedAction !== e.step) {
    if (e.steps === 0 || (!h.action && state.tick >= e.againTick)) {
      if (e.tries >= TRIES || e.steps >= STEPS) return report(state, h, false);
      setOut(state, h);
    }
  }
  if (state.tick >= e.dueTick) report(state, h, false);
}
