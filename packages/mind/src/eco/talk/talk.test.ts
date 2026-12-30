// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-MATTERS: whole conversations with the Eco engine.
import { describe, expect, it } from 'vitest';
import { FACETS, LACKS, Rng, type ActionKind, type Lack, type MindRequest, type PersonFacts } from '@qh/contracts';
import { SCHEMAS } from '../../schemas.js';
import { renderRequest } from '../../prompts/render.js';
import { EcoEngine } from '../engine.js';
import { extractFeatures } from '../features.js';
import { loadTalk, loadTalkFrom, talkDir } from './data.js';
import { LONG_LINE, ROOM, fits, lineFor, sentencesIn } from './say.js';
import { cellOf, think, type Knowing } from './think/index.js';
import { factsOf, people, talkWith, withLife } from './testing.js';
import { indexFor, prepare } from './talk.js';
import type { Understood } from './types.js';

const data = loadTalk();
const [parent, elder, child, adolescent, young] = people() as [MindRequest, MindRequest, MindRequest, MindRequest, MindRequest];
const engine = new EcoEngine();
const everybody = [parent, elder, child, adolescent, young, withLife(parent, 'did'), withLife(elder, 'got'), withLife(young, 'saw')];
const knowing = (req: MindRequest, message = ''): Knowing => ({ talk: factsOf(req), me: req.persons[0]!, facts: (req.payload.facts as Knowing['facts']) ?? null, view: extractFeatures(req, [], 7), data, message });
const small = (req: MindRequest): boolean => ['infant', 'child', 'adolescent'].includes(req.persons[0]!.stage);

