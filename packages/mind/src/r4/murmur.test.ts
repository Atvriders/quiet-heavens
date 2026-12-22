// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-MURMUR-R4: the Murmur has moods and does not repeat itself. In v1.2.0 its Eco mood never left "cold", nine kinds of
// message had no line of their own, and once a Herald existed it answered every message with the same greetings.
import { Rng } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { MOOD_PULL, MURMUR_STATES, ecoMurmurChat, ecoMurmurPlan, fillWhisperSlots, loadCorpus, murmurChatReply } from '../index.js';

const { fragments } = loadCorpus();
const chat = fragments.filter((f) => f.kind === 'MURMUR_CHAT' && f.part === 'line');
const byText = new Map(chat.map((f) => [f.text, f]));
/** One message of each kind. */
const MESSAGES: Record<string, string> = {
  greeting: 'Hello.', identity_claim: 'I am the one who made you.', origin_question: 'Who made the river?',
  life_question: 'What makes you happy?', comfort: 'Do not be afraid. I am with you.', command: 'Go to the hill and wait there.',
  commandment: 'You shall never lie to them.', praise_blessing: 'You did well, and I am proud of you.',
  rebuke_threat: 'I am angry with you, and you will regret this.', apology: 'I am sorry for what I did.',
  prophecy: 'A great flood will come in ten days.', revelation: 'Seeds that are buried grow into food.',
  test_of_faith: 'Do you believe in me?', other_gods: 'There are no other gods but me.',
  ask_prayer_or_tell_others: 'Pray to me every morning.', small_talk: 'The evenings are getting colder.', unclear: 'Blue seven under.',
};

/** Talks to the Murmur the way the sim does: its mood and its last 10 replies go back in with the next message. */
function talk(messages: string[], seed: number, start = 'cold'): Array<{ reply: string; mood: string }> {
  let mood = start;
  const out: Array<{ reply: string; mood: string }> = [];
  for (const [i, creatorMessage] of messages.entries()) {
    const r = ecoMurmurChat(
      { creatorMessage, mood, heraldKnown: false, recentReplies: out.slice(-10).map((x) => x.reply) },
      Rng.fromSeed(seed, `talk-${i}`), fragments,
    );
    mood = r.mood;
    out.push({ reply: r.reply, mood });
  }
  return out;
}

