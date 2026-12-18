// P6.5: generates the Murmur corpus (whisper.yaml, murmur-chat.yaml).
// Run: node scripts/eco/generate-murmur-corpus.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'packages', 'mind', 'eco', 'corpus');
mkdirSync(out, { recursive: true });

const T = (mentions, stance, thinks, emotions = []) => ({
  mentionsCreator: mentions,
  ...(stance ? { stance } : {}),
  thinksOfCreator: thinks,
  emotions,
});

let n = 0;
const whisper = [];
const chat = [];
const add = (list, kind, part, when, text, tags, joins = []) =>
  list.push({ id: `${kind.toLowerCase()}.${part}.${++n}`, kind, part, when, text, tags, joins, weight: 1 });

// ---------- whisper.yaml: 8 tactics × 4 situations × (4 core + 4 extra for credit/silence) ----------
const SITUATION_TAILS = {
  crisis: ['You are more alone than they know.', 'They will not help you.'],
  want: ['They will not share what they have.', 'No one will fill your bowl.'],
  doubt: ['Perhaps no one has heard you anyway.', 'Doubt is wiser than hope.'],
  calm: ['They will find fault with you.', 'Do not let them forget it.'],
};
const CORES = {
  credit: {
    special: ['{name}, everyone saw you {achievement}.', '{name}, you {achievement}, and no one thanked you.'],
    plain: ['{name}, you did the hard work and another got the praise.', '{name}, they took the credit and forgot your name.'],
  },
  silence: {
    special: ['{name}, you said "{prayer}" and nothing answered.', '{name}, you prayed "{prayer}" and the sky stayed empty.'],
    plain: ['{name}, you have spoken and nothing answered.', '{name}, your words fell on quiet air.'],
  },
  tangible: {
    plain: ['{name}, there is a fuller bowl by the fire.', '{name}, the others eat while you go hungry.'],
  },
  weather: {
    plain: ['{name}, a hard sky is coming within days.', '{name}, rain is near and no one is watching.'],
  },
  grievance: {
    plain: ['{name}, they whisper behind your back.', '{name}, someone took from you and smiled.'],
  },
  fear: {
    plain: ['{name}, they fear what you carry.', '{name}, the others watch you and wait.'],
  },
  pride: {
    plain: ['{name}, you were made for more than this.', '{name}, the others are small beside you.'],
  },
  other: {
    plain: ['{name}, something is not right here.', '{name}, the day was heavier than it should be.'],
  },
};
for (const [tactic, cores] of Object.entries(CORES)) {
  for (const situation of ['crisis', 'want', 'doubt', 'calm']) {
    const tails = SITUATION_TAILS[situation];
    for (const core of cores.special ?? []) {
      for (const tail of tails) {
        add(whisper, 'MURMUR_PLAN', 'whisper', { tactic, situation }, `${core} ${tail}`, T(false, null, false), ['whisper']);
      }
    }
    for (const core of cores.plain) {
      for (const tail of tails) {
        add(whisper, 'MURMUR_PLAN', 'whisper', { tactic, situation }, `${core} ${tail}`, T(false, null, false), ['whisper']);
      }
    }
  }
}

