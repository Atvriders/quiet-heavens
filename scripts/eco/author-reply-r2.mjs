#!/usr/bin/env node
// Round-2 REPLY corpus authoring (P9.3): rewrite all 408 openers as whole,
// natural sentences over the real 12 profiles × 17 intents; remap follow-ups to
// real profiles; add written echo, grounding, thought, memory and conception
// fragments so the composer has no literal sentences.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';

const file = 'packages/mind/eco/corpus/reply.yaml';
const old = parse(readFileSync(file, 'utf8'));
const oldOpeners = old.filter((f) => f.part === 'opener');
const nonOpeners = old.filter((f) => f.part !== 'opener' && !['echo', 'ground', 'thought', 'memory', 'insight'].includes(String(f.part)));

const PROFILES = ['curious', 'curious_proud', 'gentle', 'gentle_anxious', 'proud', 'proud_brave', 'anxious', 'sociable', 'diligent', 'brave', 'quiet', 'balanced'];
const INTENTS = [
  'identity_claim', 'origin_question', 'greeting', 'command', 'commandment', 'comfort',
  'praise_blessing', 'rebuke_threat', 'revelation', 'prophecy', 'ask_prayer_or_tell_others',
  'life_question', 'other_gods', 'apology', 'test_of_faith', 'small_talk', 'unclear',
];

const leads = {
  curious: [
    'I lean in to hear you clearly.', 'My thoughts wake at your words.',
    'Tell me more when you can.', 'I am listening closely now.',
  ],
  curious_proud: [
    'I had a feeling you would speak.', 'My own mind is turning too.',
    'I weigh every word you say.', 'I have questions of my own.',
  ],
  gentle: [
    'I hear you with a soft heart.', 'Your words land gently here.',
    'I want to answer you kindly.', 'I take your meaning to heart.',
  ],
  gentle_anxious: [
    'Your voice stirs a quiet worry.', 'I hope your words bring peace.',
    'I listen with a careful heart.', 'My hands are steady as I listen.',
  ],
  proud: [
    'I stand tall and answer you.', 'My own name is my own.',
    'I hold my ground before you.', 'I have my pride to keep.',
  ],
  proud_brave: [
    'I will not flinch from your word.', 'My feet are set on the path.',
    'I face you without fear.', 'I answer with a steady voice.',
  ],
  anxious: [
    'My heart beats faster at your voice.', 'I wonder what your words will bring.',
    'I hold my breath and listen.', 'I fear what may come next.',
  ],
  sociable: [
    'I am glad you came to speak.', 'Sit with me and talk awhile.',
    'I always have time for you.', 'Let us share a word together.',
  ],
  diligent: [
    'I have work waiting at my hands.', 'I keep my mind on the task.',
    'I measure what you ask of me.', 'I will see that it is done.',
  ],
  brave: [
    'I rise to meet your voice.', 'I am ready for what comes.',
    'I stand firm on the earth.', 'I will walk where I must.',
  ],
  quiet: [
    'I keep still and listen.', 'I answer only when I must.',
    'I think before I speak.', 'I hold my words close.',
  ],
  balanced: [
    'I weigh your words with care.', 'I see more than one side.',
    'Let us reason this through.', 'I keep to the middle path.',
  ],
};

