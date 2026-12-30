import { asksToOpen, clipText, contactState, speaksOfFlood } from '@qh/contracts';
import type { StoryState, WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import type { Human } from '../humans/model.js';
import { factsFor, namedIn } from './facts.js';
import { talkFacts } from '../talk/facts.js';
import { canReach } from './reach.js';
import { murmurOnCreatorMessage } from '../murmur/wake.js';
import { recordCreatorPromises } from './promises.js';
import { noteForetold } from './foretold.js';
import { recordHistoricalEvent } from '../history/records.js';
import { phaseAt } from '../flood/level.js';
import { voiceSure, warn } from '../flood/warned.js';
import { askDoor, doorOwner } from '../flood/door.js';
import { isRefugeBuilding } from '../flood/works.js';

export interface CreatorMessageInput {
  threadId: number;
  messageId: number;
  toIds: number[];
  text: string;
  kind: 'speech' | 'commandment';
  factId: number | null;
}

/** The last few things the voice said before this message, newest last (P-REPLY priorContacts). */
function priorContactsOf(state: WorldState, h: Human, currentMessageId: number): string[] {
  const held = state.stories.filter((s) =>
    s.messageId !== undefined && s.messageId !== currentMessageId &&
    s.versions.some((v) => v.holderId === h.id),
  );
  return held.slice(-6).map((s) => s.originalText);
}

function originStory(
  state: WorldState,
  m: CreatorMessageInput,
  recipients: Human[],
): StoryState {
  const story: StoryState = {
    id: ++state.counters.story!,
    originKind: m.kind === 'commandment' ? 'commandment' : 'creator_message',
    originalText: clipText(m.text, 600),
    originTick: state.tick,
    // The Creator's words are the weightiest a person can carry (C-HABITS 6/8).
    importance: 10,
    messageId: m.messageId,
    ...(state.messengerId !== null ? { messengerId: state.messengerId } : {}),
    versions: recipients.map((h) => ({
      holderId: h.id,
      text: clipText(m.text, 600),
      fidelity: 1,
      generation: h.generation,
      learnedTick: state.tick,
      fromId: null,
      written: false,
    })),
  };
  state.stories.push(story);
  return story;
}

/**
 * C-STORY origin, C-BELIEF heardVoice, C-LOD REPLY: one revelation memory per
 * recipient, trust up a notch, a Story at fidelity 1, and a REPLY request that
 * knows who else felt it.
 */
export function deliverCreatorMessage(
  state: WorldState,
  m: CreatorMessageInput,
): void {
  emit(state, 'creator.message', {
    threadId: m.threadId,
    messageId: m.messageId,
    toIds: [...m.toIds],
    text: m.text,
    kind: m.kind,
    factId: m.factId,
  });
  recordHistoricalEvent(state, {
    type: m.kind === 'commandment' ? 'commandment' : 'creator.message',
    humanIds: [...m.toIds],
    witnessIds: [...m.toIds],
    cause: 'Creator spoke',
    consequences: [m.kind === 'commandment' ? 'A commandment was given.' : 'The voice was heard.'],
    beliefEffects: ['Those who heard remembered the voice.'],
    summary: `The voice spoke: "${clipText(m.text, 100)}".`,
    source: 'creator',
  });
  // C-MURMUR: the Murmur wakes on the Creator's first message.
  murmurOnCreatorMessage(state);
  if (m.kind === 'commandment') {
    const landmarks = (state.map?.landmarks ?? []).map((l) => ({ id: l.kind, name: l.displayName }));
    createMindRequest(
      state,
      'COMPILE',
      [],
      { text: m.text, messageId: m.messageId, landmarks },
      { priority: 1, lods: ['FOCAL'] },
    );
  }
  const recipients = m.toIds
    .map((id) => state.humans.find((h) => h.id === id && canReach(state, id) === 'ok'))
    .filter((h): h is Human => h !== undefined);
  if (recipients.length === 0) return;
  originStory(state, m, recipients);
  recordCreatorPromises(state, m, recipients);
  for (const h of recipients) {
    noteForetold(state, h, m);
    if (speaksOfFlood(m.text)) {
      const f = state.flood;
      if (f && (phaseAt(f, state.tick) === 'waiting' || phaseAt(f, state.tick) === 'rising')) {
        warn(state, h, 'voice', null, voiceSure(h));
      } else if (!f) {
        (state.heardOfWater ??= {})[h.id] = state.tick;
      }
    }
    const priorContacts = priorContactsOf(state, h, m.messageId);
    h.belief.heardVoice = true;
    h.belief.firstHeardTick ??= state.tick;
    h.belief.trustInVoice = Math.min(1, h.belief.trustInVoice + 0.05);
    if (asksToOpen(m.text)) {
      for (const st of state.structures) {
        if (!isRefugeBuilding(st) || st.builtTick === null) continue;
        const owner = st.refuge?.ownerId ?? doorOwner(state, st)?.id ?? null;
        if (owner === h.id) askDoor(state, st, 0.5 * h.belief.trustInVoice, m.text);
      }
    }
    emitMemoryWrite(state, h.id, {
      kind: 'revelation',
      text: `The voice that is not a sound said: "${clipText(m.text, 200)}"`,
      importance: 10,
      core: true,
      tags: [m.kind === 'commandment' ? 'commandment' : 'voice'],
    });
    if (m.factId !== null) {
      h.belief.pendingFacts.push({ factId: m.factId, toldTick: state.tick });
      // ext: r3 C-SIGNS: a told fact is held even after it is verified.
      const known = (h.belief.knownFactIds ??= []);
      if (!known.includes(m.factId)) known.push(m.factId);
    }
    const otherNames = recipients.filter((o) => o.id !== h.id).map((o) => o.name);
    // C-ECO conversation state and entities for the Eco reply. The story for
    // this message is already in state.stories, so count only prior Creator
    // messages and measure silence from the prior contact, not this one.
    const priorStories = state.stories.filter(
      (st) =>
        st.messageId !== undefined && st.messageId !== m.messageId &&
        st.versions.some((v) => v.holderId === h.id),
    );
    const lastStory = priorStories.at(-1);
    const priorMessages = priorStories.length;
    const silentDays = lastStory ? Math.floor((state.tick - lastStory.originTick) / 144) : 0;
    const unansweredPrayers = state.prayers.filter(
      (p) => p.humanId === h.id && p.status === 'open' && Math.floor((state.tick - p.tick) / 144) >= 1,
    ).length;
    const contact = contactState({ priorMessages, silentDays, unansweredPrayers });
    // C-ASK §2: whoever the message names comes first, so that nobody is missed in a big village.
    const named = namedIn(state, h, m.text).map(({ who }) => who);
    const entityPeople = [...new Set([...named, ...state.humans].filter((x) => x.alive && x.id !== h.id).map((x) => x.name))].slice(0, 12);
    const entityLandmarks = (state.map?.landmarks ?? []).map((l) => l.displayName).slice(0, 12);
    // C-ECO-R3 §4: echo names places and deities too, never concept keywords.
    const entityPlaces = [...new Set(state.settlements.map((s) => s.name))].slice(0, 12);
    const entityDeities = state.deities.map((d) => d.name).slice(0, 12);
    const entities = [...entityPeople, ...entityLandmarks].slice(0, 12);
    createMindRequest(
      state,
      'REPLY',
      [h],
      {
        creatorMessage: m.text,
        threadId: m.threadId,
        messageId: m.messageId,
        otherNames,
        priorContacts,
        verification: null,
        contact,
        priorMessages,
        silentDays,
        unansweredPrayers,
        entities,
        entityPeople,
        entityLandmarks,
        entityPlaces,
        entityDeities,
        facts: factsFor(state, h, m.text),
        // r7 C-MATTERS: for the Eco engine; no prompt shows it.
        talk: talkFacts(state, h, m.text),
      },
      { priority: 0 },
    );
  }
}
