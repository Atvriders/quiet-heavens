// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// C-ASK: a plain question gets a plain and true answer. In v1.2.0 "How old are you?" got "Since you ask, I'm content, and nobody
// else has noticed." and "Are you hungry?" got "My days? Ordinary, until just now." (R3-36).
import { fileURLToPath } from 'node:url';
import type { MindRequest, PersonContext, PersonFacts, Situation } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { checkRecords, loadCorpus as loadCheckCorpus } from '../../../../scripts/eco/check-lines.mjs';
import { ASK_STATES, EcoEngine, RecentUse, answersTo, asksIn, extractFeatures, factsText, listOf, loadCorpus, numberWord, renderRequest, type Ask } from '../index.js';
import type { EcoFragment, EcoPartRecord } from '../eco/types.js';

const corpus = loadCorpus();
const engine = new EcoEngine(corpus);
const byId = new Map(corpus.fragments.map((f) => [f.id, f]));
const ANSWERS = corpus.fragments.filter((f) => f.kind === 'REPLY' && f.part === 'answer');
const sentences = (text: string): number => text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim()).length;
const words = (text: string): number => text.trim().split(/\s+/).length;

const PERSON: PersonContext = {
  id: 7, name: 'Ash', sex: 'F', ageYears: 34, stage: 'adult', peopleName: 'the Meadow folk', traitsText: 'very curious',
  needsText: 'content', mood: 10, knowledge: ['FIRE', 'SHELTER'], roles: [], inventoryText: 'berries (3)', planText: null,
  creatorText: 'You have heard the voice.', deitiesText: 'none', relationshipsText: 'Briar (partner, trusts deeply)', sharedWords: [],
  lifeSummary: 'Born by the river.', peopleKnowledge: ['FIRE', 'SHELTER'],
};
const SITUATION: Situation = {
  tick: 400, calendarText: 'Year 3, autumn, day 12, morning', weatherText: 'Clear; cool.', placeText: 'the forest near the Elder Oak',
  nearbyText: 'Briar (partner), two steps away', recentEventsText: [],
};
const FACTS: PersonFacts = {
  needs: { hydration: 80, satiety: 80, energy: 80, warmth: 80, health: 100, social: 80, safety: 100 },
  ill: false, pregnant: false, doing: { act: 'GATHER_WOOD', who: null },
  at: { biome: 'forest', landmark: 'the Elder Oak' }, home: { biome: 'grass', landmark: 'the Violet Tree', roof: true, village: null },
  partner: { name: 'Briar', alive: true }, mother: { name: 'Nia', alive: true }, father: { name: 'Oro', alive: false },
  children: [{ name: 'Tam', alive: true }, { name: 'Ivo', alive: true }], siblings: [{ name: 'Lune', alive: true }], friends: ['Cedar', 'Dune'], rivals: [],
  peopleCount: 23, food: true, about: [],
};
const BRIAR = { name: 'Briar', alive: true, tie: 'partner', near: true } as const;

interface Reply { reply: string; parts: EcoPartRecord[] }
interface Setting { facts?: Partial<PersonFacts> | null; person?: Partial<PersonContext>; payload?: Record<string, unknown>; tick?: number; id?: string }
let n = 0;
function request(message: string, { facts, person, payload, tick = 400, id }: Setting = {}): MindRequest {
  return {
    id: id ?? `r4ask:${++n}`, worldId: 'w_r4', kind: 'REPLY', tier: 'smart', priority: 0, createdTick: tick, expiresTick: null, subjects: [7],
    persons: [{ ...PERSON, ...person }], situation: { ...SITUATION, tick }, memoryQuery: '',
    payload: { creatorMessage: message, contact: 'repeat', belief: { peopleId: 1, heardVoice: true, faith: 50, stance: 0.1 }, ...(facts === null ? {} : { facts: { ...FACTS, ...facts } }), ...payload },
  } as MindRequest;
}
function answer(message: string, setting: Setting = {}, recent?: RecentUse): Reply {
  const req = request(message, setting);
  const out = engine.complete(req, [], extractFeatures(req, [], 42, recent?.view(req))) as Reply;
  recent?.record(req, out);
  return out;
}
const lineOf = (p: EcoPartRecord): EcoFragment => byId.get(p.fragmentId)!;
/** "hungry/no name/first": what was answered */
const answered = (r: Reply): string => r.parts.map(lineOf).filter((f) => f.part === 'answer').map((f) => `${String(f.when.ask)}/${String(f.when.state)}`).join(' ');