const endings = {
  identity_claim: [
    'You say you are the maker.', 'You claim the voice of the maker.',
    'You tell me you shaped the sky.', 'You say you made the river.',
    'You call yourself the ground below.', 'You say you are the hidden light.',
    'You claim the breath of the world.', 'You say your hand made us.',
  ],
  origin_question: [
    'You ask who made the river.', 'You wonder where we came from.',
    'You ask why the sky stands.', 'You want to know our origin.',
    'You question how the world began.', 'You ask who shaped the stone.',
    'You wonder what lies beyond.', 'You ask where the path leads.',
  ],
  greeting: [
    'You greet me at the door.', 'You come with morning words.',
    'You call my name softly.', 'You find me at the well.',
    'You start the day beside me.', 'You speak before the fire wakes.',
    'You arrive with open hands.', 'You offer a quiet welcome.',
  ],
  command: [
    'You send me toward the fields.', 'You point me to the water.',
    'You tell me to gather wood.', 'You order me to build.',
    'You bid me walk the path.', 'You ask me to carry grain.',
    'You direct my hands today.', 'You set my feet in motion.',
  ],
  commandment: [
    'You set a law before me.', 'You forbid the taking of life.',
    'You command mercy for the stranger.', 'You name a rule for us.',
    'You bind my hands with words.', 'You lay a weight on me.',
    'You write a law in stone.', 'You tell us what is right.',
  ],
  comfort: [
    'You tell me not to fear.', 'You say the pain will pass.',
    'You hold my worry softly.', 'You promise rain after drought.',
    'You tell me I am not alone.', 'You soothe the ache within.',
    'You say the night will end.', 'You wrap my fear in calm.',
  ],
  praise_blessing: [
    'You say my hands were good.', 'You bless the grain I brought.',
    'You praise the work I did.', 'You call my effort worthy.',
    'You say I did well today.', 'You bless my house and fire.',
    'You lift my name with praise.', 'You tell me I have done enough.',
  ],
  rebuke_threat: [
    'You warn me of the storm.', 'You say the flood will come.',
    'You rebuke my stubborn ways.', 'You threaten the village with ruin.',
    'You say I have failed you.', 'You speak a harsh warning.',
    'You promise punishment for this.', 'You tell me to turn or fall.',
  ],
  revelation: [
    'You show me what was hidden.', 'You tell me a secret truth.',
    'You lift the veil from my eyes.', 'You speak of a buried thing.',
    'You reveal what none knew.', 'You show me a forgotten path.',
    'You name the unseen mark.', 'You tell me what waits below.',
  ],
  prophecy: [
    'You speak of rain before morning.', 'You say the river will rise.',
    'You foretell a coming wind.', 'You name the day of rain.',
    'You say the sky will turn.', 'You promise a mild season.',
    'You speak of what will be.', 'You say the storm will break.',
  ],
  ask_prayer_or_tell_others: [
    'You ask me to pray tonight.', 'You tell me to spread the word.',
    'You ask for a spoken prayer.', 'You send me to tell others.',
    'You ask me to remember you.', 'You tell me to call your name.',
    'You request prayers from my lips.', 'You ask me to speak your message.',
  ],
  life_question: [
    'You ask about my daily bread.', 'You ask how my family fares.',
    'You ask about my health.', 'You ask how I spend my days.',
    'You ask about my work today.', 'You ask what I need most.',
    'You ask about my children.', 'You ask how my heart rests.',
  ],
  other_gods: [
    'You speak of another god.', 'You name a carved spirit.',
    'You warn of a rival power.', 'You say that idol is false.',
    'You speak of other shrines.', 'You call another name divine.',
    'You mention a foreign god.', 'You speak of a stone god.',
  ],
  apology: [
    'You say the hard word softly.', 'You offer an apology to me.',
    'You admit the wrong you did.', 'You ask me to forgive.',
    'You say you are sorry.', 'You own the mistake today.',
    'You speak with regretful care.', 'You ask for my pardon.',
  ],
  test_of_faith: [
    'You set a trial in my path.', 'You put my trust to proof.',
    'You ask if I will follow.', 'You test the strength of my word.',
    'You lay a choice before me.', 'You ask what I believe.',
    'You set a trial of hands.', 'You weigh the worth of my faith.',
  ],
  small_talk: [
    'You talk about the weather.', 'You mention how the season turns.',
    'You ask if the day is mild.', 'You chat about the morning.',
    'You speak of ordinary things.', 'You mention the sky today.',
    'You share a light topic.', 'You ask how things go.',
  ],
  unclear: [
    'Your words come strange and low.', 'Your meaning slips past me.',
    'Your voice sounds far away.', 'I cannot read your intent.',
    'Your words are hard to hold.', 'I hear only half your meaning.',
    'Your speech is wrapped in mist.', 'Your message stays unclear.',
  ],
};

