// P5.9: generates the culture corpus files (religion, prophecy, mob, writing,
// naming, retell) from hand-written stems. Run: node scripts/eco/generate-culture-corpus.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'packages', 'mind', 'eco', 'corpus');
mkdirSync(out, { recursive: true });

const GROUPS = ['warm', 'proud', 'anxious', 'steady'];
const STANCES = ['warm', 'neutral', 'cold'];
const T = (mentions, stance, thinks, emotions = []) => ({
  mentionsCreator: mentions,
  ...(stance ? { stance } : {}),
  thinksOfCreator: thinks,
  emotions,
});

const STANCE_TAIL = {
  warm: ['We will get through it together.', 'You are not alone in this.', 'I am glad you said so.'],
  neutral: ['', '', ''],
  cold: ['We should keep to our own work.', 'It does not matter to me.', 'Say what you mean and go.'],
};
const GROUP_TAIL = {
  warm: ['I am glad of the others.', 'We should be together tonight.', 'It is good not to be alone.'],
  proud: ['I know what it means.', 'I will not be surprised again.', 'They will see what I do next.'],
  anxious: ['I do not trust it.', 'I fear what comes after.', 'We should be careful now.'],
  steady: ['It is what it is.', 'We go on.', 'The work is the answer.'],
};

let n = 0;
const frags = { religion: [], prophecy: [], mob: [], writing: [], naming: [], retell: [] };
const add = (file, kind, part, when, text, tags, joins = []) =>
  frags[file].push({
    id: `${file}.${kind.toLowerCase()}.${part}.${++n}`,
    kind,
    part,
    when,
    text,
    tags,
    joins,
    weight: 1,
  });

// ---------- scene topic beats: 7 new culture topics x 3 stances x 6 ----------
const TOPIC = {
  religion: {
    temple: [
      'The temple of stone is nearly finished.',
      'They raised a temple by the {place}.',
      'The temple is quiet in the morning.',
      'I leave my worries at the temple door.',
      'The temple grows stone by stone.',
      'Rain has washed the temple steps.',
    ],
    offering: [
      'I left an offering by the {place}.',
      'My offering was a handful of grain.',
      'The offering stayed where I put it.',
      'They say an offering pleases the god.',
      'I have no offering to give today.',
      'An offering is not a bargain.',
    ],
  },
  prophecy: {
    prophecy: [
      'A prophecy was spoken by the fire.',
      'The prophecy says the rain will come.',
      'I do not know if the prophecy is true.',
      'Who can say what a prophecy means?',
      'The prophecy hangs over the {place}.',
      'We wait on the prophecy, and wait.',
    ],
  },
  mob: {
    mob: [
      'A mob gathered by the {place} with stones.',
      'The mob was angry and loud.',
      'I stayed well away from the mob.',
      'Stones flew and the mob shouted.',
      'The mob went looking for someone.',
      'A mob is a fire that spreads.',
    ],
    defence: [
      'One defender stood before the mob.',
      'The defender spoke and the crowd stopped.',
      'Who will defend us if not each other?',
      'They defended the weakest among us.',
      'The defender did not raise a hand.',
      'We need no defender if we are just.',
    ],
  },
  writing: {
    inscription: [
      'The inscription by the {place} says what was told.',
      'I traced the inscription with my finger.',
      'An inscription keeps words longer than memory.',
      'They cut an inscription in the standing stone.',
      'The inscription is the same each time you read it.',
      'A stele bears an inscription for the children.',
    ],
  },
};
for (const [file, topics] of Object.entries(TOPIC)) {
  for (const [topic, lines] of Object.entries(topics)) {
    for (const stance of STANCES) {
      for (let i = 0; i < 6; i++) {
        const tail = STANCE_TAIL[stance][i % 3];
        const text = tail ? `${lines[i]} ${tail}` : lines[i];
        add(file, 'CONVERSE_SCENE', 'beat', { topic, stanceBand: stance }, `${text} #softener#`, T(false, null, false));
      }
    }
    for (let i = 0; i < 2; i++) {
      add(
        file,
        'CONVERSE_SCENE',
        'memory',
        { topic },
        i === 0 ? 'Talked with {other} about the day.' : 'Heard more of what the others say.',
        T(false, null, false),
        ['memory'],
      );
    }
  }
}

