import { discoveryWords } from '../chronicle/text.js';
import type { SimEvent } from '@qh/contracts';
import { tieBetween, regardBetween } from '../social/relationships.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { kinOf } from '../humans/life.js';
import { humanById } from '../core/humansIndex.js';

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
  /** ext: r3 — the corpus event class the REACT prompt should use */
  eventClass?: string;
}



function nameOf(state: WorldState, id: number): string {
  return humanById(state, id)?.name ?? 'someone';
}

function kin(state: WorldState, a: Human, bId: number): boolean {
  const b = humanById(state, bId);
  if (!b) return false;
  return kinOf(state, a, b) !== 'none';
}

function knows(state: WorldState, a: Human, bId: number): boolean {
  if (a.id === bId) return true;
  if (regardBetween(state, a.id, bId) !== undefined) return true;
  const tie = tieBetween(state, a.id, bId);
  return tie !== undefined && tie.familiarity > 0;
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
      const mother = humanById(state, ev.motherId);
      const child = humanById(state, ev.humanId);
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
        return { salience: SALIENCE.ownDiscovery, text: `You learned ${discoveryWords(ev.discovery)}.`, people: [] };
      }
      if (knows(state, h, ev.humanId)) {
        return { salience: SALIENCE.anothersDiscovery, text: `${nameOf(state, ev.humanId)} learned ${discoveryWords(ev.discovery)}.`, people: [ev.humanId] };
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
      if (!h.alive) return null;
      if (ev.kind === 'ship') {
        return {
          salience: 8,
          text: 'A great ship was finished on dry land.',
          people: [],
          eventClass: 'ship_built',
        };
      }
      if (ev.kind !== 'temple') return null;
      return { salience: SALIENCE.firstIdolSight, text: `A temple of stone was raised among us.`, people: [] };
    }
    // ext: r3 event classes (C-HERALD, C-CANON, C-KINGDOM)
    case 'herald.delivered': {
      if (!ev.perceived || ev.targetId !== h.id || !h.alive) return null;
      return {
        salience: 8,
        text: 'An idea came to you in the night. It was not yours, and it would not leave.',
        people: [],
        eventClass: 'herald_idea',
      };
    }
    case 'recitation': {
      if (!h.alive || !ev.attendeeIds.includes(h.id)) return null;
      return {
        salience: 8,
        text: 'At dawn the old words were read aloud among us.',
        people: [],
        eventClass: 'recitation',
      };
    }
    case 'copy_error_found': {
      if (!h.alive) return null;
      if (ev.checkerId === h.id) {
        return {
          salience: 8,
          text: 'You checked the tablet and found the copy was wrong.',
          people: [],
          eventClass: 'copy_error_found',
        };
      }
      const checker = humanById(state, ev.checkerId);
      if (checker && Math.max(Math.abs(checker.x - h.x), Math.abs(checker.y - h.y)) <= 10) {
        return {
          salience: 6,
          text: `${checker.name} found the copy was wrong.`,
          people: [checker.id],
          eventClass: 'copy_error_found',
        };
      }
      return null;
    }
    case 'messenger_denounced': {
      if (!h.alive) return null;
      const elder = humanById(state, ev.elderId);
      if (ev.messengerId === h.id) {
        return {
          salience: 9,
          text: `${elder?.name ?? 'An elder'} denounced you before the people.`,
          people: ev.elderId === h.id ? [] : [ev.elderId],
          eventClass: 'messenger_denounced',
        };
      }
      if (ev.elderId === h.id) {
        return {
          salience: 8,
          text: `You denounced ${nameOf(state, ev.messengerId)} before the people.`,
          people: [ev.messengerId],
          eventClass: 'messenger_denounced',
        };
      }
      const messenger = humanById(state, ev.messengerId);
      if (messenger && messenger.peopleId === h.peopleId) {
        return {
          salience: 6,
          text: `${elder?.name ?? 'An elder'} denounced ${messenger.name} before the people.`,
          people: [ev.messengerId],
          eventClass: 'messenger_denounced',
        };
      }
      return null;
    }
    case 'rescued': {
      if (!h.alive) return null;
      if (ev.targetId === h.id) {
        return {
          salience: 9,
          text: `You were pulled out of the mob and rescued.`,
          people: [...(ev.rescuerIds as number[])],
          eventClass: 'rescued',
        };
      }
      if ((ev.rescuerIds as number[]).includes(h.id)) {
        return {
          salience: 8,
          text: `You pulled ${nameOf(state, ev.targetId)} out of the mob.`,
          people: [ev.targetId as number],
          eventClass: 'rescued',
        };
      }
      return null;
    }
    case 'missionary_preached': {
      if (!h.alive) return null;
      const missionary = humanById(state, ev.missionaryId);
      if (h.peopleId === ev.peopleId) {
        return {
          salience: 7,
          text: `${missionary?.name ?? 'A stranger'} came as a missionary and preached to your people.`,
          people: [ev.missionaryId as number],
          eventClass: 'missionary_preached',
        };
      }
      if (ev.missionaryId === h.id) {
        return {
          salience: 7,
          text: 'You went as a missionary and preached to another people.',
          people: [],
          eventClass: 'missionary_preached',
        };
      }
      return null;
    }
    case 'taken_to_serve': {
      if (!h.alive) return null;
      if (ev.personId === h.id) {
        return {
          salience: 9,
          text: 'You were taken to serve the temple.',
          people: [ev.priestId as number],
          eventClass: 'taken_to_serve',
        };
      }
      if (ev.priestId === h.id) {
        return {
          salience: 7,
          text: `You took ${nameOf(state, ev.personId)} to serve the temple.`,
          people: [ev.personId as number],
          eventClass: 'taken_to_serve',
        };
      }
      return null;
    }
    case 'made_servants': {
      if (!h.alive) return null;
      if (h.peopleId === ev.servantPeopleId) {
        return {
          salience: 9,
          text: 'Your people were made servants of another people.',
          people: [],
          eventClass: 'made_servants',
        };
      }
      if (h.peopleId === ev.kingdomPeopleId) {
        return {
          salience: 7,
          text: 'A neighbouring people were made servants to the kingdom.',
          people: [],
          eventClass: 'made_servants',
        };
      }
      return null;
    }
    case 'household_punished': {
      if (!h.alive || h.householdId === null) return null;
      if ((ev.householdIds as number[]).includes(h.householdId)) {
        return {
          salience: 9,
          text: 'Your household was punished for hiding the hunted messenger.',
          people: [],
          eventClass: 'household_punished',
        };
      }
      return null;
    }
    default:
      return null;
  }
}