const oldTags = new Map();
for (const f of oldOpeners) {
  const intent = String(f.when.intent);
  if (!oldTags.has(intent)) oldTags.set(intent, f.tags);
}

const openers = [];
for (const [ti, intent] of INTENTS.entries()) {
  const tags = oldTags.get(intent) ?? { mentionsCreator: true, stance: [0, 0.3], thinksOfCreator: true, emotions: [] };
  for (const [pi, profile] of PROFILES.entries()) {
    for (let k = 0; k < 2; k++) {
      const lead = leads[profile][(ti + k) % leads[profile].length];
      const ending = endings[intent][(pi * 2 + k) % endings[intent].length];
      openers.push({
        id: `reply.${intent}.opener.${pi * 2 + k}`,
        kind: 'REPLY',
        part: 'opener',
        when: { intent, profile },
        text: `${lead} ${ending}`,
        tags: { ...tags },
        joins: [],
        weight: 1,
        added: 'r2',
      });
    }
  }
}

// No 4-word ending may be shared by more than 3 openers.
const endingCount = new Map();
for (const f of openers) {
  const ending = f.text.trim().split(/\s+/).slice(-4).join(' ');
  endingCount.set(ending, (endingCount.get(ending) ?? 0) + 1);
}
const shared = [...endingCount.entries()].filter(([, n]) => n > 3);
if (shared.length) throw new Error(`shared 4-word endings: ${JSON.stringify(shared.slice(0, 10))}`);
const texts = new Set(openers.map((f) => f.text));
if (texts.size !== openers.length) throw new Error('duplicate opener text');

const oldToNewProfile = {
  curious: 'curious', curious_proud: 'curious_proud', warm_steady: 'gentle',
  warm_anxious: 'gentle_anxious', proud: 'proud', proud_cold: 'proud_brave',
  anxious: 'anxious', anxious_warm: 'sociable', steady: 'diligent',
  steady_cold: 'brave', cold: 'quiet', cold_curious: 'balanced',
};
const followups = nonOpeners
  .filter((f) => f.part === 'followup')
  .map((f) => ({
    ...f,
    when: { ...f.when, profile: oldToNewProfile[String(f.when.profile)] ?? f.when.profile },
    text: f.text
      .replace(/^Tell me again tomorrow\./, 'Tell me more tomorrow.')
      .replace(/^Say it again, softly\./, 'Say it more plainly, softly.'),
  }));
if (followups.some((f) => !PROFILES.includes(String(f.when.profile)))) throw new Error('followup profile remap failed');
const rest = nonOpeners.filter((f) => f.part !== 'followup');

const tags = { mentionsCreator: true, thinksOfCreator: true, emotions: [] };
function replyFragment(id, part, text, when = {}, extraTags = tags) {
  return {
    id, kind: 'REPLY', part, when, text,
    tags: { ...extraTags },
    joins: [], weight: 1, added: 'r2',
  };
}

const echoes = [
  'You speak of {entities}.', 'I have heard of {entities}.', 'You named {entities} to me.',
  'I will remember {entities}.', 'The words {entities} stay with me.', 'You brought up {entities} today.',
  'I will keep {entities} in mind.', 'My thoughts turn to {entities}.', 'You talked about {entities}.',
  'The people know {entities}.', 'I heard {entities} in your voice.', 'You pointed me toward {entities}.',
  'I see {entities} in my mind.', 'You spoke plainly of {entities}.',
].map((text, i) => replyFragment(`reply.echo.${i + 1}`, 'echo', text, {}));