describe('C-ASK §1: plain questions are recognised, and nothing else is', () => {
  const read = (message: string): string => asksIn(message, 'Ash', /briar/i.test(message) ? [BRIAR] : []).questions.map((q) => q.ask).join('+');

  it('in the many ways people ask them', () => {
    const cases: Array<[string, string]> = [
      ['What is your name?', 'name'], ["what's your name", 'name'], ['Hello! Who are you?', 'name'], ['Ash, tell me your name.', 'name'], ['what is ur name', 'name'],
      ['How old are you?', 'age'], ['Hi Ash! Tell me how old you are.', 'age'], ['How many winters have you seen?', 'age'],
      ['Are you hungry?', 'hungry'], ['r u hungry', 'hungry'], ["Aren't you hungry?", 'hungry'], ['Are you still very hungry today, my child?', 'hungry'], ['Have you eaten?', 'hungry'],
      ['Are you thirsty?', 'thirsty'], ['Do you need water?', 'thirsty'], ['Are you tired, little one?', 'tired'], ['Did you sleep well?', 'tired'],
      ['Tell me if you are cold.', 'cold'], ['Are you warm enough?', 'cold'], ['Are you in pain?', 'ill'], ['Are you sick?', 'ill'],
      ['Are you afraid?', 'afraid'], ['Do you feel safe?', 'afraid'], ['Are you lonely?', 'lonely'], ['Are you alone?', 'lonely'],
      ['What do you need?', 'need'], ['What can I do for you?', 'need'], ['How can I help?', 'need'], ['Is there anything you want from me?', ''], ['Is there anything you need?', 'need'],
      ['What are you doing right now?', 'doing'], ['Where are you going?', 'doing'], ['Are you awake?', 'doing'], ['Where are you?', 'where'],
      ['Where do you live?', 'home'], ['I want to know where you live.', 'home'], ['Do you have a home?', 'home'],
      ['Who do you love?', 'partner'], ['Are you married?', 'partner'], ["What is your husband's name?", 'partner'],
      ['How many children do you have?', 'children'], ['Do you have any kids?', 'children'], ["What are your children's names?", 'children'],
      ['Who is your mother?', 'mother'], ['Is your father still alive?', 'father'], ['I wonder who your parents were.', 'parents'], ['Who are your mother and father?', 'parents'],
      ['Do you have a family?', 'family'], ['Do you have any brothers or sisters?', 'siblings'], ['Who is your best friend?', 'friends'], ['Do you have enemies?', 'rivals'],
      ['Do you love Briar?', 'about'], ['Who is Briar?', 'about'], ['Ash, are you and Briar friends?', 'about'], ['Where is Briar?', 'whereabouts'],
      ['How are you?', 'mood'], ['Hello Ash, how are you today?', 'mood'], ["How's it going?", 'mood'], ['Are you all right?', 'mood'], ['you ok?', 'mood'],
      ['What are your people called?', 'people'], ['What do your people call themselves?', 'people'], ['Do you like it here?', 'mood'], ['How many of you are there?', 'count'], ['Do you have enough food?', 'food'], ['What can you do?', 'knows'], ['Are you pregnant?', 'pregnant'],
      ['What is your name, and how old are you?', 'name+age'], ['What is your name and how old are you?', 'name+age'], ['Ash! How are you? Are you hungry? Are you cold?', 'mood+hungry+cold'],
      // in short, with the words left out that everybody leaves out
      ['Name?', 'name'], ['And your name is?', 'name'], ['Got a name?', 'name'], ['Age?', 'age'], ['Hungry?', 'hungry'], ['Ash, hungry?', 'hungry'], ['You hungry?', 'hungry'], ['you hungry', 'hungry'],
      ['You are hungry?', 'hungry'], ['Tired, little one?', 'tired'], ['Sleep well?', 'tired'], ['Water?', 'thirsty'], ['Cold out there?', 'cold'], ['Any children?', 'children'], ['Children?', 'children'], ['Married?', 'partner'],
      ['And your mother?', 'mother'], ['Need anything?', 'need'], ['Need help?', 'need'], ['Anything you need?', 'need'], ['Anything I can do?', 'need'], ['need anything', 'need'], ['Everything ok?', 'mood'], ['Anything wrong?', 'mood'],
      ['What about Briar?', 'about'], ['How is Briar?', 'about'],
      ['Are you hungry or not?', 'hungry'], ['Are you hungry or thirsty?', 'hungry+thirsty'], ['Are you hungry, thirsty or tired?', 'hungry+thirsty+tired'], ['Do you have a partner or children?', 'partner+children'], ['Would you like some food or water?', 'hungry+thirsty'],
      ['Are you Ash?', 'name'], ['Are you Briar?', 'name'], ['Tell me about your people.', 'people'], ['Tell me about yourself.', 'self'], ['Introduce yourself!', 'self'], ['When were you born?', 'age'], ['Are you a child?', 'age'], ['What would you like?', 'need'], ["What's up?", 'mood'],
      ['Did you have a good day?', 'mood'], ['What hurts?', 'ill'], ['Where does it hurt?', 'ill'], ['What is your work?', 'doing'], ['What is your tribe?', 'people'], ['Are you the only one?', 'count'],
      ['Is anybody else there?', 'count'], ['Who do you live with?', 'family'], ['Where are you from?', 'home'], ['Is this your home?', 'home'],
      ['What is your village called?', 'home'], ["What is your village's name?", 'home'], ['Does your village have a name?', 'home'], ['Tell me about your village.', 'home'], ['How big is your village?', 'count'],
    ];
    expect(cases.filter(([message, ask]) => read(message) !== ask).map(([message]) => `${message} -> ${read(message)}`)).toEqual([]);
  });

  it('not in messages that say or ask something else', () => {
    const others = [
      'Hello.', 'Hello Ash.', 'Good morning, my child.', 'Who made you?', 'Who made the river?', 'Who am I?', 'Do you know who I am?', 'Do you hear me?', 'Do you believe in me?',
      'Do you love me?', 'Are you afraid of me?', 'Who are you to judge me?', 'Why are you sad?', 'How old is the world?', 'What is love?', 'Do not be afraid.', 'You are hungry.',
      'You are my child.', 'Do you want to die?', 'Feed whoever is hungry.', 'Tell Briar that I am sorry.', 'Do you love the river?', 'Name the child after your mother.',
      'I know how old you are.', 'Your name will be remembered.', 'Are you hungry for the truth?', 'What do you want to know?', 'Where is the river?', 'Is there a god of the sea?',
      'Hungry.', 'Good.', 'Sleep well, Ash.', 'sleep well', 'You have children.', 'Ash?', 'My child?', 'Really?', 'And you?', 'You?', 'Why?', 'The river?', 'Rain, food or fire?', 'Everything dies', 'Any god can do that.', 'Got it', 'need', 'Are you a man or a woman?', 'Are you my child?',
      'Will you be hungry or will you work?', 'What about the river?', 'How is the water?', 'The flood is coming. What will you do?',
    ];
    expect(others.filter((message) => read(message) !== '')).toEqual([]);
  });

  it('what else a message says is kept apart', () => {
    expect(asksIn('What is your name? I made the river.', 'Ash').rest).toBe('I made the river.');
    expect(asksIn('I made the river, what is your name?', 'Ash')).toMatchObject({ questions: [{ ask: 'name' }], rest: 'I made the river' });
    expect(asksIn('Hello Ash! What is your name?', 'Ash').rest).toBe('');
  });

  it('a long message of nothing but commas or question marks is read at once', () => {
    const from = performance.now();
    asksIn('so? '.repeat(500), 'Ash', [BRIAR]);
    asksIn(`${'cold night or '.repeat(140)}?`, 'Ash', [BRIAR]);
    asksIn('are you hungry, '.repeat(120) + 'my child '.repeat(120), 'Ash', [BRIAR]);
    asksIn(`tell me ${'if you are '.repeat(180)}`, 'Ash', [BRIAR]);
    expect(performance.now() - from).toBeLessThan(500);
  });
});

