// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-ASK §2. Ask somebody their name, their age or whether they are hungry, and in Eco mode nobody said: "What is your name?" got
// "You came all this way to talk about nothing?" (R3-36). The game knows every answer, so now it goes with the message.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, type PersonFacts } from '@qh/contracts';
import { Sim } from '../index.js';
import { factsFor } from '../creator/facts.js';
import { bondPair } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import { getRegard, ensureTie } from '../social/relationships.js';
import { createStructure } from '../build/basic.js';
import { stateHash } from '../testing.js';

function village(...names: string[]): { sim: Sim; who: Record<string, Human> } {
  const sim = Sim.create({ worldId: 'w_r4facts', config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S' } });
  const [x, y] = sim.state.map!.meadow;
  const who: Record<string, Human> = {};
  names.forEach((name, i) => {
    const { humanId } = sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', ageYears: 30, x, y, surprise: true });
    who[name] = sim.state.humans.find((h) => h.id === humanId)!;
  });
  return { sim, who };
}

let messageId = 0;
function facts(sim: Sim, h: Human, text: string): PersonFacts {
  sim.deliverCreatorMessage({ threadId: 1, messageId: ++messageId, toIds: [h.id], text, kind: 'speech', factId: null });
  const request = sim.drainMindRequests().find((r) => r.kind === 'REPLY' && r.subjects[0] === h.id)!;
  return request.payload.facts as PersonFacts;
}

describe('C-ASK §2: a message carries what is true about the person', () => {
  it('body, work, home, family, friends and people, as they are at this moment', () => {
    const { sim, who } = village('Ash', 'Briar', 'Cedar', 'Dune', 'Elm');
    const { Ash, Briar, Cedar, Dune, Elm } = who as Record<'Ash' | 'Briar' | 'Cedar' | 'Dune' | 'Elm', Human>;
    bondPair(sim.state, Ash, Briar);
    // Cedar is their child, Elm the child of Cedar; Dune is no relation.
    Cedar.parents = [Ash.id, Briar.id];
    Ash.children = [Cedar.id];
    Briar.children = [Cedar.id];
    Elm.parents = [Cedar.id, null];
    Cedar.children = [Elm.id];
    getRegard(sim.state, Cedar.id, Dune.id).affinity = 60;
    ensureTie(sim.state, Cedar.id, Dune.id).familiarity = 80;
    Object.assign(Cedar.needs, { satiety: 12.4, hydration: 71.6, energy: 40, warmth: 90 });
    Cedar.inventory = [];
    Cedar.action = { kind: 'TEACH', target: { kind: 'human', id: Dune.id }, startedTick: 0, durationTicks: 6 };
    Cedar.illUntilTick = sim.state.tick + TICKS_PER_DAY;

    const f = facts(sim, Cedar, 'How are you?');
    expect(f.needs).toMatchObject({ satiety: 12, hydration: 72, energy: 40, warmth: 90 });
    expect(f).toMatchObject({
      ill: true, pregnant: false, food: false, peopleCount: 5,
      doing: { act: 'TEACH', who: 'Dune' },
      partner: null, mother: { name: 'Ash', alive: true }, father: { name: 'Briar', alive: true },
      children: [{ name: 'Elm', alive: true }], siblings: [], friends: ['Dune'], rivals: [], about: [],
      home: { roof: false, village: null },
    });
    expect(f.at.biome).toBeTruthy();

    // A death, a quarrel, a roof and a meal later it says something else.
    Ash.alive = false;
    getRegard(sim.state, Cedar.id, Dune.id).affinity = -40;
    createStructure(sim.state, 'lean_to', Cedar.homeX + 1, Cedar.homeY, Cedar.id).builtTick = sim.state.tick;
    Cedar.inventory = [{ item: 'berries', qty: 2, acquiredTick: 0 }];
    Cedar.action = null;
    Cedar.illUntilTick = null;
    expect(facts(sim, Cedar, 'And now?')).toMatchObject({
      ill: false, food: true, peopleCount: 4, doing: null, mother: { name: 'Ash', alive: false }, friends: [], rivals: ['Dune'], home: { roof: true },
    });
    expect(facts(sim, Briar, 'Who do you love?').partner).toEqual({ name: 'Ash', alive: false });
  });

  it('the village is named once it has a name of its own', () => {
    const { sim, who } = village('Ash');
    const { homeX: x, homeY: y, peopleId } = who.Ash!;
    const at = { peopleId, x, y, foundedTick: 0, lastDwellingTick: 0 };
    sim.state.settlements.push({ id: 1, name: sim.state.people[0]!.name, ...at });
    expect(facts(sim, who.Ash!, 'Where do you live?').home.village).toBeNull();
    sim.state.settlements[0]!.name = 'a new settlement';
    expect(facts(sim, who.Ash!, 'Where do you live?').home.village).toBeNull();
    sim.state.settlements[0]!.name = 'Naruvo';
    expect(facts(sim, who.Ash!, 'Where do you live?').home.village).toBe('Naruvo');
  });

  it('whoever the message names: friend, stranger, the dead, and the closer of two with one name', () => {
    const { sim, who } = village('Ash', 'Briar', 'Cedar', 'Dune', 'Briar-Ann');
    const { Ash, Briar, Cedar, Dune } = who as Record<'Ash' | 'Briar' | 'Cedar' | 'Dune', Human>;
    sim.state.regards = [];
    sim.state.ties = [];
    getRegard(sim.state, Ash.id, Briar.id).affinity = 50;
    getRegard(sim.state, Ash.id, Dune.id).affinity = 5;
    expect(facts(sim, Ash, 'Do you love Briar?').about).toEqual([{ name: 'Briar', alive: true, tie: 'friend', near: true }]);
    Dune.x += 7;
    expect(facts(sim, Ash, "Is DUNE kind? And Cedar’s mother?").about).toEqual([
      { name: 'Dune', alive: true, tie: 'known', near: false },
      { name: 'Cedar', alive: true, tie: 'stranger', near: true },
    ]);
    expect(facts(sim, Ash, 'Who is Ash?').about).toEqual([{ name: 'Ash', alive: true, tie: 'self', near: true }]);
    expect(facts(sim, Ash, 'The ashes of the briars are cold.').about).toEqual([]);
    // Two people called Briar: the one Ash knows. When that one dies, the one who lives.
    Cedar.name = 'Briar';
    expect(facts(sim, Ash, 'Tell me about Briar.').about).toEqual([{ name: 'Briar', alive: true, tie: 'friend', near: true }]);
    Briar.alive = false;
    expect(facts(sim, Ash, 'Tell me about Briar.').about).toEqual([{ name: 'Briar', alive: true, tie: 'stranger', near: true }]);
    Cedar.name = 'Cedar';
    expect(facts(sim, Ash, 'Tell me about Briar.').about).toEqual([{ name: 'Briar', alive: false, tie: 'friend', near: false }]);
  });

  it('somebody named in the message is recognised in a village of any size', () => {
    const { sim, who } = village(...Array.from({ length: 20 }, (_, i) => `Person${String.fromCharCode(65 + i)}`));
    sim.deliverCreatorMessage({ threadId: 1, messageId: ++messageId, toIds: [who.PersonA!.id], text: 'Be kind to PersonS.', kind: 'speech', factId: null });
    const request = sim.drainMindRequests().find((r) => r.kind === 'REPLY')!;
    // In v1.2.0 only the first twelve people of the world were.
    expect(request.payload.entityPeople).toContain('PersonS');
    expect((request.payload.entityPeople as string[]).length).toBe(12);
  });

  it('gathering the facts changes nothing in the world', () => {
    const { sim, who } = village('Ash', 'Briar', 'Cedar');
    const before = stateHash(sim);
    expect(factsFor(sim.state, who.Ash!, 'Do you love Briar? Do you know Cedar?').about).toHaveLength(2);
    expect(stateHash(sim)).toBe(before);
  });

  it('a place is written the way people say it', () => {
    const { sim, who } = village('Ash');
    const map = sim.state.map!;
    map.biome[who.Ash!.y * map.size + who.Ash!.x] = 5; // dense_forest
    sim.deliverCreatorMessage({ threadId: 1, messageId: ++messageId, toIds: [who.Ash!.id], text: 'Hello.', kind: 'speech', factId: null });
    const request = sim.drainMindRequests().find((r) => r.kind === 'REPLY')!;
    expect(request.situation!.placeText).toMatch(/^the dense forest/);
  });
});
