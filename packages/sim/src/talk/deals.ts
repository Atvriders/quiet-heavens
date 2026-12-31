import { TICKS_PER_DAY, WONDERS, type ActionKind, type DealAsked, type ForetoldKind, type WonderId } from '@qh/contracts';
import { emit } from '../core/events.js';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import type { Human, TargetRef } from '../humans/model.js';
import { comes, fromTickFor, type ForetoldState } from '../creator/foretold.js';
import { weatherDay } from '../weather/table.js';
import { diaryDay, noteMoment } from './diary.js';
import { endDeal, takeErrand } from './errands.js';
import { tellTheVoice } from './tell.js';

/**
 * C-DEAL (round 7): one promise between the voice and one person, with a part for each.
 * They begin, or the voice begins; a broken deal is remembered as a broken promise too.
 */
export interface DealState {
  act: ActionKind;
  /** what the errand is aimed at, already resolved */
  target: TargetRef | null;
  /** the name it was agreed with: 'hut', 'Bay' */
  targetText: string | null;
  /** whom it is aimed at, when that is somebody */
  who: string | null;
  wonder: WonderId;
  first: 'they' | 'voice';
  /** their own part is done, and they wait for the voice */
  done: boolean;
  tick: number;
  later: boolean;
  then: 'peace' | 'gift' | null;
  /** the words chosen in the answer */
  doneWord: string;
  failedWord: string;
  lackingWord: string;
  lateWord: string;
  keptWord: string;
  threadId: number;
  messageId: number;
  doneTick: number | null;
  seenTick: number | null;
  /** the voice's part was seen; when they began, this waits for their part to end */
  voiceDone: boolean;
  /** when the voice began, their errand has started after they saw it */
  errandStarted: boolean;
  lateSaid: boolean;
  /** C-FORETOLD §2: an ordinary wonder after this tick counts; the window is thirty days */
  fromTick: number;
  dueTick: number;
}

const DAY = TICKS_PER_DAY;
const naturalKinds: Partial<Record<WonderId, ForetoldKind>> = {
  rain: 'rain', storm: 'storm', dry_spell: 'dry', dark_noon: 'dark', rainbow: 'rainbow',
  guiding_light: 'light', high_water: 'water', low_water: 'water', bless_child: 'birth', call_herd: 'herd',
};

const promiseText = (d: Pick<DealState, 'wonder'>): string =>
  `The voice promised ${WONDERS[d.wonder]?.noun ?? d.wonder}.`;

function nextPromiseId(state: WorldState): number {
  state.counters.creatorPromise = (state.counters.creatorPromise ?? 0) + 1;
  return state.counters.creatorPromise;
}

/** C-FORETOLD §2: rain already falling does not count; its whole spell is what is already there. */
function naturalFromTick(state: WorldState, h: Human, what: ForetoldKind): number {
  const d = diaryDay(state.tick);
  const wet = (n: number): boolean => {
    const day = weatherDay(state, n);
    return what === 'rain'
      ? day.precipMm >= 1 || day.sky === 'rain' || day.sky === 'storm' || day.sky === 'snow'
      : day.sky === 'storm';
  };
  if ((what === 'rain' || what === 'storm') && wet(d)) {
    let next = d + 1;
    while (wet(next)) next += 1;
    return next * TICKS_PER_DAY - 36;
  }
  return fromTickFor(state, h, what);
}

function startDealErrand(state: WorldState, h: Human, d: DealState, later: boolean): boolean {
  const asked: DealAsked = {
    act: d.act, target: d.targetText, later, then: d.then,
    done: d.doneWord, failed: d.failedWord, lacking: d.lackingWord,
    wonder: d.wonder, first: d.first, late: d.lateWord, kept: d.keptWord,
  };
  const before = h.errand;
  takeErrand(state, h, asked, d.target, { threadId: d.threadId, messageId: d.messageId });
  return h.errand !== undefined && h.errand !== before;
}

/** The wonder was seen: now it is their turn, as soon as they have finished what else they do for the voice. */
function theirTurn(state: WorldState, h: Human, d: DealState): void {
  d.seenTick = state.tick;
  d.errandStarted = true;
  if (!h.errand && !startDealErrand(state, h, d, false)) failDeal(state, h, d);
}

/** C-DEAL §3: an agreed deal is kept like an errand; one is open at a time. */
export function takeDeal(
  state: WorldState,
  h: Human,
  asked: DealAsked,
  target: TargetRef | null,
  thread: { threadId: number; messageId: number },
): void {
  if (h.deal) return;
  const who = target?.kind === 'human' && typeof target.id === 'number' ? humanById(state, target.id)?.name ?? null : null;
  const what = naturalKinds[asked.wonder as WonderId] ?? null;
  const d: DealState = {
    act: asked.act,
    target,
    targetText: asked.target,
    who,
    wonder: asked.wonder as WonderId,
    first: asked.first,
    done: false,
    tick: state.tick,
    later: asked.later,
    then: asked.then ?? null,
    doneWord: asked.done,
    failedWord: asked.failed,
    lackingWord: asked.lacking,
    lateWord: asked.late,
    keptWord: asked.kept,
    threadId: thread.threadId,
    messageId: thread.messageId,
    doneTick: null,
    seenTick: null,
    voiceDone: false,
    errandStarted: false,
    lateSaid: false,
    fromTick: what ? naturalFromTick(state, h, what) : state.tick,
    dueTick: (diaryDay(state.tick) + 30 + 1) * DAY - 36,
  };
  h.deal = d;
  if (d.first === 'they' && !startDealErrand(state, h, d, d.later)) failDeal(state, h, d);
}

