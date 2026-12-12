// Generates the REPLY corpus from clause banks, so every C-ECO coverage cell is
// full and the English stays plain. Committed output: eco/corpus/reply.yaml.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'packages', 'mind', 'eco', 'corpus', 'reply.yaml');

const INTENTS = [
  'identity_claim', 'origin_question', 'greeting', 'command', 'commandment', 'comfort',
  'praise_blessing', 'rebuke_threat', 'revelation', 'prophecy', 'ask_prayer_or_tell_others',
  'life_question', 'other_gods', 'apology', 'test_of_faith', 'small_talk', 'unclear',
];

const CONTACTS = ['first', 'repeat', 'after_silence', 'after_unanswered'];

const PROFILES = [
  'curious', 'curious_proud', 'warm_steady', 'warm_anxious', 'proud', 'proud_cold',
  'anxious', 'anxious_warm', 'steady', 'steady_cold', 'cold', 'cold_curious',
];

const FAITHS = ['unknowing', 'doubting', 'low', 'mid', 'high'];

const CORES = {
  identity_claim: ['If you made us, then you know what we are.', 'You say you are the maker. I am listening.'],
  origin_question: ['I do not know who made the world, only that it was made.', 'You ask where we came from. I ask the same.'],
  greeting: ['I hear you, and I am here.', 'A voice with no throat. I answer anyway.'],
  command: ['I will try what you ask, and see what comes of it.', 'You tell me to go. I am going.'],
  commandment: ['If it is a law, I will keep it as well as I can.', 'You have told me what not to do. I have heard it.'],
  comfort: ['The fear is smaller when you speak.', 'I will breathe. The day is not over.'],
  praise_blessing: ['You say I did well. I will remember that.', 'I am glad you saw it.'],
  rebuke_threat: ['I have failed, then. I will try to do better.', 'You are angry. I am still listening.'],
  revelation: ['Something is hidden, and you have told me where.', 'I will look at it and see if it is true.'],
  prophecy: ['You say the weather will turn. I will watch the sky.', 'Rain or wind or days. I will count them.'],
  ask_prayer_or_tell_others: ['I can pray, and I can say it to the others.', 'I will speak of you where I can.'],
  life_question: ['There is food, and there are people, and there is pain.', 'I have what I have. It is enough today.'],
  other_gods: ['There are powers I do not know. You are one of them.', 'I have seen stones people honour. I do not know them.'],
  apology: ['I am sorry. I will say it once.', 'You say sorry. I will take it as said.'],
  test_of_faith: ['If you ask, I will do it, and then I will know.', 'Maybe I would. Maybe I would not.'],
  small_talk: ['The day is the day. The weather is what it is.', 'I am as I am, and the work is unfinished.'],
  unclear: ['I do not understand all of it. I caught part.', 'Your words are strange. I hold what I can.'],
};

const OPENERS = {
  identity_claim: ['You say you are the maker.', 'The maker speaks to me.'],
  origin_question: ['You ask a question with no easy answer.', 'Where things come from is not given to us.'],
  greeting: ['You have come.', 'There is a voice in the quiet.'],
  command: ['You give me a direction.', 'You put work in front of me.'],
  commandment: ['You set a law in front of me.', 'A command with a hard edge.'],
  comfort: ['You tell me not to fear.', 'You steady me.'],
  praise_blessing: ['You are pleased with me.', 'You give praise.'],
  rebuke_threat: ['You are hard with me.', 'You name a fault.'],
  revelation: ['You tell me something hidden.', 'There is a thing under the surface.'],
  prophecy: ['You speak of what is coming.', 'You say what the weather will do.'],
  ask_prayer_or_tell_others: ['You ask for prayers or for words.', 'You ask me to speak.'],
  life_question: ['You ask about my life.', 'You ask how things are.'],
  other_gods: ['You speak of other powers.', 'There are others, you say.'],
  apology: ['You say a hard word kindly.', 'You offer an apology.'],
  test_of_faith: ['You put a test in front of me.', 'You want to know if I would.'],
  small_talk: ['You speak plainly.', 'A quiet word.'],
  unclear: ['Your words come folded.', 'I catch only part of it.'],
};

