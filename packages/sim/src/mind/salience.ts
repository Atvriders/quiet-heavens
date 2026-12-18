import type { SimEvent } from '@qh/contracts';
import { tieBetween, regardBetween } from '../social/relationships.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { kinOf } from '../humans/life.js';

/** C-SALIENCE, including the rows whose events arrive in later phases. */
export const SALIENCE = {
  creatorMessageReceived: 10,
  mobTarget: 10,
  kinDeath: 9,
  miracleWitnessed: 9,
  verifiedRevelation: 9,
  householdBirth: 8,
  mobIncitementHeard: 8,
  signatureSighting: 8,
  leavingPeoples: 8,
  dangerOrInjury: 7,
  preachingHeard: 7,
  prophecyResolved: 7,
  whisperPerceived: 6,
  ownDiscovery: 6,
  commandmentViolationWitnessed: 6,
  droughtStartOrEnd: 6,
  firstIdolSight: 6,
  prophecyAnnounced: 6,
  deathOfKnownPerson: 6,
  unansweredPrayer: 5,
  meetingOtherPeople: 5,
  birthInOnesPeople: 4,
  anothersDiscovery: 3,
} as const;

export interface SalienceHit {
  salience: number;
  /** the template memory text when no REACT is requested */
  text: string;
  /** other people involved, for the memory record */
  people: number[];
}

function nameOf(state: WorldState, id: number): string {
  return state.humans.find((h) => h.id === id)?.name ?? 'someone';
}

function kin(state: WorldState, a: Human, bId: number): boolean {
  const b = state.humans.find((h) => h.id === bId);
  if (!b) return false;
  return kinOf(state, a, b) !== 'none';
}

function knows(state: WorldState, a: Human, bId: number): boolean {
  if (a.id === bId) return true;
  const tie = tieBetween(state, a.id, bId);
  if (tie && tie.familiarity > 0) return true;
  return regardBetween(state, a.id, bId) !== undefined;
}

/**
 * What this event means to this person: a salience and the memory text a
 * template would write. Null when the event is not about them.
 */
export function salienceFor(state: WorldState, h: Human, ev: SimEvent): SalienceHit | null {
  switch (ev.type) {
    case 'human.died': {
      const dead = ev.humanId;
      if (dead === h.id || !h.alive) return null;
      if (kin(state, h, dead)) {
        return { salience: SALIENCE.kinDeath, text: `${nameOf(state, dead)} is gone.`, people: [dead] };
      }
      if (knows(state, h, dead)) {
        return { salience: SALIENCE.deathOfKnownPerson, text: `${nameOf(state, dead)} died.`, people: [dead] };
      }
      return null;
    }
    case 'human.born': {
      if (!h.alive) return null;
      const mother = state.humans.find((o) => o.id === ev.motherId);
      const child = state.humans.find((o) => o.id === ev.humanId);
      if (!child) return null;
      if (h.householdId !== null && h.householdId === mother?.householdId) {
        return { salience: SALIENCE.householdBirth, text: `A child, ${child.name}, was born to us.`, people: [child.id] };
      }
      if (h.peopleId === child.peopleId) {
        return { salience: SALIENCE.birthInOnesPeople, text: `A child was born among us.`, people: [child.id] };
      }
      return null;
    }
    case 'human.discovered': {
      if (!h.alive) return null;
      if (ev.humanId === h.id) {
        return { salience: SALIENCE.ownDiscovery, text: `You learned ${ev.discovery}.`, people: [] };
      }
      if (knows(state, h, ev.humanId)) {
        return { salience: SALIENCE.anothersDiscovery, text: `${nameOf(state, ev.humanId)} learned ${ev.discovery}.`, people: [ev.humanId] };
      }
      return null;
    }
    case 'whisper': {
      if (ev.targetId !== h.id || !ev.perceived) return null;
      return { salience: SALIENCE.whisperPerceived, text: `A thought came: ${ev.text}`, people: [] };
    }
    case 'miracle': {
      if (!h.alive) return null;
      if (ev.targetId === null) return { salience: SALIENCE.miracleWitnessed, text: `The sky answered.`, people: [] };
      return null;
    }
    case 'revelation.verified': {
      if (ev.humanId !== h.id) return null;
      return { salience: SALIENCE.verifiedRevelation, text: `What the voice said was true.`, people: [] };
    }
    case 'signature.sighted': {
      if (ev.humanId !== h.id) return null;
      return { salience: SALIENCE.signatureSighting, text: `You saw a strange shape in the ${ev.where}.`, people: [] };
    }
    case 'prophecy.claimed': {
      if (!h.alive) return null;
      return { salience: SALIENCE.prophecyAnnounced, text: `A prophecy was spoken.`, people: [ev.claimantId] };
    }
    case 'prophecy.resolved': {
      if (!h.alive) return null;
      return { salience: SALIENCE.prophecyResolved, text: `A prophecy came to its end.`, people: [] };
    }
    case 'preaching.heard': {
      if (!ev.listenerIds.includes(h.id)) return null;
      return { salience: SALIENCE.preachingHeard, text: `You heard ${nameOf(state, ev.messengerId)} speak of the voice.`, people: [ev.messengerId] };
    }
    case 'people.founded': {
      if (!ev.memberIds.includes(h.id)) return null;
      return { salience: SALIENCE.leavingPeoples, text: `You left your people to make a new home.`, people: [] };
    }
    case 'mob.incited': {
      if (ev.targetId === h.id) return { salience: SALIENCE.mobTarget, text: `They are coming for you.`, people: [ev.inciterId] };
      if (ev.inciterId === h.id) return { salience: SALIENCE.mobIncitementHeard, text: `You spoke against ${nameOf(state, ev.targetId)}.`, people: [ev.targetId] };
      return null;
    }
    case 'covenant.violated': {
      if (!h.alive) return null;
      return { salience: SALIENCE.commandmentViolationWitnessed, text: `A rule of the voice was broken.`, people: [ev.humanId] };
    }
    case 'human.bonded': {
      if (ev.a !== h.id && ev.b !== h.id) return null;
      return { salience: SALIENCE.householdBirth, text: `You bonded with ${nameOf(state, ev.a === h.id ? ev.b : ev.a)}.`, people: [ev.a === h.id ? ev.b : ev.a] };
    }
    case 'artifact.made': {
      if (!h.alive || ev.kind !== 'idol') return null;
      const maker = state.humans.find((x) => x.id === ev.makerId);
      if (!maker || maker.peopleId !== h.peopleId) return null;
      return { salience: SALIENCE.firstIdolSight, text: `An idol was carved among us.`, people: [maker.id] };
    }
    case 'inscription.made': {
      if (!h.alive || typeof ev.text !== 'string') return null;
      const maker = state.humans.find((x) => x.id === ev.makerId);
      if (!maker || maker.peopleId !== h.peopleId) return null;
      return { salience: SALIENCE.anothersDiscovery, text: `A stele was raised with an inscription on it.`, people: [maker.id] };
    }
    case 'structure.built': {
      if (!h.alive || ev.kind !== 'temple') return null;
      return { salience: SALIENCE.firstIdolSight, text: `A temple of stone was raised among us.`, people: [] };
    }
    default:
      return null;
  }
}
