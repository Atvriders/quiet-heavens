import { BIOMES, type FactTie, type NamedPerson, type Needs, type PersonFacts, type PlaceFacts } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { humanById } from '../core/humansIndex.js';
import { SETTLEMENT_FOUND_DISTANCE, UNNAMED_SETTLEMENT } from '../groups/peoples.js';
import { foodUnits } from '../humans/items.js';
import { kinOf } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import { regardBetween, regardsFrom, tieBetween } from '../social/relationships.js';

/** C-ASK: what is true about a person when the Creator speaks to them. It only reads the world. */

/** From this affinity on somebody is a friend, and from this one down they are not. */
const FRIEND = 30;
const RIVAL = -20;
/** A roof this near to where they live is theirs to sleep under. */
const ROOF_REACH = 6;
/** The same distances as in the prompt's place and people nearby. */
const LANDMARK_REACH = 10;
const IN_SIGHT = 6;

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

export function placeFacts(state: WorldState, x: number, y: number): PlaceFacts {
  const near = (state.map?.landmarks ?? []).filter((l) => far(l, x, y) <= LANDMARK_REACH).sort((a, b) => far(a, x, y) - far(b, x, y))[0];
  return { biome: BIOMES[state.map!.biome[y * state.map!.size + x]!] ?? 'grass', landmark: near?.displayName ?? null };
}

function tieTo(state: WorldState, h: Human, o: Human): FactTie {
  if (o.id === h.id) return 'self';
  const kin = kinOf(state, h, o);
  if (kin !== 'none' && kin !== 'grandparent') return kin;
  const regard = regardBetween(state, h.id, o.id);
  if (!regard) return 'stranger';
  if (regard.affinity <= RIVAL || tieBetween(state, h.id, o.id)?.bond === 'rival') return 'rival';
  return regard.affinity >= FRIEND ? 'friend' : 'known';
}

/** " are you fond of briar " */
const plain = (text: string): string => ` ${text.toLowerCase().replace(/\u2019/g, "'").replace(/'s\b/g, '').replace(/[^a-z0-9'-]+/g, ' ').trim()} `;

const NEAREST: readonly FactTie[] = ['self', 'partner', 'child', 'parent', 'sibling', 'friend', 'rival', 'known', 'stranger'];

/** Everybody whose name is in the message, in that order. Of two people with one name: the living, then the closer one. */
export function namedIn(state: WorldState, h: Human, message: string): Array<{ who: Human; tie: FactTie }> {
  const said = plain(message);
  const found = new Map<string, { who: Human; tie: FactTie }>();
  for (const who of state.humans) {
    const name = plain(who.name);
    if (!said.includes(name)) continue;
    const tie = tieTo(state, h, who);
    const other = found.get(name);
    const better = !other || (who.alive !== other.who.alive ? who.alive : NEAREST.indexOf(tie) < NEAREST.indexOf(other.tie));
    if (better) found.set(name, { who, tie });
  }
  return [...found].sort(([a], [b]) => said.indexOf(a) - said.indexOf(b)).map(([, one]) => one);
}

export function factsFor(state: WorldState, h: Human, message: string): PersonFacts {
  const person = (id: number | null | undefined): NamedPerson | null => {
    const o = id === null || id === undefined ? undefined : humanById(state, id);
    return o ? { name: o.name, alive: o.alive } : null;
  };
  const parent = (sex: Human['sex']): NamedPerson | null =>
    person(h.parents.find((id) => id !== null && humanById(state, id)?.sex === sex));
  const others = regardsFrom(state, h.id).flatMap((r) => {
    const o = humanById(state, r.to);
    if (!o?.alive || o.id === h.id || kinOf(state, h, o) !== 'none') return [];
    return [{ name: o.name, id: o.id, affinity: r.affinity, familiarity: tieBetween(state, h.id, o.id)?.familiarity ?? 0 }];
  });
  const people = state.people.find((p) => p.id === h.peopleId);
  const village = state.settlements
    .filter((s) => s.peopleId === h.peopleId && far(s, h.homeX, h.homeY) <= SETTLEMENT_FOUND_DISTANCE)
    .sort((a, b) => far(a, h.homeX, h.homeY) - far(b, h.homeX, h.homeY))[0];
  const target = h.action?.target;
  return {
    needs: Object.fromEntries(Object.entries(h.needs).map(([k, v]) => [k, Math.round(v)])) as Needs,
    ill: h.illUntilTick !== null && h.illUntilTick > state.tick,
    pregnant: h.pregnantUntilTick !== null && h.pregnantUntilTick > state.tick,
    doing: h.action ? { act: h.action.kind, who: target?.kind === 'human' ? (person(target.id)?.name ?? null) : null } : null,
    at: placeFacts(state, h.x, h.y),
    home: {
      ...placeFacts(state, h.homeX, h.homeY),
      roof: state.structures.some((s) => (s.kind === 'lean_to' || s.kind === 'hut') && s.builtTick !== null && s.condition > 0 && far(s, h.homeX, h.homeY) <= ROOF_REACH),
      // The first village has no name but its people's.
      village: village && village.name !== UNNAMED_SETTLEMENT && village.name !== people?.name ? village.name : null,
    },
    partner: person(h.partnerId),
    mother: parent('F'),
    father: parent('M'),
    children: h.children.map(person).filter((c): c is NamedPerson => c !== null),
    siblings: state.humans.filter((o) => o.id !== h.id && kinOf(state, h, o) === 'sibling').map(({ name, alive }) => ({ name, alive })),
    friends: others
      .filter((o) => o.affinity >= FRIEND)
      .sort((a, b) => b.familiarity - a.familiarity || b.affinity - a.affinity || a.id - b.id)
      .slice(0, 3)
      .map((o) => o.name),
    rivals: others
      .filter((o) => o.affinity <= RIVAL)
      .sort((a, b) => a.affinity - b.affinity || a.id - b.id)
      .slice(0, 2)
      .map((o) => o.name),
    peopleCount: state.humans.filter((o) => o.alive && o.peopleId === h.peopleId).length,
    food: foodUnits(h) > 0,
    about: namedIn(state, h, message)
      .slice(0, 2)
      .map(({ who, tie }) => ({ name: who.name, alive: who.alive, tie, near: who.alive && far(who, h.x, h.y) <= IN_SIGHT })),
  };
}