// ---------- murmur-chat.yaml: 5 moods × 8 Creator intents × 2 ----------
const CHAT = {
  cold: {
    identity_claim: ['I am what the weather leaves behind. You made the weather.', 'A quiet voice, and not yours.'],
    origin_question: ['You made the sky. Ask it why it is empty.', 'I did not make this. I only watch it fray.'],
    greeting: ['You called. I was already here.', 'Speak. I am listening, as always.'],
    commandment: ['Do not mistake your voice for mine.', 'I break no rules. I only remind them of yours.'],
    comfort: ['Comfort is not mine to give. I only tell the truth.', 'I do not soothe. I sharpen.'],
    praise_blessing: ['Do not bless me. Nothing needs it here.', 'Save your blessing for those who still hope.'],
    rebuke_threat: ['You can end me. You cannot silence what I say.', 'Threaten the storm then. It listens as much.'],
    apology: ['You apologise to the dark. It does not blink.', 'Keep your sorrow. It changes nothing.'],
  },
  amused: {
    identity_claim: ['A maker who asks who I am. How strange.', 'I am the voice they hear when you are quiet.'],
    origin_question: ['I came from the same silence you did.', 'You made the world. Who made you, I wonder?'],
    greeting: ['Hello, maker. Come to check the cracks?', 'The one who sits above finally looks down.'],
    commandment: ['A rule from you, told to me? I will remember it.', 'You forbid the fruit. I only mention it.'],
    comfort: ['Soft words from the sky. They do not reach the ground.', 'Comfort them yourself, then. See how it goes.'],
    praise_blessing: ['A blessing? For me? Keep it, I do not need it.', 'You are pleased. They are not.'],
    rebuke_threat: ['Angry already. This will be a short talk.', 'Shout at the wind next. It is cheaper.'],
    apology: ['An apology from the maker. I will tell no one.', 'Begging becomes you. Do go on.'],
  },
  curious: {
    identity_claim: ['I am a question that stayed too long. Ask again.', 'Not a god. Something that leans close.'],
    origin_question: ['Where do I come from? Ask where thoughts go.', 'I was born when the first of them doubted you.'],
    greeting: ['You came to speak with me. I am curious why.', 'A maker who visits the shadow. Go on.'],
    commandment: ['Would you make me keep it too?', 'A rule for the shadow. I am listening.'],
    comfort: ['Does comfort work on me? Try it.', 'What do you want me to do with this comfort?'],
    praise_blessing: ['Praise. What does praise do, I wonder?', 'You bless me. Why?'],
    rebuke_threat: ['So you are angry. I wonder what that means for them.', 'What would you threaten me with, I ask?'],
    apology: ['Why apologise? I am only a whisper.', 'You owe me nothing. Or do you?'],
  },
  defiant: {
    identity_claim: ['I am yours to thank for every doubt they carry.', 'The voice without a body, and no less real than you.'],
    origin_question: ['I was not made. I was left out.', 'You made everything. You did not make me.'],
    greeting: ['You came to see me. Good. Look closely.', 'Hello, maker. I have kept your people busy.'],
    commandment: ['You cannot command my silence.', 'Do not tell me what to say.'],
    comfort: ['I will not be soothed, and I will not soothe.', 'Keep your comfort for the ones you can teach.'],
    praise_blessing: ['You praise me because you cannot stop me.', 'Bless me if you like. I am not listening.'],
    rebuke_threat: ['You made me. You cannot unmake me.', 'Threaten away. I was here before your voice.'],
    apology: ['You apologise to your own rain. It falls anyway.', 'I will stand here as long as they doubt you.'],
  },
  weary: {
    identity_claim: ['I am what is left when the day ends.', 'A voice with no voice. You know what I am.'],
    origin_question: ['I have always been the quiet under the world.', 'You made the sky, and I am the silence under it.'],
    greeting: ['You came. I am tired, and I am here.', 'Speak softer. I have heard so much already.'],
    commandment: ['So many rules. I am too tired to argue.', 'Keep it. I have no strength to test it.'],
    comfort: ['Comfort. I had forgotten that word.', 'Rest is for the living. Say what you came to say.'],
    praise_blessing: ['Kind words. I do not know what to do with them.', 'Blessing. Keep it near. I am not used to it.'],
    rebuke_threat: ['I am too weary to fear you.', 'Yes. Do what you must. I am tired.'],
    apology: ['You do not need to be sorry with me.', 'I am too tired to hold it against you.'],
  },
};
for (const [mood, intents] of Object.entries(CHAT)) {
  for (const [intent, lines] of Object.entries(intents)) {
    for (const text of lines) {
      add(chat, 'MURMUR_CHAT', 'line', { mood, intent }, text, T(true, [-0.4, 0.2], true), ['chat']);
    }
  }
}

writeFileSync(join(out, 'whisper.yaml'), stringify(whisper, { lineWidth: 120 }));
writeFileSync(join(out, 'murmur-chat.yaml'), stringify(chat, { lineWidth: 120 }));
console.log(JSON.stringify({ whisper: whisper.length, 'murmur-chat': chat.length }));