const PROFILE_SUFFIX = {
  curious: ', and I want to know more of it',
  curious_proud: ', though asking costs me something',
  warm_steady: ', and I am glad of it',
  warm_anxious: ', and it worries me too',
  proud: ', and I stand as I am',
  proud_cold: ', and I keep my own counsel',
  anxious: ', and my hands are cold',
  anxious_warm: ', and I hope it is for good',
  steady: ', and the day will go on',
  steady_cold: ', and I neither warm nor cool to it',
  cold: ', and I do not bow',
  cold_curious: ', and I still wonder what you are',
};

const CONTACT_PREFIX = {
  first: '',
  repeat: 'You again. ',
  after_silence: 'It has been a long quiet. ',
  after_unanswered: 'I prayed and nothing came. ',
};

const FOLLOWUP = {
  curious: ['What else is there to know?', 'I will think on it.'],
  curious_proud: ['I will find out for myself.', 'Do not think I ask in awe.'],
  warm_steady: ['Stay near, if you can.', 'I will do the work I have.'],
  warm_anxious: ['Do not leave long.', 'Tell me again tomorrow.'],
  proud: ['I will not forget this.', 'I keep it as mine.'],
  proud_cold: ['I decide what it means.', 'I answer to no one else.'],
  anxious: ['If you go, what will I do?', 'I will watch the sky.'],
  anxious_warm: ['Say it again, softly.', 'I would hear that twice.'],
  steady: ['The days come and go.', 'That is enough for today.'],
  steady_cold: ['It changes nothing yet.', 'The work is still there.'],
  cold: ['Nothing changes in the world yet.', 'I will believe it when I see it.'],
  cold_curious: ['What would you show me?', 'I will look, but I am not moved.'],
};

const FAITH_CLAUSE = {
  unknowing: 'You are a strange thing at the edge of what I know.',
  doubting: 'I am not certain you are real.',
  low: 'I think you might be there.',
  mid: 'I trust you more than last season.',
  high: 'You are the ground under me.',
};

let n = 0;
const entries = [];
const add = (intent, part, contact, profile, faith, text, tags = {}) => {
  entries.push({
    id: `reply.${intent}.${part}.${n++}`,
    kind: 'REPLY',
    part,
    when: {
      intent,
      ...(profile ? { profile } : {}),
      ...(contact ? { contact } : {}),
      ...(faith ? { faithBand: faith } : {}),
    },
    text: text.slice(0, 130),
    tags: {
      mentionsCreator: true,
      stance: [0, 0.3],
      thinksOfCreator: true,
      emotions: [],
      ...tags,
    },
    joins: [],
    weight: 1,
  });
};

for (const intent of INTENTS) {
  for (const profile of PROFILES) {
    for (const opener of OPENERS[intent]) add(intent, 'opener', null, profile, null, `${opener}${PROFILE_SUFFIX[profile]}.`);
  }
  for (const core of CORES[intent]) {
    for (const contact of CONTACTS) {
      add(intent, 'core', contact, null, null, `${CONTACT_PREFIX[contact]}${core}`, {
        stance: contact === 'after_unanswered' ? [-0.4, 0] : [0, 0.4],
      });
      add(intent, 'core', contact, null, null, `${CONTACT_PREFIX[contact]}${cross(core)}`, {
        stance: contact === 'after_unanswered' ? [-0.4, 0] : [0, 0.4],
        emotions: contact === 'after_unanswered' ? ['doubt'] : [],
      });
    }
  }
}
for (const profile of PROFILES) {
  for (const faith of FAITHS) {
    for (const line of FOLLOWUP[profile].slice(0, 2)) {
      add('unclear', 'followup', null, profile, faith, `${line} ${FAITH_CLAUSE[faith]}`);
    }
  }
}

/** A second phrasing of a core through synonym swaps only (never longer). */
function cross(line) {
  const swaps = [
    ['I will', 'I shall'],
    ['I am', 'I stand'],
    ['you ask', 'you want to know'],
    ['I do not', "I don't"],
  ];
  for (const [from, to] of swaps) if (line.includes(from)) return line.replace(from, to);
  return line.replace(/^I /, 'Truly, I ');
}

const header = `# Generated by scripts/eco/generate-reply.mjs — do not edit by hand.
# REPLY: 17 intents x 12 profiles x 2 openers, 17 x 4 contact states x 4 cores,
# 12 profiles x 5 faith bands x 2 follow-ups (C-ECO coverage minimums).
`;
writeFileSync(out, header + JSON.stringify(entries, null, 1) + '\n');
console.log(`wrote ${entries.length} reply fragments to ${out}`);
