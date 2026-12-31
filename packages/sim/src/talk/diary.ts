import { TICKS_PER_DAY, WONDERS, WONDER_SIGHT_TILES, type ActionKind, type MomentKind, type Reason, type SimEvent } from '@qh/contracts';
import { humanById } from '../core/humansIndex.js';
import type { WorldState } from '../core/state.js';
import { foodUnits } from '../humans/items.js';
import { kinOf } from '../humans/life.js';
import type { ActionOutcome } from '../humans/actions.js';
import type { Gained } from './errands.js';
import { WARMUP_START } from '../weather/table.js';
import { ageOf, type Human } from '../humans/model.js';
import { regardBetween } from '../social/relationships.js';
import { lookAround } from '../social/spatial.js';
import type { Whole } from '../core/shapes.js';

/**
 * C-DIARY (round 7): what people remember of their days, so that they can tell it. It is filled from acts that were
 * finished and from the events of the tick, it never decides anything, and it draws no random numbers.
 */

export interface DiaryDeed {
  act: ActionKind;
  /** how often on that day */
  n: number;
  who: number[];
  x: number;
  y: number;
  /** what it brought, and how much; `qty` 0 when they came back with nothing */
  thing?: string;
  qty?: number;
  why?: Reason;
}
export interface DiaryDay {
  day: number;
  deeds: DiaryDeed[];
}
export interface DiaryMoment {
  kind: MomentKind;
  tick: number;
  part: 'did' | 'got' | 'saw';
  who: number[];
  x: number;
  y: number;
  thing?: string;
  qty?: number;
  /** 0 to 10: how long it is remembered */
  w: number;
}
export interface Diary {
  days: DiaryDay[];
  life: DiaryMoment[];
  /** the last dream that was sent to them, as they would tell it */
  dream?: { tick: number; text: string };
}

/** today and the seven days before */
export const DIARY_DAYS = 8;
/** kinds of work that are remembered of one day */
const DEEDS_A_DAY = 6;
export const LIFE_MOMENTS = 24;
export const TIDINGS = 12;
/** a moment of this weight is news for the whole people */
const NEWS_WEIGHT = 5;
const NOT_WORTH_TELLING = new Set<ActionKind>(['MOVE', 'WANDER', 'FLEE']);
const EVERYDAY = new Set<ActionKind>(['EAT', 'DRINK', 'SLEEP', 'REST', 'SIT', 'WARM']);
const TOGETHER = new Set<ActionKind>(['TALK', 'TEACH', 'TELL_STORY', 'PLAY', 'CARE', 'COURT', 'BOND', 'ARGUE', 'FIGHT', 'DEFEND', 'INCITE', 'THROW_STONE']);
const BRINGS = new Set<ActionKind>(['FORAGE', 'HUNT', 'FISH', 'HARVEST', 'HERD', 'COOK', 'GATHER_WOOD', 'GATHER_STONE', 'GATHER_REEDS', 'GATHER_CLAY', 'CRAFT']);

/** Days are counted from midnight to midnight (tick 0 is six in the morning). */
export const diaryDay = (tick: number): number => Math.floor((tick + 36) / TICKS_PER_DAY);
const near = (a: { x: number; y: number }, b: { x: number; y: number }, reach: number): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= reach;
const diaryOf = (h: Human): Diary => (h.diary ??= { days: [], life: [] });

/** Every record is built with all of its fields in the same order, also after loading: thousands of them are looked through
 * every day, and records of one shape are read several times as fast. `Whole` makes sure that no field is forgotten here. */
const deedOf = (d: DiaryDeed): Whole<DiaryDeed> => ({ act: d.act, n: d.n, who: d.who, x: d.x, y: d.y, thing: d.thing, qty: d.qty, why: d.why });
const momentOf = (m: Omit<DiaryMoment, 'tick' | 'x' | 'y'> & { x?: number; y?: number }, tick: number, x: number, y: number): Whole<DiaryMoment> =>
  ({ kind: m.kind, tick, part: m.part, who: m.who, x: m.x ?? x, y: m.y ?? y, thing: m.thing, qty: m.qty, w: m.w });
