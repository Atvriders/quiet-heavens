import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { EcoEngine, extractFeatures } from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { deliverCreatorMessage } from './deliver.js';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p96deliver', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
}

function person(sim: Sim, name: string): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((x) => x.id === id)!;
}

function deliver(sim: Sim, h: Human, messageId: number, text = 'I am here. Can you hear me?') {
  deliverCreatorMessage(sim.state, {
    threadId: 1,
    messageId,
    toIds: [h.id],
    text,
    kind: 'speech',
    factId: null,
  });
  return sim.drainMindRequests().filter((r) => r.kind === 'REPLY');
}

describe('P9.6 first contact is first', () => {
  it("the first message ever is 'first' even when the person holds stories", () => {
    const sim = makeSim();
    const h = person(sim, 'Ash');
    sim.state.stories.push({
      id: ++sim.state.counters.story!,
      originKind: 'event',
      originalText: 'A storm came down the valley.',
      originTick: 0,
      importance: 3,
      versions: [{
        holderId: h.id,
        text: 'A storm came down the valley.',
        fidelity: 1,
        generation: h.generation,
        learnedTick: 0,
        fromId: null,
        written: false,
      }],
    });
    const replies = deliver(sim, h, 1);
    expect(replies).toHaveLength(1);
    expect(replies[0]!.payload.contact).toBe('first');
  });

  it("a second message is 'repeat'", () => {
    const sim = makeSim();
    const h = person(sim, 'Ash');
    deliver(sim, h, 1);
    const replies = deliver(sim, h, 2);
    expect(replies[0]!.payload.contact).toBe('repeat');
    expect(replies[0]!.payload.priorMessages).toBe(1);
  });

  it("30 silent days give 'after_silence'", () => {
    const sim = makeSim();
    const h = person(sim, 'Ash');
    deliver(sim, h, 1);
    sim.state.tick += 30 * 144;
    const replies = deliver(sim, h, 2);
    expect(replies[0]!.payload.contact).toBe('after_silence');
    expect(replies[0]!.payload.silentDays).toBe(30);
  });

  it("an open prayer older than a day gives 'after_unanswered'", () => {
    const sim = makeSim();
    const h = person(sim, 'Ash');
    deliver(sim, h, 1);
    sim.state.prayers.push({
      id: 1,
      humanId: h.id,
      tick: sim.state.tick - 2 * 144,
      text: 'Please send rain.',
      status: 'open',
      chargedThroughDay: 0,
    });
    const replies = deliver(sim, h, 2);
    expect(replies[0]!.payload.contact).toBe('after_unanswered');
    expect(replies[0]!.payload.unansweredPrayers).toBe(1);
  });

  it("an Eco reply to a first message contains no 'again'", () => {
    const sim = makeSim();
    const h = person(sim, 'Ash');
    const replies = deliver(sim, h, 1);
    const req = replies[0]!;
    const view = extractFeatures(req, [], 1);
    const output = new EcoEngine().complete(req, [], view) as { reply: string };
    expect(output.reply.toLowerCase()).not.toContain('again');
  });
});