// ---------- REACT memories: temple, offering, defence, inscription (4 groups x 3) ----------
const REACT_STEMS = {
  religion: {
    temple: ['A temple of stone stands among us now.', 'The temple was raised by many hands today.', 'We have a temple, and the god has a house.'],
    offering: ['An offering was left before the idol.', 'Someone gave their best grain as an offering.', 'The offering lay untouched till dusk.'],
  },
  mob: {
    defence: ['One of us defended the hunted today.', 'A defender stood between the mob and its target.', 'The crowd stopped when a defender stepped in.'],
  },
  writing: {
    inscription: ['A stele was raised with marks on it.', 'They cut the story into a tablet today.', 'An inscription now keeps the words we spoke.'],
  },
};
for (const [file, classes] of Object.entries(REACT_STEMS)) {
  for (const [cls, stems] of Object.entries(classes)) {
    for (const group of GROUPS) {
      for (let i = 0; i < 3; i++) {
        add(file, 'REACT', 'memory', { eventClass: cls, profileGroup: group }, `${stems[i]} ${GROUP_TAIL[group][i]}`, T(false, null, false), [cls]);
      }
    }
    for (let i = 0; i < 3; i++) {
      add(file, 'REACT', 'line', { eventClass: cls }, stems[i], T(false, null, false));
    }
  }
}

// ---------- extra REACT lines for prophecy and mob (the classes already have memories) ----------
for (const [cls, stems] of Object.entries({
  prophecy: ['A prophecy was spoken by the fire.', 'The words said the rain would come.', 'We wait to see if the claim is true.'],
})) {
  for (let i = 0; i < 3; i++) add('prophecy', 'REACT', 'line', { eventClass: cls }, stems[i], T(true, [-0.2, 0.6], true, ['doubt']));
}
for (const [cls, stems] of Object.entries({
  mob: ['A crowd went to the {place} with stones.', 'People cried for their own blood.', 'A crowd formed and I stood at its edge.'],
})) {
  for (let i = 0; i < 3; i++) add('mob', 'REACT', 'line', { eventClass: cls }, stems[i], T(false, null, false));
}

// ---------- DECIDE lines for mobs: incitement names the target, defence names the defender ----------
const JOIN_LINES = [
  'We go to {other}.',
  'It is {other} we want.',
  'Come, {other} will answer for it.',
  'Stand with me against {other}.',
  'The one who wronged us is {other}.',
  'We will find {other} by the fire.',
];
const DEFEND_LINES = [
  'That is {other} who stands against us.',
  'Hold, {other} has stepped in.',
  'So {other} defends them.',
  'We do not fight {other}.',
  'If {other} says so, I hold.',
  'This is {other}, and I will not strike.',
];
for (const text of JOIN_LINES) add('mob', 'DECIDE', 'line', { decision: 'join_mob' }, text, T(false, null, false));
for (const text of DEFEND_LINES) add('mob', 'DECIDE', 'line', { decision: 'defend_mob' }, text, T(false, null, false));

// ---------- NAME glosses per name kind ----------
const NAMING = {
  people: ['the people of the river bend', 'those who keep the old words', 'the people of the open meadow'],
  settlement: ['the camp by the reeds', 'the place where the fire was lit', 'a home by the water'],
  idol: ['a god of the river stone', 'a god carved by our hands', 'a name heard in the wood'],
  child: ['the small one of the house', 'the late-born of the family', 'the child of the morning'],
};
for (const [nameKind, glosses] of Object.entries(NAMING)) {
  for (const text of glosses) add('naming', 'NAME', 'line', { nameKind }, text, T(false, null, false));
}

// ---------- RETELL swap pairs: both sides are STOPWORDS (C-STORY) ----------
const SWAPS = [
  ['the', 'a'], ['a', 'the'], ['and', 'then'], ['but', 'and'], ['this', 'that'], ['these', 'those'],
  ['here', 'there'], ['will', 'shall'], ['would', 'could'], ['can', 'could'], ['so', 'very'], ['no', 'not'],
];
for (const [from, to] of SWAPS) add('retell', 'RETELL', 'line', { from, to }, `${from} / ${to}`, T(false, null, false), ['paraphrase']);

for (const [file, list] of Object.entries(frags)) {
  writeFileSync(join(out, `${file}.yaml`), stringify(list, { lineWidth: 120 }));
}
const counts = Object.fromEntries(Object.entries(frags).map(([k, v]) => [k, v.length]));
console.log(JSON.stringify(counts), 'total', Object.values(counts).reduce((s, v) => s + v, 0));