export function loadedDiaries(state: WorldState): void {
  const moments = (list: DiaryMoment[]): DiaryMoment[] => list.map((m) => momentOf(m, m.tick, m.x, m.y));
  for (const h of state.humans) {
    if (!h.diary) continue;
    for (const page of h.diary.days) page.deeds = page.deeds.map(deedOf);
    h.diary.life = moments(h.diary.life);
  }
  for (const [people, list] of Object.entries(state.tidings ?? {})) state.tidings![Number(people)] = moments(list);
}

/** It is looked at in the same moment and then not needed any more. */
const bag = new Map<string, number>();
/** What somebody carries just before the last moment of work that brings something; null for all other moments. */
export function carriedBefore(h: Human): Map<string, number> | null {
  if (!h.action || h.action.durationTicks > 1 || !BRINGS.has(h.action.kind)) return null;
  bag.clear();
  for (const slot of h.inventory) bag.set(slot.item, slot.qty);
  return bag;
}

function reasonOf(state: WorldState, h: Human, act: ActionKind): Reason | undefined {
  if (h.errand?.act === act) return 'asked';
  switch (act) {
    case 'EAT': return 'hunger';
    case 'DRINK': return 'thirst';
    case 'SLEEP': case 'REST': return 'tired';
    case 'WARM': case 'MAKE_FIRE': case 'TEND_FIRE': return 'cold';
    case 'MOURN': case 'BURY': return 'grief';
    case 'CARE': case 'COURT': case 'BOND': return 'love';
    case 'PLAY': return 'play';
    case 'PRAY': case 'WORSHIP': case 'OFFER': case 'PREACH': return h.belief.heardVoice ? 'voice' : 'habit';
    default:
  }
  if (h.planSteps.some((s) => s.action === act && s.fate === 'done')) return 'plan';
  if (BRINGS.has(act) && (h.needs.satiety < 50 || foodUnits(h) < 4) && !act.startsWith('GATHER')) return 'hunger';
  if ((act === 'HUNT' && h.roles.includes('hunter')) || (act === 'HARVEST' && h.roles.includes('farmer')) || (act === 'CARVE' && h.roles.includes('carver'))) return 'role';
  if (act === 'TALK' && h.needs.social < 50) return 'lonely';
  void state;
  return 'habit';
}

/** Today's page, a new one if there is none yet; the oldest go. */
function pageOf(diary: Diary, day: number): DiaryDay {
  const { days } = diary;
  let page = days.length > 0 ? days[days.length - 1] : undefined;
  if (page?.day !== day) {
    days.push((page = { day, deeds: [] }));
    while (days[0]!.day <= day - DIARY_DAYS) days.shift();
  }
  return page;
}

/** Something was done to its end: it goes into today's page. */
export function noteDeed(state: WorldState, h: Human, done: ActionOutcome, before: Map<string, number> | null): Gained | null {
  const act = done.kind;
  if (NOT_WORTH_TELLING.has(act)) return null;
  const { deeds } = pageOf(diaryOf(h), diaryDay(state.tick));
  let deed: DiaryDeed | undefined;
  for (let i = 0; i < deeds.length && deed === undefined; i++) if (deeds[i]!.act === act) deed = deeds[i];
  if (deed === undefined) {
    deed = deedOf({ act, n: 0, who: [], x: h.x, y: h.y, why: reasonOf(state, h, act) });
    deeds.push(deed);
    if (deeds.length > DEEDS_A_DAY) {
      const least = deeds.findIndex((d) => EVERYDAY.has(d.act));
      deeds.splice(least < 0 ? 0 : least, 1);
    }
  }
  deed.n += 1;
  deed.x = h.x;
  deed.y = h.y;
  if (!EVERYDAY.has(act) && deed.who.length < 3) {
    const target = done.target?.kind === 'human' ? done.target.id : undefined;
    if (target !== undefined && target !== h.id && !deed.who.includes(target)) deed.who.push(target);
    // Who works beside them is looked at the first time that day, the second, the fourth, the eighth ...
    if ((deed.n & (deed.n - 1)) === 0) company(state, h, act, target === undefined && TOGETHER.has(act), deed.who);
  }
  if (before === null) return null;
  let thing: string | null = null;
  let qty = 0;
  for (const slot of h.inventory) {
    const more = slot.qty - (before.get(slot.item) ?? 0);
    if (more > qty) {
      thing = slot.item;
      qty = more;
    }
  }
  if (thing !== null) {
    deed.qty = (deed.thing === thing ? (deed.qty ?? 0) : 0) + qty;
    deed.thing = thing;
  } else deed.qty ??= 0;
  return { thing, qty };
}