const grounds = [
  ['place', 'I stand in the {place}.'], ['place', 'I walk toward the {place}.'],
  ['place', 'I think of the {place} today.'], ['place', 'The path leads to the {place}.'],
  ['need', 'I feel {need} today.'], ['need', 'My body knows {need}.'],
  ['need', 'I carry {need} with me.'], ['need', 'I am mindful of {need}.'],
  ['event', 'I still recall {event}'], ['event', 'Today I think of {event}'],
  ['event', 'The day holds this: {event}'], ['event', 'I cannot forget {event}'],
  ['creator_noun', 'I think of the {creator_noun}.'], ['creator_noun', 'Your words name the {creator_noun}.'],
  ['creator_noun', 'I see the {creator_noun} before me.'], ['creator_noun', 'You speak of the {creator_noun}.'],
  ['other', 'I will look for {other}.'], ['other', 'I remember {other} today.'],
  ['other', 'My thoughts go to {other}.'], ['other', 'I saved a place for {other}.'],
  ['landmark', 'I will walk to {landmark}.'], ['landmark', 'I think of {landmark} now.'],
  ['landmark', 'The path runs by {landmark}.'], ['landmark', 'I remember {landmark} well.'],
  ['child', 'I think of {child} today.'], ['child', 'My heart turns to {child}.'],
  ['child', 'I will watch over {child}.'], ['child', 'I keep {child} in my thoughts.'],
  ['partner', 'I think of {partner} today.'], ['partner', 'I will speak with {partner}.'],
  ['partner', 'My heart turns to {partner}.'], ['partner', 'I keep {partner} close.'],
].map(([, text], i) => replyFragment(`reply.ground.${i + 1}`, 'ground', text, {}));

const thoughts = [
  'I will carry these words with me.', 'The voice has spoken to me.',
  'I need a moment to take it in.', 'This answer will stay with me.',
  'I have much to think about now.', 'I should tell the others of this.',
].map((text, i) => replyFragment(`reply.thought.${i + 1}`, 'thought', text, {}));

const memories = [
  'The voice answered me today.', 'I heard the voice speak to me.',
  'The voice spoke and I replied.', 'I gave my answer to the voice.',
  'The voice asked and I listened.', 'I will remember what the voice said.',
].map((text, i) => replyFragment(`reply.memory.${i + 1}`, 'memory', text, {}));

const insights = [
  { faithBand: 'unknowing', text: 'I have not heard it.' },
  { faithBand: 'unknowing', text: 'Something spoke, but I do not know it.' },
  { faithBand: 'doubting', text: 'I am not sure anyone is there.' },
  { faithBand: 'doubting', text: 'I doubt the voice is near.' },
  { faithBand: 'low', text: 'Something may be there above the sky.' },
  { faithBand: 'low', text: 'The voice may be real, but far off.' },
  { faithBand: 'mid', text: 'The voice is real, and it watches us.' },
  { faithBand: 'mid', text: 'The voice is near enough to hear.' },
  { faithBand: 'high', text: 'The voice made the river and the sky.' },
  { faithBand: 'high', text: 'The voice is with us and made us.' },
].map((x, i) => replyFragment(`reply.insight.${i + 1}`, 'insight', x.text, { faithBand: x.faithBand }));

// Keep core first, then new openers, then follow-ups and additive parts.
const cores = rest.filter((f) => f.part === 'core');
const others = rest.filter((f) => f.part !== 'core');
const out = [...cores, ...openers, ...followups, ...others, ...echoes, ...grounds, ...thoughts, ...memories, ...insights];
const ids = new Set();
for (const f of out) {
  if (ids.has(f.id)) throw new Error(`duplicate id ${f.id}`);
  ids.add(f.id);
}
writeFileSync(file, stringify(out, { lineWidth: 120 }));
console.log(JSON.stringify({ total: out.length, openers: openers.length, followups: followups.length, echoes: echoes.length, grounds: grounds.length }));