describe('C-MATTERS: the conversation', () => {
  it('gets ready in small steps, and whoever needs it before does the rest at once', () => {
    const [slow, soon] = [loadTalkFrom(talkDir()), loadTalkFrom(talkDir())];
    let steps = 0;
    for (const _ of prepare(slow)) steps++;
    expect(steps).toBeGreaterThan(2000);
    const half = prepare(soon);
    for (let i = 0; i < 500; i++) half.next();
    expect(indexFor(soon).ways.map((w) => [w.way.text, w.weight])).toEqual(indexFor(slow).ways.map((w) => [w.way.text, w.weight]));
    expect([...half]).toHaveLength(0);
  });

  it('has something true and well-formed to say to every question about everything', () => {
    // the last ones are for sentences nobody understood, and those that end in .any only lend their lines to others
    const matters = [...data.matters.values()].filter((m) => !m.todo && !/^(?:any|lost)$|\.any$/.test(m.id));
    const bad: string[] = [];
    const vague = new Set<string>();
    const sides = new Set<string>();
    everybody.forEach((req, i) => {
      const k = knowing(req);
      const who = factsOf(req).people.filter((p) => p.tie !== 'stranger').slice(0, 1).map((p) => p.id);
      const rng = Rng.fromSeed(5, `everything|${i}`);
      matters.forEach((m, j) => FACETS.forEach((facet, f) => {
        // every person is asked a quarter of it, and together they are asked everything twice
        if ((i + j + f) % 4 !== 0) return;
        const u: Understood = { by: 'way', matter: m.id, facet, sure: 1, who: m.id.startsWith('person') && m.id !== 'person.none' ? who : [], word: 'cold', said: 'you are cold', day: null, text: '', rank: 4 };
        const said = think(u, k).map((t) => ({ t, line: lineFor(t, k, rng) })).find((x) => x.line);
        const text = said?.line?.text ?? '';
        if (!text || /[{}]|undefined|null|NaN|\s{2}/.test(text) || !fits(text)) bad.push(`${req.persons[0]!.name}: ${m.id}/${facet} -> "${text}"`);
        const has = m.id !== 'person.died' && [...m.cells.values()].some((c) => c.facet === facet);
        if (has) sides.add(`${m.id}/${facet}`);
        if (has && said && said.t.matter !== m.id && ['any', 'lost'].includes(said.t.matter)) vague.add(`${m.id}/${facet} ${cellOf(said.t)}`);
        if (small(req) && text.split(/\s+/).length > 21) bad.push(`too long for ${req.persons[0]!.name}: ${text}`);
      }));
    });
    expect(bad, bad.slice(0, 20).join('\n')).toEqual([]);
    // "I cannot say" is for the questions nobody has thought of
    expect(vague.size / sides.size, [...vague].slice(0, 20).join('\n')).toBeLessThan(0.03);
  }, 60_000);

  it('goes on from the last answer, whatever is asked about it', () => {
    const p = talkWith(parent);
    p.say('Hello!');
    const what = p.say('What did you do yesterday?');
    expect(what.left.state).toMatchObject({ matter: 'day.before', facet: 'what', day: 1 });
    expect(p.say('Where?').left.state).toMatchObject({ matter: 'day.before', facet: 'where', day: 1 });
    expect(p.say('Who was with you?').left.state).toMatchObject({ matter: 'day.before', facet: 'who', day: 1 });
    expect(p.say('Why did you do that?').left.state.facet).toBe('why');
    // a word of thanks changes nothing about what they talked of
    p.say('Thank you.');
    expect(factsOf(p.req).state).toMatchObject({ facet: 'why' });
  });

  it('knows its people by name, and who "she" is', () => {
    const p = talkWith(parent);
    const partner = factsOf(parent).people.find((x) => x.tie === 'partner')!;
    const answer = p.say(`Tell me about ${partner.name}.`);
    expect(answer.left.state.who[0]).toBe(partner.id);
    const next = p.say(partner.sex === 'F' ? 'Do you love her?' : 'Do you love him?');
    expect(next.left.state).toMatchObject({ matter: 'person', who: [partner.id] });
  });

  it('keeps the name of the voice, and what it says about itself', () => {
    const p = talkWith(parent);
    p.say('Hello!');
    expect(p.say('My name is Luma.').left.state.name).toBe('Luma');
    p.say('How are you?');
    expect(p.say('What is my name?').text).toContain('Luma');
  });

  it('learns a word that is explained to it', () => {
    const p = talkWith(parent);
    p.say('Hello!');
    p.say('Do you like airplanes?');
    p.say('An airplane is a bird made of stone.');
    expect(factsOf(p.req).state!.words).toEqual([{ word: 'airplane', means: 'a bird made of stone' }]);
    expect(p.say('What is an airplane?').text).toMatch(/bird made of stone/);
  });

  it('asks a riddle and knows the right answer', () => {
    const p = talkWith(parent);
    p.say('Hello!');
    const { left } = p.say('Tell me a riddle.');
    expect(left.state).toMatchObject({ matter: 'play.riddle' });
    const answer = left.state.thing!.split(',')[0]!;
    expect(p.say('Is it the king of Denmark?').ids.join()).not.toContain('/right');
    expect(p.say(`Is it ${answer}?`).ids.join()).toContain('play.riddle/is/right');
    // whoever gives up is told, and hears no new riddle instead
    const other = p.say('Tell me another riddle.').left.state.thing!.split(',')[0]!;
    expect(p.say('I give up. What was it?').text.toLowerCase()).toContain(other.toLowerCase());
  });

  it('does not say the same again when it is asked the same again', () => {
    for (const question of ['What are you afraid of?', 'What did you do today?', 'Do you like the sea?', 'What makes you happy?', 'Who are you?']) {
      const p = talkWith(parent);
      p.say('Hello!');
      const said = [p.say(question), p.say(question)].map((a) => a.text);
      expect(said[0], question).not.toBe(said[1]);
    }
  });

  it('hears that "why do you not trust me?" is another question than "do you trust me?"', () => {
    let noticed = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const p = talkWith(parent, seed);
      p.say('Do you trust me?');
      const why = p.say('Why do you not trust me?');
      expect(why.ids.join(), why.text).not.toContain('act.again');
      if (p.say('Do you trust me?').ids.join().includes('act.again')) noticed++;
    }
    // Not every answer has room for "You asked me that before."
    expect(noticed).toBeGreaterThan(3);
  });

  it('goes on about the same day, also when that day is over', () => {
    const p = talkWith(parent);
    p.say('What did you do today?');
    for (const question of ['Who was with you?', 'Where was that?', 'Why?', 'What else?']) {
      const a = p.say(question);
      expect([a.left.state.matter, a.left.state.day], `${question} ${a.text}`).toEqual(['day.today', 0]);
    }
    const next = p.say('And who was with you?', 24 * 60);
    expect([next.left.state.matter, next.left.state.day], next.text).toEqual(['day.before', 1]);
    const later = p.say('Where was that?', 24 * 60);
    expect([later.left.state.matter, later.left.state.day], later.text).toEqual(['day.before', 2]);
  });

  it('has no reason and no company for a day it remembers nothing of', () => {
    const blank = structuredClone(parent);
    Object.assign(factsOf(blank), { days: [], life: [] });
    (blank.payload.facts as PersonFacts).todayText = null;
    for (const [question, day] of [['What did you do yesterday?', 'day.before'], ['What have you done today?', 'day.today']] as const) {
      const p = talkWith(blank);
      expect(p.say(question).ids.join()).toContain(`${day}/what/none:`);
      const why = p.say('Why?');
      expect(why.ids.join(), why.text).toContain(`${day}/why/none:`);
      const who = p.say('Who was with you?');
      expect(who.ids.join(), who.text).toContain(`${day}/what/none:`);
    }
  });

  it('says what a quarrel was really about, each from their own side', () => {
    for (const [cause, part, cell] of [['food', 'did', 'food'], ['food', 'got', 'food_got'], ['work', 'got', 'work_got'], ['love', 'got', 'love'], ['voice', 'did', 'voice']] as const) {
      const req = structuredClone(parent);
      const talk = factsOf(req);
      const friend = talk.people.find((p) => p.tie === 'friend' && p.alive)!;
      friend.quarrel = { kind: 'argued', tick: talk.tick - 100, part, who: [{ id: friend.id, name: friend.name }], where: 'by the river', thing: cause, count: null, weight: 5 };
      talk.life = [friend.quarrel];
      for (const words of [`Why did you argue with ${friend.name}?`, 'What was your quarrel about?']) {
        const why = talkWith(req).say(words);
        expect(why.ids.join(), `${words} ${why.text}`).toContain(`person.quarrel/why/${cell}:`);
      }
    }
  });

  it('agrees to do what it is asked, and says how it went later', () => {
    const p = talkWith(parent);
    p.say('Hello!');
    // Nobody does everything that is asked of them, so the day is tried until they agree.
    const asked = ['Go and gather some berries, please.', 'Please go and look for food.', 'Gather some wood, please.', 'Rest a little.'].map((m) => p.say(m, 1440)).find((a) => a.left.errand);
    expect(asked, 'nobody agrees to anything').toBeDefined();
    const { done, failed, lacking } = asked!.left.errand!;
    for (const words of [done, failed, lacking.replace('{why}', LACKS.food)]) expect(words.replace('{got}', 'three roots')).not.toMatch(/[{}]/);
    expect(lacking).toContain('{why}');
    expect(done).not.toBe(failed);
  });

  it('says what is missing instead of promising it, and why when it is asked', () => {
    const asks: ReadonlyArray<readonly [message: string, act: ActionKind, ...lacks: Lack[]]> = [
      ['Go hunting.', 'HUNT', 'game', 'tool', 'cold', 'way'], ['Catch some fish.', 'FISH', 'fish', 'cold'], ['Gather some berries.', 'FORAGE', 'food', 'cold'], ['Cook something.', 'COOK', 'raw', 'fire', 'stuff'],
      ['Build something.', 'BUILD', 'site', 'stuff'], ['Repair the roof.', 'REPAIR', 'whole'], ['Make a new tool.', 'CRAFT', 'made', 'stuff'], ['Leave a gift for the gods.', 'OFFER', 'holy', 'gift'],
      ['Harvest the field.', 'HARVEST', 'ripe', 'sown'], ['Plant the seeds.', 'PLANT', 'field', 'seed'], ['Look after the goats.', 'HERD', 'pen'], ['Read what is written on the stones.', 'READ', 'written'],
      ['Teach somebody what you know.', 'TEACH', 'pupil'], ['Climb the mountain.', 'CLIMB', 'cold', 'way'], ['Gather some wood, please.', 'GATHER_WOOD', 'stuff', 'cold'],
    ];
    const well = structuredClone(parent);
    well.persons[0]!.knowledge = ['FIRE', 'SHELTER', 'COOKING', 'STONE_TOOLS', 'FISHING', 'FARMING', 'DOMESTICATION', 'WRITING', 'CARVING', 'HUT'];
    well.payload.facts = { ...(well.payload.facts as object), ill: false };
    const told = new Set<Lack>();
    for (const [message, act, ...lacks] of asks) for (const lack of lacks) {
      const req = structuredClone(well);
      factsOf(req).lacks = [{ act, lack }];
      const p = talkWith(req);
      p.say('Hello!');
      const a = p.say(message);
      const what = `${message} (${lack}) -> ${a.text}`;
      expect(a.left.errand, what).toBeNull();
      expect(a.left.state.matter, what).toMatch(/^ask\./);
      expect(a.ids.join(), what).toMatch(new RegExp(`/what/${lack}:|ask\\.any/what/lack:`));
      const why = p.say('Why?');
      expect(why.ids.join(), `${what} / ${why.text}`).toMatch(new RegExp(`/why/(?:lack|${lack}):`));
      if (/why\/lack:/.test(why.ids.join())) told.add(lack);
      if (told.has(lack)) expect(why.text.toLowerCase(), what).toContain(LACKS[lack].toLowerCase());
    }
    expect(told.size).toBeGreaterThan(10);
    // The same request again, now that nothing is missing: somebody will go.
    const went = [...Array(20).keys()].some((i) => { const req = structuredClone(well); factsOf(req).lacks = []; return talkWith(req, i + 1).say('Go hunting.', 1440 * i + 10).left.errand?.act === 'HUNT'; });
    expect(went).toBe(true);
  });

  it('prays where there is no holy place, and says what a fire is for', () => {
    const req = structuredClone(parent);
    factsOf(req).lacks = [{ act: 'WORSHIP', lack: 'holy' }];
    const p = talkWith(req);
    p.say('Hello!');
    const a = p.say('Worship your gods.');
    expect(a.ids.join(), a.text).toContain('ask.worship/what/instead');
    expect(a.left.errand).toMatchObject({ act: 'PRAY' });
    expect(p.say('Why?').text).toContain('o holy place near here');
    // Sent for a meal, they are fetching wood: that is what it is for.
    const busy = structuredClone(parent);
    factsOf(busy).errand = { act: 'COOK', who: null, thing: null, step: 'GATHER_WOOD' };
    busy.payload.facts = { ...(busy.payload.facts as object), doing: { act: 'GATHER_WOOD', who: null } };
    const q = talkWith(busy);
    q.say('Hello!');
    const why = q.say('Why are you doing that?');
    expect(why.ids.join(), why.text).toContain('day.now/why/step');
    expect(why.text).toMatch(/cook/);
  });

  it('answers whatever is said, also what is no question, in a form that the game accepts', () => {
    const statements = ['I made this island and I love you.', 'I will always be here for you.', 'I made the sea.', 'You are my favourite.', 'It will rain tomorrow.', 'There is a wolf behind you.', 'Rowan is dead.', 'You will die tomorrow.', 'I am tired.', 'Good.', '...', '???', 'asdf', 'Thou shalt not kill.', 'If I send rain, will you leave me a gift?', '12', 'I forgive you.', 'My son died today.'];
    for (const req of [parent, elder, child, adolescent, young]) for (const seed of [1, 2, 3]) {
      const p = talkWith(req, seed);
      // `say` checks each answer with ECO_SCHEMAS, as the server does: what does not fit is thrown away there, and nobody answers.
      for (const message of statements) {
        const { text, left } = p.say(message);
        expect(text.length, message).toBeGreaterThan(0);
        expect(left.state.tick, message).toBe(factsOf(p.req).tick);
      }
    }
  });

  it('speaks shortly and to the point', () => {
    for (const req of [parent, elder, child, adolescent, young]) {
      const p = talkWith(req);
      for (const message of ['Hello, who are you?', 'What did you do yesterday? And why?', 'Do you like the rain?', 'Tell me a story.', 'What do you wish for? Are you afraid of death? Do you believe in me?', 'I made the sea.']) {
        const { text } = p.say(message);
        expect(text.length, text).toBeLessThanOrEqual(ROOM.chars);
        expect(sentencesIn(text), text).toBeLessThanOrEqual(ROOM.sentences);
        expect(text).not.toMatch(/[{}]/);
        // a line for children has at most seven words, one for adolescents twelve; only without one they say more
        if (small(req)) expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(LONG_LINE + 1);
      }
    }
  });

  it('changes nothing for the paid AI modes', () => {
    const without = structuredClone(parent);
    delete without.payload.talk;
    const prompt = (req: MindRequest) => renderRequest(req, [], { model: 'any' });
    expect(prompt(parent)).toEqual(prompt(without));
    expect(JSON.stringify(prompt(parent))).not.toContain('left');
    expect(Object.keys(SCHEMAS.REPLY.shape)).not.toContain('left');
    // ... and a request without the new facts is answered as before
    const answer = engine.complete({ ...without, payload: { ...without.payload, creatorMessage: 'How are you?' } }, [], extractFeatures(without, [], 7)) as Record<string, unknown>;
    expect(answer).not.toHaveProperty('left');
  });
});