/** Up to three who were at the same work beside them; whoever is with somebody without a purpose is there to talk. */
function company(state: WorldState, h: Human, act: ActionKind, orTalk: boolean, who: number[]): void {
  lookAround(state, h, 3, (o) => {
    const doing = o.action?.kind;
    if (who.length < 3 && (doing === act || (orTalk && doing === 'TALK')) && !who.includes(o.id)) who.push(o.id);
  });
}

/** how many days a moment of this weight stays with them; the heavy ones stay for good */
const staysFor = (w: number): number => (w <= 2 ? 3 : w <= 4 ? 10 : w <= 6 ? 90 : Infinity);

/** Whoever makes ten friends in a week remembers more than friends: the older ones of the same kind go first. */
const OF_ONE_KIND = 4;
const NEVER_TOO_MANY = new Set<MomentKind>(['birth', 'death', 'bond', 'wonder']);
/** the lightest of a list, and of these the oldest */
const lightest = (list: readonly DiaryMoment[]): DiaryMoment => list.reduce((a, b) => (b.w < a.w ? b : a));

const sameList = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** One more moment in a list; the same thing with the same people on the same day is one moment. */
function keep(list: DiaryMoment[], m: DiaryMoment, most: number): void {
  const same = list.find((o) => o.kind === m.kind && o.part === m.part && m.tick - o.tick < TICKS_PER_DAY && (o.thing ?? '') === (m.thing ?? '') && sameList(o.who, m.who));
  if (same) {
    same.tick = m.tick;
    same.w = Math.max(same.w, m.w);
    if (m.qty !== undefined) same.qty = (same.qty ?? 0) + m.qty;
    return;
  }
  list.push(m);
  const alike = NEVER_TOO_MANY.has(m.kind) ? [] : list.filter((o) => o.kind === m.kind && o.part === m.part);
  if (alike.length > OF_ONE_KIND) return void list.splice(list.indexOf(lightest(alike)), 1);
  if (list.length <= most) return;
  const old = list.findIndex((o) => m.tick - o.tick > staysFor(o.w) * TICKS_PER_DAY);
  list.splice(old >= 0 ? old : list.indexOf(lightest(list)), 1);
}

type Note = Omit<DiaryMoment, 'tick' | 'x' | 'y'> & { x?: number; y?: number };

export function noteMoment(state: WorldState, h: Human | undefined, tick: number, note: Note): void {
  if (!h) return;
  keep(diaryOf(h).life, momentOf(note, tick, h.x, h.y), LIFE_MOMENTS);
}

export function noteDream(state: WorldState, h: Human, text: string): void {
  diaryOf(h).dream = { tick: state.tick, text };
}

const BUILT_WEIGHT: Record<string, number> = { fire_pit: 2, lean_to: 4, hut: 6, temple: 8, ship: 9, high_house: 9, tomb: 7 };