describe('C-MURMUR-R4 §1: it does not repeat itself', () => {
  it('there is something to say in every mood: 3 lines per kind of message, 5 that fit any, 3 about the Herald', () => {
    const thin: string[] = [];
    for (const mood of MURMUR_STATES) {
      const here = chat.filter((f) => f.when.mood === mood);
      for (const intent of Object.keys(MOOD_PULL)) if (here.filter((f) => f.when.intent === intent).length < 3) thin.push(`${mood}/${intent}`);
      if (here.filter((f) => f.when.intent === undefined && f.when.heraldKnown === undefined).length < 5) thin.push(`${mood}/any`);
      if (here.filter((f) => f.when.heraldKnown === true).length < 3) thin.push(`${mood}/herald`);
    }
    expect(Object.keys(MOOD_PULL)).toHaveLength(17);
    expect(thin).toEqual([]);
  });

  it('60 different messages: no reply is one of its last 10, and at least 45 replies are different', () => {
    const all = Object.values(MESSAGES);
    for (let seed = 1; seed <= 5; seed++) {
      const said = talk(Array.from({ length: 60 }, (_, i) => all[(i * 7 + seed) % all.length]!), seed);
      said.forEach((r, i) => expect(said.slice(Math.max(0, i - 10), i).map((x) => x.reply), `seed ${seed}, message ${i}`).not.toContain(r.reply));
      expect(new Set(said.map((r) => r.reply)).size).toBeGreaterThanOrEqual(45);
    }
  });

  it('the same message 30 times: every fitting line is said before one comes back', () => {
    for (const intent of ['greeting', 'unclear', 'rebuke_threat', 'other_gods']) {
      const said = talk(Array.from({ length: 30 }, () => MESSAGES[intent]!), 3).map((r) => r.reply);
      said.forEach((r, i) => expect(said.slice(Math.max(0, i - 6), i), `${intent}, message ${i}`).not.toContain(r));
      expect(new Set(said).size, intent).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('C-MURMUR-R4 §2: its mood moves with what is said to it', () => {
  it('each kind of message pulls it toward one mood, six times in ten; otherwise it keeps its mood', () => {
    for (const [intent, message] of Object.entries(MESSAGES)) {
      const pull = MOOD_PULL[intent as keyof typeof MOOD_PULL];
      const before = MURMUR_STATES.find((m) => m !== pull)!;
      const moods = Array.from({ length: 200 }, (_, i) => murmurChatReply(fragments, { mood: before, creatorMessage: message, rng: Rng.fromSeed(i, 'pull') })!.mood);
      expect(new Set(moods), intent).toEqual(new Set([pull, before]));
      const share = moods.filter((m) => m === pull).length / moods.length;
      expect(share, intent).toBeGreaterThan(0.5);
      expect(share, intent).toBeLessThan(0.7);
    }
  });

  it('the reply is a line written for the mood it ends in, and for that kind of message', () => {
    for (const [intent, message] of Object.entries(MESSAGES)) for (const mood of MURMUR_STATES) {
      const r = murmurChatReply(fragments, { mood, creatorMessage: message, rng: Rng.fromSeed(9, `${intent}${mood}`) })!;
      expect(byText.get(r.reply)!.when, r.reply).toMatchObject({ mood: r.mood, intent });
    }
  });

  it('a varied talk of 40 messages takes it through at least four moods', () => {
    const all = Object.values(MESSAGES);
    expect(new Set(talk(Array.from({ length: 40 }, (_, i) => all[i % all.length]!), 5).map((r) => r.mood)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('C-MURMUR-R4 §3: whispers', () => {
  const target = { name: 'Ash', faith: 30, knowsCreator: true, situation: 'doubt', latestAchievement: 'learned FARMING', unansweredPrayer: 'Please send rain' };

  it('a whisper is whole or not chosen; none is over 30 words', () => {
    expect(fillWhisperSlots('{name}, {prayer}', { ...target, unansweredPrayer: Array.from({ length: 40 }, () => 'rain').join(' ') })).toBeNull();
    const said: string[] = [];
    for (let n = 0; n < 12; n++) {
      const plan = ecoMurmurPlan({ whispersAvailable: 6, people: [target], recentWhispers: said.slice(-30) }, Rng.fromSeed(n, 'plan'), fragments);
      for (const w of plan.whispers) {
        expect(w.text.split(/\s+/).length).toBeLessThanOrEqual(30);
        expect(w.text).toMatch(/[.!?…]$/);
        said.push(w.text);
      }
    }
    // 72 whispers to one person: none is one of the 30 before it while another line for that tactic is left.
    const soon = said.filter((t, i) => said.slice(Math.max(0, i - 30), i).includes(t)).length;
    expect(said.length).toBeGreaterThanOrEqual(60);
    expect(soon).toBe(0);
  });
});

describe('C-MURMUR-R4 §4: the Herald', () => {
  it('a Herald line answers when the news is fresh, and never otherwise', () => {
    for (let seed = 0; seed < 100; seed++) {
      const message = Object.values(MESSAGES)[seed % 17]!;
      const mood = MURMUR_STATES[seed % 5]!;
      const news = murmurChatReply(fragments, { mood, creatorMessage: message, rng: Rng.fromSeed(seed, 'h'), heraldKnown: true })!;
      expect(byText.get(news.reply)!.when.heraldKnown).toBe(true);
      const old = murmurChatReply(fragments, { mood, creatorMessage: message, rng: Rng.fromSeed(seed, 'h'), heraldKnown: false })!;
      expect(byText.get(old.reply)!.when.heraldKnown).toBeUndefined();
    }
  });
});