describe('C-ASK §2: the answer is what is true', () => {
  it('for every question, whatever is the case', () => {
    const needs = (over: Partial<PersonFacts['needs']>): Partial<PersonFacts> => ({ needs: { ...FACTS.needs, ...over } });
    const gone = (name: string) => ({ name, alive: false });
    const cases: Array<[string, Setting, string, string]> = [
      ['What is your name?', {}, 'name/first', 'Ash'],
      ['What is your name?', { payload: { priorContacts: ['Hello.', 'Tell me your name.'] } }, 'name/again', 'Ash'],
      ['How old are you?', {}, 'age/any', 'thirty-four'],
      ['Are you hungry?', { facts: needs({ satiety: 12 }) }, 'hungry/yes', ''],
      ['Are you hungry?', { facts: needs({ satiety: 40 }) }, 'hungry/some', ''],
      ['Are you hungry?', {}, 'hungry/no', ''],
      ['Are you thirsty?', { facts: needs({ hydration: 29 }) }, 'thirsty/yes', ''],
      ['Are you tired?', { facts: needs({ energy: 10 }) }, 'tired/yes', ''],
      ['Are you cold?', { facts: needs({ warmth: 54 }) }, 'cold/some', ''],
      ['Are you sick?', { facts: { ill: true } }, 'ill/ill', ''],
      ['Are you sick?', { facts: needs({ health: 30 }) }, 'ill/weak', ''],
      ['Are you sick?', {}, 'ill/well', ''],
      ['Are you afraid?', { facts: needs({ safety: 20 }) }, 'afraid/yes', ''],
      ['Are you lonely?', { facts: needs({ social: 10 }) }, 'lonely/yes', ''],
      ['What do you need?', {}, 'need/nothing', ''],
      ['What do you need?', { facts: needs({ hydration: 50, satiety: 20 }) }, 'need/hungry', ''],
      ['What do you need?', { facts: { ill: true, ...needs({ satiety: 40 }) } }, 'need/ill', ''],
      ['What are you doing?', {}, 'doing/busy', 'gathering wood'],
      ['What are you doing?', { facts: { doing: { act: 'TALK', who: 'Dune' } } }, 'doing/busy', 'talking with Dune'],
      ['What are you doing?', { facts: { doing: { act: 'SLEEP', who: null } } }, 'doing/asleep', ''],
      ['What are you doing?', { facts: { doing: null } }, 'doing/idle', ''],
      ['Where are you?', {}, 'where/any', 'in the forest, near the Elder Oak'],
      ['Where do you live?', {}, 'home/roof', 'near the Violet Tree'],
      ['Where do you live?', { facts: { home: { biome: 'hills', landmark: null, roof: false, village: null } } }, 'home/open', 'in the hills'],
      ['Where do you live?', { facts: { home: { ...FACTS.home, village: 'Naruvo' } } }, 'home/roof', 'in Naruvo'],
      ['What is the name of your village?', { facts: { home: { ...FACTS.home, village: 'Naruvo' } } }, 'home/roof', 'in Naruvo'],
      ['Who do you love?', {}, 'partner/yes', 'Briar'],
      ['Are you married?', { facts: { partner: gone('Briar') } }, 'partner/lost', 'Briar'],
      ['Are you married?', { facts: { partner: null } }, 'partner/none', ''],
      ['Are you married?', { facts: { partner: null }, person: { stage: 'child', ageYears: 7 } }, 'partner/young', ''],
      ['Do you have children?', {}, 'children/some', 'Tam and Ivo'],
      ['Do you have children?', { facts: { children: [gone('Tam'), { name: 'Ivo', alive: true }] } }, 'children/one', 'Ivo'],
      ['Do you have children?', { facts: { children: [gone('Tam')] } }, 'children/lost', 'Tam'],
      ['Do you have children?', { facts: { children: [] } }, 'children/none', ''],
      ['Who is your mother?', {}, 'parent/alive', 'Nia'],
      ['Who is your father?', {}, 'parent/dead', 'Oro'],
      ['Who is your mother?', { facts: { mother: null } }, 'parent/none', ''],
      ['Who are your parents?', {}, 'parents/mixed', 'Nia'],
      ['Who are your parents?', { facts: { father: null } }, 'parent/alive', 'Nia'],
      ['Who are your parents?', { facts: { mother: null, father: null } }, 'parents/none', ''],
      ['Do you have a family?', { facts: { partner: null } }, 'children/some parents/mixed', 'Tam and Ivo'],
      ['Do you have a family?', { facts: { partner: null, children: [], mother: null, father: null, siblings: [] } }, 'family/none', ''],
      ['Do you have any siblings?', {}, 'siblings/some', 'Lune'],
      ['Do you have any siblings?', { facts: { siblings: [gone('Lune')] } }, 'siblings/lost', 'Lune'],
      ['Do you have any siblings?', { facts: { siblings: [] } }, 'siblings/none', ''],
      ['Who are your friends?', {}, 'friends/some', 'Cedar and Dune'],
      ['Who do you hate?', {}, 'rivals/none', ''],
      ['Do you love Briar?', { facts: { about: [BRIAR] } }, 'about/partner', 'Briar'],
      ['Who is Briar?', { facts: { about: [{ ...BRIAR, tie: 'stranger' }] } }, 'about/stranger', 'Briar'],
      ['Do you miss Briar?', { facts: { about: [{ ...BRIAR, alive: false, near: false }] } }, 'about/dead', 'Briar'],
      ['Who is Ash?', { facts: { about: [{ name: 'Ash', alive: true, tie: 'self', near: true }] } }, 'about/self', ''],
      ['Where is Briar?', { facts: { about: [BRIAR] } }, 'whereabouts/near', 'Briar'],
      ['Where is Briar?', { facts: { about: [{ ...BRIAR, near: false }] } }, 'whereabouts/away', ''],
      ['How are you?', { person: { mood: 80 } }, 'mood/happy', ''],
      ['How are you?', { person: { mood: -80 } }, 'mood/wretched', ''],
      ['How are you?', { person: { mood: 80 }, facts: needs({ satiety: 10 }) }, 'mood/hungry', ''],
      ['Tell me about yourself.', {}, 'name/first age/any', 'thirty-four'],
      ['Tell me about yourself. What is your name?', {}, 'name/first age/any', 'Ash'],
      ['Do you have a family? Are you married?', {}, 'partner/yes children/some', 'Tam and Ivo'],
      ['What are your people called?', {}, 'people/any', 'the Meadow folk'],
      ['How many of you are there?', {}, 'count/many', 'twenty-three'],
      ['How many of you are there?', { facts: { peopleCount: 1 } }, 'count/alone', ''],
      ['Do you have food?', { facts: { food: false } }, 'food/no', ''],
      ['What can you do?', {}, 'knows/some', 'making fire and building shelters'],
      ['What can you do?', { person: { knowledge: [] } }, 'knows/none', ''],
      ['Are you pregnant?', { facts: { pregnant: true } }, 'pregnant/yes', ''],
    ];
    const wrong: string[] = [];
    for (const [message, setting, state, says] of cases) {
      for (let i = 0; i < 12; i++) {
        const r = answer(message, setting);
        if (answered(r) !== state || !r.reply.toLowerCase().includes(says.toLowerCase())) wrong.push(`${message} -> ${answered(r)} (expected ${state}): ${r.reply}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('two questions get two answers, also three', () => {
    for (let i = 0; i < 60; i++) {
      const two = answer('What is your name, and how old are you?');
      expect(answered(two)).toBe('name/first age/any');
      expect(two.reply).toMatch(/Ash[^]*thirty-four/i);
      expect(sentences(two.reply)).toBeLessThanOrEqual(3);
      const three = answer('Are you hungry? Are you cold? Are you tired?');
      expect(answered(three)).toBe('hungry/no cold/no tired/no');
      expect(three.reply.length).toBeLessThanOrEqual(200);
    }
  });

  it('what else the message says is answered after the question', () => {
    let both = 0;
    for (let i = 0; i < 60; i++) {
      const r = answer('Are you hungry? I made the river and the sky above it.');
      const parts = r.parts.map((p) => lineOf(p).part);
      expect(parts.filter((p) => p === 'answer')).toHaveLength(1);
      if (!parts.includes('core')) continue;
      both += 1;
      expect(parts.indexOf('core')).toBe(parts.indexOf('answer') + 1);
      expect(lineOf(r.parts[parts.indexOf('core')]!).when.intent).toBe('identity_claim');
    }
    expect(both).toBeGreaterThan(30);
  });

  it('a first contact is still a surprise', () => {
    const firsts = Array.from({ length: 80 }, () => answer('What is your name?', { payload: { contact: 'first', belief: { peopleId: 1, heardVoice: true, faith: 5, stance: 0 } } }));
    expect(firsts.every((r) => answered(r) === 'name/first')).toBe(true);
    const surprised = firsts.filter((r) => lineOf(r.parts[0]!).part === 'surprise').map((r) => r.parts[0]!.fragmentId);
    expect(surprised.length).toBeGreaterThan(72);
    expect(new Set(surprised).size).toBeGreaterThan(15);
    // It comes before an answer; "Hello." gets the greetings written for it, and nobody is surprised twice.
    const others = Array.from({ length: 80 }, (_, i) => (i % 2 ? answer('Hello.', { payload: { contact: 'first' } }) : answer('What is your name?')));
    expect(others.flatMap((r) => r.parts.map((p) => lineOf(p).part))).not.toContain('surprise');
  });

  it('now and then they say something more about being asked, but never a second question', () => {
    const replies = Array.from({ length: 200 }, () => answer('How old are you?')).filter((r) => r.parts.some((p) => lineOf(p).part === 'aside'));
    expect(replies.length).toBeGreaterThan(20);
    for (const r of replies) {
      expect(r.parts.map((p) => lineOf(p).part).slice(-2)).toEqual(['answer', 'aside']);
      expect(r.parts.at(-2)!.text).not.toMatch(/\?$/);
    }
  });

  it('nobody gives the same answer twice running', () => {
    const recent = new RecentUse();
    const said = Array.from({ length: 5 }, (_, i) => answer('How old are you?', { tick: 400 + i * 6 }, recent).parts.map((p) => p.fragmentId).join());
    expect(new Set(said).size).toBe(5);
  });

  it('children answer in their own short words, and babies babble', () => {
    for (let i = 0; i < 40; i++) {
      for (const message of ['What is your name?', 'How old are you?', 'What are you doing?', 'Are you hungry?', 'Who is your mother?', 'How are you?']) {
        const r = answer(message, { person: { stage: 'child', ageYears: 6 } });
        expect(answered(r)).not.toBe('');
        for (const p of r.parts) expect(words(p.text), p.text).toBeLessThanOrEqual(7);
        expect(answered(answer(message, { person: { stage: 'infant', ageYears: 1 } }))).toBe('');
      }
    }
  });

  it('a message without a plain question, or a request made before this rule, is answered as before', () => {
    expect(answered(answer('Who made the river?'))).toBe('');
    const old = answer('How old are you?', { facts: null });
    expect(answered(old)).toBe('');
    expect(old.parts.some((p) => lineOf(p).part === 'core')).toBe(true);
  });
});

describe('C-ASK §3: the written answers', () => {
  const states = Object.entries(ASK_STATES).flatMap(([ask, list]) => (list as readonly string[]).map((state) => [ask, state] as const));

  it('there are enough for every question and every truth, and none for anything else', () => {
    const known = new Set(states.map((s) => s.join('/')));
    expect(ANSWERS.filter((f) => !known.has(`${String(f.when.ask)}/${String(f.when.state)}`))).toEqual([]);
    expect(ANSWERS.length).toBeGreaterThanOrEqual(450);
    const thin = states.filter(([ask, state]) => {
      const own = ANSWERS.filter((f) => f.when.ask === ask && f.when.state === state);
      const grown = own.filter((f) => f.when.stage === undefined && f.when.profile === undefined);
      const child = own.filter((f) => (f.when.stage ?? 'child') === 'child' && f.when.profile === undefined && words(f.text) <= 7);
      const theirs = !['partner', 'children'].includes(ask) || state === 'young';
      return grown.length < 3 || !grown.some((f) => sentences(f.text) === 1) || (theirs && child.length === 0);
    });
    expect(thin).toEqual([]);
  });

  it('every one of them passes the line checker as it is shown', () => {
    const checkCorpus = loadCheckCorpus(fileURLToPath(new URL('../../eco/corpus', import.meta.url)));
    const slots: Record<string, string> = {
      name: 'Ash', age: 'thirty-four', doing: 'gathering wood', here: 'in the forest, near the Elder Oak', home: 'near the Violet Tree', partner: 'Briar', child: 'Tam',
      children: 'Tam and Ivo', parent: 'Nia', parent_word: 'mother', parents: 'Nia and Oro', siblings: 'Lune', friends: 'Cedar and Dune', rivals: 'Heath', other: 'Dune',
      people: 'the Meadow folk', count: 'twenty-three', knows: 'making fire and building shelters',
    };
    const said = new Set<string>();
    const records: unknown[] = [];
    for (const [ask, state] of states) {
      for (const stage of ['adult', 'elder', 'adolescent', 'child']) {
        for (const profile of ['curious', 'proud', 'quiet', 'anxious', 'sociable', 'gentle']) {
          const req = request('?', { person: { stage: stage as PersonContext['stage'] } });
          const view = { ...extractFeatures(req, [], 42), profile, answers: [{ ask: ask as Ask, state, slots }] };
          const out = engine.complete(req, [], view) as Reply;
          expect(answered(out), `${ask}/${state} as ${stage}`).toBe(`${ask}/${state}`);
          for (const p of out.parts) said.add(p.fragmentId);
          records.push({ kind: 'REPLY', speakerId: records.length, tick: records.length * 1000, text: out.reply, parts: out.parts });
        }
      }
    }
    expect(checkRecords(records as Parameters<typeof checkRecords>[0], checkCorpus).violations).toEqual([]);
    expect(said.size).toBeGreaterThan(400);
  });

  it('numbers and names are written the way people say them', () => {
    expect([1, 12, 20, 34, 100, 101, 240, 300].map(numberWord)).toEqual(['one', 'twelve', 'twenty', 'thirty-four', 'one hundred', 'one hundred and one', 'two hundred and forty', 'three hundred']);
    expect([['Tam'], ['Tam', 'Ivo'], ['Tam', 'Ivo', 'Nia'], ['Tam', 'Ivo', 'Nia', 'Oro', 'Lune']].map(listOf)).toEqual(['Tam', 'Tam and Ivo', 'Tam, Ivo and Nia', 'Tam, Ivo, Nia and two more']);
  });
});

describe('C-ASK §4: an AI model is told the same', () => {
  it('the prompt states what is true, so that nothing has to be invented', () => {
    const { user } = renderRequest(request('Who is your father?', { facts: { about: [{ ...BRIAR, tie: 'friend' }] } }), [], { model: 'any' });
    const line = user.split('\n').find((l) => l.startsWith('True at this moment'))!;
    for (const fact of ['you are gathering wood', 'near the Violet Tree, under a roof', 'your partner: Briar', 'your children: Tam, Ivo', 'your mother: Nia', 'your father: Oro (dead)', 'your brothers and sisters: Lune', 'your people are 23', 'Briar is your friend, and near you now']) {
      expect(line).toContain(fact);
    }
    expect(user.indexOf(line)).toBeLessThan(user.indexOf('Answer it, in your own way.'));
    expect(renderRequest(request('Who is your father?', { facts: null }), [], { model: 'any' }).user).not.toContain('True at this moment');
    const siblings = Array.from({ length: 12 }, (_, i) => ({ name: `Sib${i}`, alive: i > 3 }));
    expect(factsText({ ...FACTS, siblings })).toContain('your brothers and sisters: Sib4, Sib5, Sib6, Sib7, Sib8, Sib9, Sib10, Sib11, four more;');
  });

  it('a question gives one answer only for people the message names', () => {
    const view = answersTo(asksIn('Do you love Briar? Do you love Cedar?', 'Ash', [BRIAR]), PERSON, FACTS, 'steady', false);
    expect(view.map((a) => `${a.ask}/${a.state}/${a.slots.other}`)).toEqual(['about/partner/Briar']);
  });
});
