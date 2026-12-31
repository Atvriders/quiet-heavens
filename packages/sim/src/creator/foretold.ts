import {
  FORETOLD,
  TICKS_PER_DAY,
  calendarAt,
  foretoldIn,
  type ForetoldKind,
  type NamedId,
  type WeatherDay,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { humanById } from '../core/humansIndex.js';
import { weatherNow } from '../weather/now.js';
import { weatherDay } from '../weather/table.js';
import { diaryDay, noteMoment } from '../talk/diary.js';
import { meantIn } from '../talk/facts.js';
import { tellTheVoice } from '../talk/tell.js';
import type { Human } from '../humans/model.js';
import type { CreatorMessageInput } from './deliver.js';

/**
 * C-FORETOLD (round 7): one thing the voice announced that the world can prove
 * right or wrong. `came` and `not` are the lines they say when they come to
 * tell the voice, chosen in the answer (Eco's alone).
 */
export interface ForetoldState {
  what: ForetoldKind;
  who: number | null;
  tick: number;
  fromTick: number;
  dueTick: number;
  status: 'open' | 'came' | 'not';
  came: string;
  not: string;
  threadId: number;
  messageId: number;
}

const DAY = TICKS_PER_DAY;
const THIRTY_DAYS = 30 * DAY;
const DOUBT = 'What the voice said did not come.';
const MAX_FORETOLD = 6;
const MAX_OPEN = 3;
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const wet = (day: WeatherDay): boolean =>
  day.precipMm >= 1 || day.sky === 'rain' || day.sky === 'storm' || day.sky === 'snow';
const stormy = (day: WeatherDay): boolean => day.sky === 'storm';

const activeLight = (state: WorldState): boolean =>
  (state.lights ?? []).some((l) => l.untilTick > state.tick);

const nearWolves = (state: WorldState, h: Human): boolean =>
  state.herds.some((herd) => herd.kind === 'wolf' && herd.size > 0 && far(herd, { x: h.homeX, y: h.homeY }) <= 12);
const nearHerd = (state: WorldState, h: Human): boolean =>
  state.herds.some((herd) => (herd.kind === 'deer' || herd.kind === 'goat') && herd.size > 0 && far(herd, { x: h.homeX, y: h.homeY }) <= 8);

/** The tick at which the clock shows `hour` next, on this day or a later one. */
const nextAt = (state: WorldState, hour: number, from = state.tick): number => {
  const minutes = calendarAt(from).minuteOfDay;
  const wait = Math.ceil((((hour * 60 - minutes) % 1440) + 1440) % 1440 / 10);
  return from + wait;
};

/** End of the calendar day that contains `tick`. */
const dayEnd = (tick: number): number => (diaryDay(tick) + 1) * DAY - 36;

/** C-FORETOLD §2: what is there already when the voice speaks does not count. */
export function fromTickFor(state: WorldState, h: Human, what: ForetoldKind): number {
  const now = state.tick;
  const today = calendarAt(now).dayIndex;
  const nowWeather = weatherNow(state);
  switch (what) {
    case 'rain':
      return wet(weatherDay(state, today)) ? Math.max(now, dayEnd(now)) : now;
    case 'storm':
      return stormy(weatherDay(state, today)) ? Math.max(now, dayEnd(now)) : now;
    case 'dry':
      // Said in the rain, it is about the days that follow.
      return wet(weatherDay(state, today)) ? Math.max(now, dayEnd(now)) : now;
    case 'dark':
      if (nowWeather.dark && state.darkHours && state.darkHours.until > now) return state.darkHours.until;
      return now;
    case 'rainbow':
      if (nowWeather.rainbow && state.rainbowHours && state.rainbowHours.until > now) return state.rainbowHours.until;
      return now;
    case 'light':
      // A light that already stands in this night does not count for another night's light.
      if (nowWeather.isNight && activeLight(state)) return nextAt(state, 6);
      return now;
    case 'water':
      return state.flood ? Math.max(now, state.flood.endTick) : now;
    case 'wolves':
      return nearWolves(state, h) ? now + 1 : now;
    case 'herd':
      return nearHerd(state, h) ? now + 1 : now;
    default:
      return now;
  }
}

/** C-FORETOLD §2: at most three open and at most six remembered. */
export function noteForetold(state: WorldState, h: Human, m: CreatorMessageInput): void {
  const people: NamedId[] = [...meantIn(state, h, m.text), h].map((o) => ({ id: o.id, name: o.name }));
  const found = foretoldIn(m.text, people);
  if (!found) return;
  const who = found.who === 'you' ? h.id : found.who;
  const list = h.foretold ?? [];
  if (list.some((f) => f.status === 'open' && f.what === found.what && f.who === who)) return;
  if (list.filter((f) => f.status === 'open').length >= MAX_OPEN) return;
  const days = found.days ?? (found.what === 'dry' ? 5 : 10);
  const dueTick = (diaryDay(state.tick) + days + 1) * DAY - 36;
  const entry: ForetoldState = {
    what: found.what,
    who,
    tick: state.tick,
    fromTick: fromTickFor(state, h, found.what),
    dueTick,
    status: 'open',
    came: '',
    not: '',
    threadId: m.threadId,
    messageId: m.messageId,
  };
  if (!h.foretold) h.foretold = [];
  h.foretold.push(entry);
  while (h.foretold.length > MAX_FORETOLD) {
    const decided = h.foretold.findIndex((f) => f.status !== 'open');
    h.foretold.splice(decided >= 0 ? decided : 0, 1);
  }
}

function daysCheck(
  state: WorldState,
  f: ForetoldState,
  test: (day: WeatherDay) => boolean,
): boolean {
  const first = diaryDay(f.fromTick);
  const last = Math.min(diaryDay(state.tick), diaryDay(f.dueTick) - 1);
  for (let day = first; day <= last; day += 1) {
    if (test(weatherDay(state, day))) return true;
  }
  return false;
}

/** C-FORETOLD §3: is what was announced there now? */
export function comes(state: WorldState, h: Human, f: ForetoldState): boolean {
  const target = f.who === null ? undefined : humanById(state, f.who);
  const now = weatherNow(state);
  switch (f.what) {
    case 'rain':
      return daysCheck(state, f, wet);
    case 'storm':
      return daysCheck(state, f, stormy);
    case 'dry': {
      if (state.tick < f.dueTick) return false;
      const first = diaryDay(f.fromTick);
      const last = diaryDay(f.dueTick) - 1;
      if (first > last) return false;
      for (let day = first; day <= last; day += 1) {
        if (wet(weatherDay(state, day))) return false;
      }
      return true;
    }
    case 'dark':
      return now.dark === true;
    case 'rainbow':
      return now.rainbow === true;
    case 'light':
      return now.isNight && activeLight(state);
    case 'water':
      return Boolean(state.flood && state.flood.level >= 0);
    case 'birth': {
      if (target && !target.alive) return false;
      return state.humans.some((child) => {
        if (child.birthTick < f.fromTick || child.birthTick >= f.dueTick || child.birthTick > state.tick) return false;
        return target ? child.parents.includes(target.id) : child.peopleId === h.peopleId;
      });
    }
    case 'death': {
      if (target) return !target.alive;
      return state.humans.some((o) => o.peopleId === h.peopleId && o.deathTick !== null
        && o.deathTick >= f.fromTick && o.deathTick <= state.tick);
    }
    case 'wolves':
      return nearWolves(state, h);
    case 'herd':
      return nearHerd(state, h);
  }
}

const predictionPhrase = (f: ForetoldState, whoName: string | null): string => {
  switch (f.what) {
    case 'rain': return 'it would rain';
    case 'storm': return 'the storm would come';
    case 'dry': return 'no rain would fall';
    case 'dark': return 'it would grow dark';
    case 'light': return 'a light would come in the night';
    case 'rainbow': return 'the rainbow would come';
    case 'water': return 'the great water would come';
    case 'birth': return whoName ? `${whoName} would have a child` : 'a child would be born';
    case 'death': return whoName ? `${whoName} would die` : 'somebody would die';
    case 'wolves': return 'the wolves would come';
    case 'herd': return 'the herd would come';
  }
};

function resolve(state: WorldState, h: Human, f: ForetoldState, came: boolean): void {
  f.status = came ? 'came' : 'not';
  emit(state, 'foretold.resolved', { humanId: h.id, what: f.what, whoId: f.who, came });
  const whoName = f.who === null ? null : humanById(state, f.who)?.name ?? 'somebody';
  const outcome = came ? FORETOLD[f.what].came.replace('{who}', whoName ?? 'somebody') : 'it did not come';
  emitMemoryWrite(state, h.id, {
    kind: 'revelation',
    text: `The voice said that ${predictionPhrase(f, whoName)}, and ${outcome}.`,
    importance: 8,
    tags: ['foretold', f.what, came ? 'came' : 'not'],
  });
  if (came) noteMoment(state, h, state.tick, {
    kind: 'came_true', part: 'did', who: f.who === null ? [] : [f.who], w: 8,
  });
  const prior = (h.foretold ?? []).filter((o) => o !== f && o.what === f.what && o.status !== 'open'
    && f.tick - o.tick >= 0 && f.tick - o.tick <= THIRTY_DAYS).length;
  const delta = (came ? 0.08 : -0.06) * (0.5 ** prior);
  h.belief.trustInVoice = Math.max(0, Math.min(1, h.belief.trustInVoice + delta));
  if (!came) {
    if (!h.belief.doubts.includes(DOUBT)) {
      h.belief.doubts.push(DOUBT);
      if (h.belief.doubts.length > 8) h.belief.doubts.splice(0, h.belief.doubts.length - 8);
    }
  }
  const words = came ? f.came : f.not;
  if (words && words.trim()) {
    tellTheVoice(state, h, words, { threadId: f.threadId, messageId: f.messageId }, false);
  }
}

/** C-FORETOLD §3 and §4: once an hour, for each person who lives. */
export function foretoldHourly(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive || !h.foretold?.length) continue;
    for (const f of [...h.foretold]) {
      if (f.status !== 'open') continue;
      // C-FORETOLD §3: whoever is announced to have a child or to die, and is dead already, ends it.
      if ((f.what === 'birth' || f.what === 'death') && f.who !== null) {
        const target = humanById(state, f.who);
        if (target && !target.alive) {
          resolve(state, h, f, f.what === 'death');
          continue;
        }
      }
      if (state.tick >= f.dueTick) {
        const came = state.tick >= f.fromTick && comes(state, h, f);
        resolve(state, h, f, came);
        continue;
      }
      if (state.tick < f.fromTick) continue;
      if (f.what === 'dry') continue;
      if (comes(state, h, f)) resolve(state, h, f, true);
    }
  }
}