/** What the events of a tick mean to the people in them. */
export function recordMoments(state: WorldState, events: readonly SimEvent[]): void {
  const person = (id: number | null | undefined): Human | undefined => {
    const h = typeof id === 'number' ? humanById(state, id) : undefined;
    return h?.alive ? h : undefined;
  };
  let tick = 0;
  const note = (id: number | null | undefined, n: Note): void => noteMoment(state, person(id), tick, n);
  /** ... and it is news for their people */
  const news = (id: number | null | undefined, n: Note): void => {
    const h = typeof id === 'number' ? humanById(state, id) : undefined;
    if (!h || n.w < NEWS_WEIGHT) return;
    const m = momentOf(n, tick, h.x, h.y);
    m.part = 'saw';
    m.who = [h.id, ...n.who.filter((o) => o !== h.id)];
    keep(((state.tidings ??= {})[h.peopleId] ??= []), m, TIDINGS);
  };
  const both = (a: number, b: number, kind: MomentKind, w: number): void => {
    note(a, { kind, part: 'did', who: [b], w });
    note(b, { kind, part: 'did', who: [a], w });
  };
  const pair = (from: number | null | undefined, to: number | null | undefined, did: MomentKind, got: MomentKind, w: number, thing?: string): void => {
    if (typeof from !== 'number' || typeof to !== 'number' || from === to) return;
    note(from, { kind: did, part: 'did', who: [to], w, thing });
    note(to, { kind: got, part: 'got', who: [from], w: Math.min(10, w + 1), thing });
  };
  /** C-GOSSIP §1: the awake people from 6 years on within 6 tiles see it too. */
  const witnesses = (aId: number | undefined, bId: number | undefined, kind: MomentKind, thing?: string): void => {
    if (typeof aId !== 'number' || typeof bId !== 'number' || aId === bId) return;
    const a = person(aId);
    const b = person(bId);
    if (!a || !b) return;
    const seen = new Set<number>();
    const look = (center: Human): void => {
      lookAround(state, center, 6, (o) => {
        if (seen.has(o.id) || o.id === aId || o.id === bId) return;
        if (!o.alive || ageOf(o, tick) < 6) return;
        if (o.action?.kind === 'SLEEP') return;
        seen.add(o.id);
        noteMoment(state, o, tick, {
          kind, part: 'saw', who: [aId, bId], w: 4,
          ...(thing !== undefined ? { thing } : {}),
          x: a.x, y: a.y,
        });
      });
    };
    look(a);
    look(b);
  };
  for (const ev of events) {
    tick = ev.tick;
    switch (ev.type) {
      case 'human.born': {
        for (const id of [ev.motherId, ev.fatherId]) note(id, { kind: 'birth', part: 'got', who: [ev.humanId], w: 9 });
        news(ev.motherId, { kind: 'birth', part: 'saw', who: [ev.humanId], w: 9 });
        break;
      }
      case 'human.died': {
        const dead = humanById(state, ev.humanId);
        if (!dead) break;
        for (const h of state.humans) {
          if (!h.alive || h.id === dead.id) continue;
          const kin = kinOf(state, h, dead);
          const fond = regardBetween(state, h.id, dead.id)?.affinity ?? 0;
          const w = kin === 'partner' || kin === 'child' ? 10 : kin === 'parent' ? 9 : kin === 'sibling' ? 8 : fond >= 30 ? 7 : h.peopleId === dead.peopleId ? 3 : 0;
          if (w > 0) noteMoment(state, h, ev.tick, { kind: 'death', part: w >= 7 ? 'got' : 'saw', who: [dead.id], thing: ev.cause, w, x: dead.x, y: dead.y });
        }
        news(dead.id, { kind: 'death', part: 'saw', who: [], thing: ev.cause, w: 9 });
        // Nobody can ask the dead.
        dead.diary = undefined;
        dead.talk = undefined;
        dead.errand = undefined;
        break;
      }
      case 'human.bonded':
        both(ev.a, ev.b, 'bond', 9);
        news(ev.a, { kind: 'bond', part: 'saw', who: [ev.b], w: 9 });
        witnesses(ev.a, ev.b, 'bond');
        break;
      case 'human.discovered':
        note(ev.humanId, { kind: 'learned', part: 'did', who: [], thing: ev.discovery, w: ev.first ? 8 : 5 });
        if (ev.first) news(ev.humanId, { kind: 'learned', part: 'saw', who: [], thing: ev.discovery, w: 8 });
        break;
      case 'human.taught': pair(ev.from, ev.to, 'taught', 'taught_me', 5, ev.discovery); break;
      case 'family.taught': pair(ev.fromId, ev.toId, 'taught', 'taught_me', 5, ev.discovery); break;
      case 'human.fished': note(ev.humanId, { kind: 'fished', part: 'did', who: [], thing: 'fish', qty: ev.qty, w: 2 }); break;
      case 'human.fish_failed': note(ev.humanId, { kind: 'missed', part: 'did', who: [], thing: 'fish', w: 1 }); break;
      case 'human.hunted': note(ev.humanId, { kind: 'hunted', part: 'did', who: [], thing: ev.kind, qty: ev.meat, w: 4 }); break;
      case 'human.hunt_failed': note(ev.humanId, { kind: 'missed', part: 'did', who: [], thing: ev.kind ?? 'deer', w: 1 }); break;
      case 'human.cooked': note(ev.humanId, { kind: 'cooked', part: 'did', who: [], thing: ev.item, qty: 1, w: 1 }); break;
      case 'human.courted': pair(ev.fromId, ev.toId, 'courted', 'courted', 3); break;
      case 'human.climbed': note(ev.humanId, { kind: 'climbed', part: 'did', who: [], w: 3 }); break;
      case 'human.explored': note(ev.humanId, { kind: 'explored', part: 'did', who: [], w: 2 }); break;
      case 'human.crossed': note(ev.humanId, { kind: 'crossed', part: 'did', who: [], w: 2 }); break;
      case 'human.migrated': note(ev.humanId, { kind: 'moved', part: 'did', who: [], w: 6 }); break;
      case 'human.argued':
        pair(ev.humanId, ev.otherId, 'argued', 'argued', 4, ev.cause);
        witnesses(ev.humanId, ev.otherId, 'argued', ev.cause);
        break;
      case 'human.fought':
        pair(ev.humanId, ev.otherId, 'fought', 'fought', 7, ev.cause);
        news(ev.humanId, { kind: 'fought', part: 'saw', who: [ev.otherId], w: 7 });
        witnesses(ev.humanId, ev.otherId, 'fought', ev.cause);
        break;
      case 'food.shared': pair(ev.fromId, ev.toId, 'fed', 'fed_me', (person(ev.toId)?.needs.satiety ?? 100) < 25 ? 5 : 2, ev.item); break;
      case 'trade.exchange': {
        const head = (id: number): number | undefined => state.households.find((hh) => hh.id === id)?.memberIds.find((m) => person(m));
        const [a, b] = [head(ev.fromHouseholdId), head(ev.toHouseholdId)];
        if (a !== undefined && b !== undefined) {
          note(a, { kind: 'traded', part: 'did', who: [b], thing: ev.toItem, qty: ev.toQty, w: 3 });
          note(b, { kind: 'traded', part: 'did', who: [a], thing: ev.fromItem, qty: ev.fromQty, w: 3 });
        }
        break;
      }
      case 'relationship.friends': both(ev.a, ev.b, 'friends', 5); break;
      case 'relationship.rivals': both(ev.a, ev.b, 'rivals', 5); break;
      case 'relationship.reconciled':
        both(ev.a, ev.b, 'made_up', 5);
        witnesses(ev.a, ev.b, 'made_up');
        break;
      case 'structure.built': {
        const s = state.structures.find((x) => x.id === ev.structureId);
        const w = BUILT_WEIGHT[ev.kind] ?? 4;
        const by = s?.builderId ?? null;
        note(by, { kind: 'built', part: 'did', who: [], thing: ev.kind, w });
        news(by, { kind: 'built', part: 'saw', who: [], thing: ev.kind, w });
        break;
      }
      case 'artifact.made':
        note(ev.makerId, { kind: 'made', part: 'did', who: [], thing: ev.kind, w: 6 });
        news(ev.makerId, { kind: 'made', part: 'saw', who: [], thing: ev.kind, w: 6 });
        break;
      case 'inscription.made': note(ev.makerId, { kind: 'wrote', part: 'did', who: [], w: 6 }); break;
      case 'story.retold': pair(ev.fromId, ev.toId, 'story', 'story', 1); break;
      case 'prayer': note(ev.humanId, { kind: 'prayer', part: 'did', who: [], w: 2 }); break;
      case 'prayer.answered': note(ev.humanId, { kind: 'answered', part: 'got', who: [], w: 8 }); break;
      case 'promise.kept': note(ev.humanId, { kind: 'kept', part: 'got', who: [], w: 8 }); break;
      case 'promise.broken': note(ev.humanId, { kind: 'broken', part: 'got', who: [], w: 8 }); break;
      case 'prophecy.claimed':
        note(ev.claimantId, { kind: 'prophecy', part: 'did', who: [], w: 6 });
        news(ev.claimantId, { kind: 'prophecy', part: 'saw', who: [], w: 6 });
        break;
      case 'prophecy.resolved':
        if (ev.fulfilled) note(state.prophecies.find((p) => p.id === ev.prophecyId)?.claimantId, { kind: 'came_true', part: 'did', who: [], w: 8 });
        break;
      case 'foretold.resolved':
        if (ev.came) note(ev.humanId, { kind: 'came_true', part: 'did', who: ev.whoId === null ? [] : [ev.whoId], w: 8 });
        break;
      case 'preaching.heard':
        note(ev.messengerId, { kind: 'preached', part: 'did', who: ev.listenerIds.slice(0, 3), w: 3 });
        for (const id of ev.listenerIds) note(id, { kind: 'preached', part: 'got', who: [ev.messengerId], w: 2 });
        break;
      case 'miracle': {
        const { seen } = WONDERS[ev.kind];
        const target = ev.targetId === null ? undefined : humanById(state, ev.targetId);
        const at = ev.x !== undefined && ev.y !== undefined ? { x: ev.x, y: ev.y } : target;
        for (const h of state.humans) {
          if (!h.alive || (seen === 'one' ? h !== target : at && seen !== 'all' && !near(h, at, WONDER_SIGHT_TILES))) continue;
          noteMoment(state, h, ev.tick, { kind: 'wonder', part: h === target ? 'got' : 'saw', who: target && target !== h ? [target.id] : [], thing: ev.kind, w: 8 });
        }
        break;
      }
      case 'signature.sighted': note(ev.humanId, { kind: 'sign', part: 'saw', who: [], thing: ev.where, w: 9 }); break;
      case 'mob.formed':
        note(ev.targetId, { kind: 'mob', part: 'got', who: ev.memberIds.slice(0, 3), w: 9 });
        for (const id of ev.memberIds) note(id, { kind: 'mob', part: 'did', who: [ev.targetId], w: 6 });
        news(ev.targetId, { kind: 'mob', part: 'saw', who: [], w: 9 });
        break;
      case 'rescued':
        note(ev.targetId, { kind: 'rescued', part: 'got', who: ev.rescuerIds.slice(0, 3), w: 9 });
        for (const id of ev.rescuerIds) note(id, { kind: 'rescued', part: 'did', who: [ev.targetId], w: 8 });
        news(ev.targetId, { kind: 'rescued', part: 'saw', who: ev.rescuerIds.slice(0, 2), w: 8 });
        break;
      case 'people.founded': for (const id of ev.memberIds) note(id, { kind: 'split', part: 'did', who: ev.leaderId !== null && ev.leaderId !== id ? [ev.leaderId] : [], w: 8 }); break;
      case 'exodus.arrived': for (const id of ev.memberIds) note(id, { kind: 'moved', part: 'did', who: ev.leaderId !== id ? [ev.leaderId] : [], w: 8 }); break;
      case 'flood.phase':
        if (ev.phase === 'rising') for (const h of state.humans) if (h.alive) noteMoment(state, h, ev.tick, { kind: 'flood', part: 'saw', who: [], w: 9 });
        break;
      case 'home.lost': note(ev.humanId, { kind: 'lost_home', part: 'got', who: [], w: 9, x: ev.x, y: ev.y }); break;
      case 'refuge.entered': note(ev.humanId, { kind: 'aboard', part: 'did', who: [], w: 7 }); break;
      case 'refuge.turned_away': pair(ev.ownerId, ev.humanId, 'turned_away', 'turned_away', 7); break;
      case 'creator.message':
        for (const id of ev.toIds) {
          const h = person(id);
          if (h) noteMoment(state, h, ev.tick, { kind: 'voice', part: 'got', who: [], w: h.diary?.life.some((m) => m.kind === 'voice' && m.w === 10) ? 3 : 10 });
        }
        break;
      default:
    }
  }
}

/** Once a day: what crept in without an event of its own. */
export function diaryDaily(state: WorldState): void {
  const day = state.weatherTable[diaryDay(state.tick) - 1 - WARMUP_START];
  for (const h of state.humans) {
    if (!h.alive) continue;
    const lately = (kind: MomentKind, days: number): boolean => h.diary?.life.some((m) => m.kind === kind && state.tick - m.tick < days * TICKS_PER_DAY) ?? false;
    const add = (kind: MomentKind, w: number, apart: number): void => {
      if (!lately(kind, apart)) noteMoment(state, h, state.tick, { kind, part: 'got', who: [], w });
    };
    const ill = h.illUntilTick !== null && h.illUntilTick > state.tick;
    if (ill) add('ill', 5, 6);
    else if (lately('ill', 12) && !lately('well_again', 12)) add('well_again', 5, 12);
    if (h.needs.satiety < 25) add('hunger', 4, 6);
    if (h.needs.warmth < 25) add('cold', 4, 6);
    if (day?.sky === 'storm') add('storm', 4, 3);
  }
}