function keepDeal(state: WorldState, h: Human, d: DealState): void {
  endDeal(state, h, 'kept');
  h.belief.trustInVoice = Math.max(0, Math.min(1, h.belief.trustInVoice + 0.08));
  noteMoment(state, h, state.tick, { kind: 'kept', part: 'got', who: [], w: 8 });
  emit(state, 'promise.kept', { promiseId: nextPromiseId(state), humanId: h.id, text: promiseText(d) });
  if (d.keptWord.trim()) tellTheVoice(state, h, d.keptWord, { threadId: d.threadId, messageId: d.messageId }, true);
}

function breakDeal(state: WorldState, h: Human, d: DealState): void {
  endDeal(state, h, 'broken');
  h.belief.trustInVoice = Math.max(0, Math.min(1, h.belief.trustInVoice - 0.1));
  const doubt = 'A promise was not kept.';
  if (!h.belief.doubts.includes(doubt)) {
    h.belief.doubts.push(doubt);
    if (h.belief.doubts.length > 8) h.belief.doubts.splice(0, h.belief.doubts.length - 8);
  }
  noteMoment(state, h, state.tick, { kind: 'broken', part: 'got', who: [], w: 8 });
  state.creatorPromises ??= [];
  const text = promiseText(d);
  const id = nextPromiseId(state);
  state.creatorPromises.push({ id, humanId: h.id, text, madeTick: d.tick, status: 'broken' });
  emit(state, 'promise.broken', { promiseId: id, humanId: h.id, text });
}

/** C-DEAL §3: a wonder is seen by whoever it is done to, those who are there, or when it comes by itself. */
export function wonderFor(state: WorldState, kind: string, seenBy?: readonly Human[] | ReadonlySet<number>): void {
  const seen: ReadonlySet<number> | null = seenBy === undefined
    ? null
    : Array.isArray(seenBy)
      ? new Set((seenBy as readonly Human[]).map((h) => h.id))
      : seenBy as ReadonlySet<number>;
  for (const h of state.humans) {
    if (!h.alive || !h.deal) continue;
    const d = h.deal;
    if (d.wonder !== kind || (seen && !seen.has(h.id))) continue;
    if (d.first === 'voice') {
      if (d.errandStarted) continue;
      theirTurn(state, h, d);
    } else {
      if (d.voiceDone) continue;
      d.voiceDone = true;
      d.seenTick = state.tick;
      if (d.done) keepDeal(state, h, d);
    }
  }
}

function naturalWonderCame(state: WorldState, h: Human, d: DealState): boolean {
  const what = naturalKinds[d.wonder];
  if (!what) return false;
  const f: ForetoldState = {
    what, who: null, tick: d.tick, fromTick: d.fromTick, dueTick: d.dueTick,
    status: 'open', came: '', not: '', threadId: d.threadId, messageId: d.messageId,
  };
  return comes(state, h, f);
}

/** C-DEAL §3 and §4: once an hour, the voice's part when it comes by itself, then late and broken. */
export function dealsHourly(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive || !h.deal) continue;
    const d = h.deal;
    const waitingForWonder = (d.first === 'they' && !d.voiceDone) || (d.first === 'voice' && !d.errandStarted);
    if (waitingForWonder && naturalWonderCame(state, h, d)) {
      if (d.first === 'voice') {
        theirTurn(state, h, d);
      } else {
        d.seenTick = state.tick;
        d.voiceDone = true;
      }
    }
    if (!h.deal) continue;
    const cur = h.deal;
    // Another errand came between: now that it is over, they turn to their part of the deal (again).
    if (!h.errand && (cur.first === 'they' ? !cur.done : cur.errandStarted)) {
      const later = cur.later && diaryDay(state.tick) === diaryDay(cur.tick);
      if (!startDealErrand(state, h, cur, later)) { failDeal(state, h, cur); continue; }
    }
    if (cur.first === 'they') {
      if (!cur.done) continue;
      if (cur.voiceDone) { keepDeal(state, h, cur); continue; }
      const waited = state.tick - (cur.doneTick ?? cur.tick);
      if (!cur.lateSaid && waited >= 3 * DAY) {
        cur.lateSaid = true;
        if (cur.lateWord.trim()) tellTheVoice(state, h, cur.lateWord, { threadId: cur.threadId, messageId: cur.messageId }, true);
      }
      if (waited >= 10 * DAY) breakDeal(state, h, cur);
    } else if (!cur.errandStarted && state.tick - cur.tick >= 10 * DAY) {
      // C-DEAL §4: if the voice was to begin and did not, it costs nothing.
      h.deal = undefined;
    }
  }
}

/** C-DEAL §4: when their own part fails, they say so and the voice owes nothing. */
export function failDeal(state: WorldState, h: Human, d: DealState): void {
  endDeal(state, h, 'failed');
  if (d.failedWord.trim()) tellTheVoice(state, h, d.failedWord, { threadId: d.threadId, messageId: d.messageId }, true);
}
