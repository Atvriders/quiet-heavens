// Generates the Eco corpus YAML from hand-written stem families.
// The YAML in packages/mind/eco/corpus is the committed source of truth;
// this script exists so the families can be re-expanded deterministically.
// Run: node scripts/eco/generate-corpus.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'packages', 'mind', 'eco', 'corpus');
mkdirSync(out, { recursive: true });

const PROFILES = ['curious', 'curious_proud', 'gentle', 'gentle_anxious', 'proud', 'proud_brave', 'anxious', 'sociable', 'diligent', 'brave', 'quiet', 'balanced'];
const GROUPS = ['warm', 'proud', 'anxious', 'steady'];
const MOODS = ['happy', 'steady', 'low', 'wretched'];
const FAITHS = ['unknowing', 'doubting', 'low', 'mid', 'high'];
const NEEDS = ['hungry', 'thirsty', 'tired', 'cold', 'lonely', 'afraid'];
const ERAS = ['foraging', 'settled', 'farming', 'writing'];
const RELS = ['partner', 'parent', 'child', 'sibling', 'friend', 'rival', 'stranger', 'other_people'];
const TOPICS = ['shared_need', 'food', 'weather', 'season', 'place', 'recent_event', 'voice', 'child', 'work', 'story', 'idol', 'messenger', 'grief', 'gossip'];

let n = 0;
const frags = { plan: [], react: [], scene: [], reflect: [], decide: [] };
const T = (mentions, stance, thinks, emotions = [], signature = 0) => ({ mentionsCreator: mentions, ...(stance ? { stance } : {}), thinksOfCreator: thinks, emotions, ...(signature ? { signature } : {}) });
const add = (file, kind, part, when, text, tags, joins = []) =>
  frags[file].push({ id: `${file}.${kind.toLowerCase()}.${part}.${++n}`, kind, part, when, text, tags, joins, weight: 1 });

// ---------- SCENE openers: 8 relationships × 4 moods × 3 ----------
const REL_LINES = {
  partner: ['You are here, {other}.', '{other}, sit with me a while.', 'I looked for you, {other}.'],
  parent: ['{other}, you are up early.', 'Come here, {other}.', 'You look tired, {other}.'],
  child: ['{other}, stay near me.', 'What did you see today, {other}?', 'You are quiet, {other}.'],
  sibling: ['You again, {other}.', '{other}, help me with this.', 'Remember when we were small, {other}?'],
  friend: ['Good to see you, {other}.', '{other}, the day is long.', 'Walk with me, {other}.'],
  rival: ['So you came, {other}.', 'I see you, {other}.', 'You again, {other}.'],
  stranger: ['I do not know your face, {other}.', 'Who are you, {other}?', 'You are far from home, {other}.'],
  other_people: ['Your words are strange, {other}.', 'You come from beyond the river, {other}.', 'I do not know your people, {other}.'],
};
const MOOD_TAIL = {
  happy: ['The day is good.', 'The sun is kind today.', 'I am glad of this hour.'],
  steady: ['The day is what it is.', 'We have work to do.', 'It is quiet today.'],
  low: ['The day sits heavy on me.', 'I am tired to the bone.', 'Nothing feels easy today.'],
  wretched: ['I am weary, {other}.', 'My heart is low.', 'I cannot carry much today.'],
};
for (const rel of RELS) for (const mood of MOODS) for (let i = 0; i < 3; i++) {
  add('scene', 'CONVERSE_SCENE', 'opener', { relationship: rel, mood }, `${REL_LINES[rel][i]} ${MOOD_TAIL[mood][i]} #softener#`, T(false, null, false));
}

// ---------- SCENE beats: 14 topics × 3 stances × 6 ----------
const TOPIC_CORE = {
  shared_need: { slots: '{need}', lines: ['I am {need} today.', 'The {need} does not leave me.', 'My body says {need}.', '{need}, and nothing else.', 'I have been {need} since dawn.', '{need} sits in me like a stone.'] },
  food: { lines: ['The {place} gave little food.', 'We found grain by the {place}.', 'Food is thin this {season}.', 'The berries are gone from the {place}.', 'There is meat drying near the fire.', 'We should keep some food for {other}.'] },
  weather: { lines: ['The sky means {weather} today.', '{weather} is coming, I feel it.', 'This {weather} will not last.', 'The {weather} is heavy over the {place}.', 'My bones know the {weather}.', 'We should shelter before the {weather}.'] },
  season: { lines: ['{season} makes us work harder.', 'I remember another {season} like this.', 'The {season} turns, and we turn with it.', 'In {season} the river gives more.', '{season} is kind to the {place}.', 'This {season} will be long.'] },
  place: { lines: ['The {place} is quiet today.', 'I walked to the {place} this morning.', 'The {place} smells of rain.', 'Something moved by the {place}.', 'The {place} is good for gathering.', 'I know every stone of the {place}.'] },
  recent_event: { lines: ['{event}, and nobody speaks of it.', 'I keep thinking of {event}.', '{event} changed the day for me.', 'Did you hear of {event}?', 'Since {event} I sleep badly.', '{event} is still with me.'] },
  voice: { lines: ['Did {voice_name} speak to you too?', 'I heard {voice_name} in the quiet.', 'I think {voice_name} watches us.', '{voice_name} has been silent for days.', 'The others say {voice_name} is nothing.', 'When {voice_name} speaks, my skin knows it.'], tags: T(true, [-0.3, 0.7], true, ['awe', 'doubt']) },
  child: { lines: ['{child} grows fast.', '{child} asked me about {voice_name} today.', 'Have you seen {child}?', '{child} is with the others by the {place}.', '{child} will be tall, I think.', 'I fear for {child} in this {weather}.'] },
  work: { lines: ['The work by the {place} is not done.', 'My hands are raw from the {place}.', 'We need more hands at the {place}.', 'The work goes slowly this {season}.', 'I built a shelter near the {place}.', 'There is work enough for everyone.'] },
  story: { lines: ['Tell me again of {event}.', 'The story of {event} is growing.', 'I heard a new telling of {event}.', 'The words of {event} change each time.', 'They sing of {event} at night.', 'Every telling of {event} is a little different.'] },
  idol: { lines: ['I saw a carved stone by the {place}.', 'Someone made a figure near {landmark}.', 'The figure by the {place} has a strange face.', 'They leave gifts at the {place}.', 'The figure does not answer, but I feel it.', 'My hands want to carve a shape of my own.'], tags: T(false, [0, 0.4], true, ['awe']) },
  messenger: { lines: ['They say {voice_name} speaks to one of us.', 'A messenger is walking between the {place} and the sea.', 'The messenger says the voice chose them.', 'Some believe the messenger. Some do not.', 'If {voice_name} speaks, why through them?', 'I will wait and see what the messenger does.'], tags: T(true, [-0.2, 0.6], true, ['doubt']) },
  grief: { lines: ['{other}, I still think of them.', 'The {place} is emptier now.', 'I wake and forget, for a moment.', 'The dead do not answer, {other}.', 'We should speak of them, not bury the memory.', 'Since the death, the {place} feels different.'], tags: T(false, null, false, ['grief']) },
  gossip: { lines: ['Do you trust that one, {other}?', 'They say one of us takes more than their share.', '{other}, did you see who left the {place} last night?', 'There is talk of a quarrel by the {place}.', 'Some say the stranger stole from the {place}.', 'I would not repeat what I heard.'], tags: T(false, null, false, ['doubt']) },
};
const STANCE_TAIL = {
  warm: ['We will get through it together.', 'You are not alone in this.', 'I am glad you said so.'],
  neutral: [],
  cold: ['We should keep to our own work.', 'It does not matter to me.', 'Say what you mean and go.'],
};
for (const topic of TOPICS) for (const stance of ['warm', 'neutral', 'cold']) {
  const core = TOPIC_CORE[topic];
  for (let i = 0; i < 6; i++) {
    const tail = STANCE_TAIL[stance][i % 3];
    const text = tail ? `${core.lines[i % core.lines.length]} ${tail}` : core.lines[i % core.lines.length];
    add('scene', 'CONVERSE_SCENE', 'beat', { topic, stanceBand: stance }, `${text} #softener#`, T(topic === 'voice' || topic === 'messenger', topic === 'voice' ? [-0.3, 0.7] : null, topic === 'voice'));
  }
}

// ---------- SCENE responses: 12 profiles × 3 stances × 3 ----------
const PROFILE_RESPONSE = {
  curious: ['Why do you say that, {other}?', 'I want to know more.', 'What do you think it means?'],
  curious_proud: ['I know what I think, {other}.', 'I will see for myself.', 'You talk too much. I will look.'],
  gentle: ['I am sorry, {other}.', 'That sounds hard.', 'Thank you for telling me.'],
  gentle_anxious: ['I hope it is nothing.', 'Let us stay near the {place}.', 'I fear what comes next.'],
  proud: ['I did not ask your help, {other}.', 'I can carry this alone.', 'Do not tell me my business.'],
  proud_brave: ['I will go first, {other}.', 'Let them come.', 'I am not afraid of it.'],
  anxious: ['Do you think it is safe?', 'I do not like the {weather}.', 'We should be careful, {other}.'],
  sociable: ['Good, let us talk more.', 'Tell everyone that.', 'We should all sit together.'],
  diligent: ['There is work to do first.', 'Talk is cheap, {other}.', 'I will fix it after.'],
  brave: ['Then we go on, {other}.', 'I have seen worse.', 'We face it now.'],
  quiet: ['Mm.', 'Perhaps.', 'If you say so.'],
  balanced: ['Could be.', 'We will see, {other}.', 'That is one way to see it.'],
};
const RESPONSE_TAIL = {
  warm: ['I am with you.', 'That is good to hear.', 'Stay, {other}.'],
  neutral: ['', '', ''],
  cold: ['I do not care.', 'As you like.', 'Leave it.'],
};
for (const profile of PROFILES) for (const stance of ['warm', 'neutral', 'cold']) for (let i = 0; i < 3; i++) {
  const tail = RESPONSE_TAIL[stance][i];
  const text = tail ? `${PROFILE_RESPONSE[profile][i]} ${tail}` : PROFILE_RESPONSE[profile][i];
  add('scene', 'CONVERSE_SCENE', 'response', { profile, stanceBand: stance }, `{other}, ${text} #softener#`, T(false, null, false));
}

// ---------- SCENE closers ----------
const CLOSERS = [
  'I have said enough, {other}.', 'Go well, {other}.', 'We talk again at dusk.', 'Enough words for now.',
  'Let us get back to work.', 'The {season} will not wait, {other}.', 'Take care by the {place}.', 'Until the {season} changes.',
  'I will think on what you said.', 'Say nothing of this to the others.', 'We are the same, {other}.', 'That is all I know.',
  'Go to your own fire, {other}.', 'Keep warm in this {weather}.', 'The birds are loud tonight.', 'We should eat while the day is good.',
  'I am glad we spoke, {other}.', 'Words are cheap. Go.', 'I will tell the others.', 'Good night, {other}.',
];
for (const text of CLOSERS) add('scene', 'CONVERSE_SCENE', 'closer', {}, `{other}, ${text} #softener#`, T(false, null, false));

// ---------- SCENE outcomes memories ----------
for (const topic of TOPICS) for (let i = 0; i < 2; i++) {
  add('scene', 'CONVERSE_SCENE', 'memory', { topic }, i === 0 ? `Talked with {other} about {season}.` : `Heard more about {event}.`, T(false, null, false), ['memory']);
}

// ---------- REACT: 40 classes × 4 groups × 3 ----------
const EVENT_STEMS = {
  death: ['Someone is gone and will not come back.', 'The house is quiet since the death.', 'We bury them at first light.'],
  birth: ['A new child, small and loud.', 'The birth made the whole house lighter.', 'We have another mouth before {season}.'],
  drought: ['The river is thin and the earth cracks.', 'The drought takes the {place} first.', 'We carry water a long way.'],
  rain: ['Rain came hard through the night.', 'The rain filled the river again.', 'We stood under the rain and laughed.'],
  discovery: ['I learned something today: {discovery}.', 'The discovery changes what we can do.', 'We made something new today.'],
  fight: ['There was a fight by the {place}.', 'They struck each other until people pulled them apart.', 'Blood on the stones near the {place}.'],
  food: ['We ate well today.', 'The food is gone from the {place}.', 'I shared my food with the others.'],
  water: ['The river rose and this time it was welcome.', 'We drank until we were full.', 'Water is close today.'],
  voice: ['The voice came again, quiet as a thought.', 'I heard something that was not sound.', 'The voice said to wait, and I wait.'],
  prayer: ['I prayed and the sky stayed empty.', 'I asked the voice and asked again.', 'My prayer came back to me unanswered.'],
  winter: ['The cold came early this {season}.', 'Frost on the {place} this morning.', 'We keep the fire high against the cold.'],
  summer: ['The heat sits on the {place}.', 'The sun is too strong today.', 'We work early and rest at noon.'],
  travel: ['Some of us left for the {place} and did not look back.', 'The road took one of us away.', 'I walked as far as the ridge.'],
  return: ['They came back at dusk, tired.', 'The travelers returned with a story.', 'Someone thought lost came back.'],
  shelter: ['A shelter stands now where there was none.', 'The roof held through the weather.', 'We fixed the shelter before the {season}.'],
  tool: ['The new tool cuts better than bare hands.', 'We made something to carry water.', 'My hands like the new tool.'],
  story: ['A story was told by the fire.', 'The story of {event} grows with every telling.', 'Singers came and the night went quickly.'],
  song: ['Someone sang until the fire burned low.', 'The song is still in my head.', 'We sang while we worked.'],
  gift: ['A gift was given by the {place}.', 'They gave without being asked.', 'The gift matters more than its size.'],
  theft: ['Someone took what was not theirs.', 'The {place} lost what we stored.', 'We found the thief by the river.'],
  lie: ['Someone spoke false and we all felt it.', 'The lie spread through the camp.', 'I could not tell the truth from the talk.'],
  bond: ['Two people bonded today.', 'We needed no words for it.', 'The bond changes the house.'],
  quarrel: ['The quarrel started small.', 'Angry words by the fire tonight.', 'No one speaks to {other} now.'],
  mob: ['The crowd went to the {place} with stones.', 'People cried for their own blood.', 'A crowd formed and I stood at its edge.'],
  messenger: ['A messenger spoke of {voice_name} and some listened.', 'They say the voice chose one of us.', 'The messenger asked us to follow.'],
  idol: ['Someone carved a figure by the {place}.', 'The idol has a face I cannot read.', 'They left a gift before the carved stone.'],
  prophecy: ['A prophecy was spoken by the fire.', 'The words said the rain would come.', 'We wait to see if the claim is true.'],
  star: ['The stars were clear over the {place}.', 'I looked up and the sky was full.', 'A light moved among the stars.'],
  sighting: ['I saw the same shape again, in the {place}.', 'There is a mark that repeats, and no hand made it.', 'The shape in the sky has no answer.'],
  animal: ['A herd passed through the {place}.', 'The animals are thin this {season}.', 'We followed the animals for days.'],
  fish: ['The fish are many in the shallows.', 'The catch was good today.', 'We dried fish until our hands stank.'],
  grain: ['The grain is ready by the {place}.', 'The harvest was better than we feared.', 'We keep seed for the next season.'],
  fire: ['The fire got into the {place}.', 'We beat the flames with wet branches.', 'The fire leaves good ground behind it.'],
  illness: ['A fever took three of us.', 'The sickness went from house to house.', 'I stayed by {other} through the illness.'],
  healing: ['They are well again.', 'The fever broke at dawn.', 'Our medicine was enough this time.'],
  dream: ['I dreamed of the {place} and woke afraid.', 'The dream stayed with me into the day.', 'I dreamed and someone spoke in it.'],
  words: ['We have a new word for it now.', 'The words between us are growing.', 'The name they chose tells what they see.'],
  stranger: ['A stranger came from beyond the {place}.', 'People from another people sat with us.', 'The stranger spoke and we understood little.'],
  work: ['We worked until the sun went down.', 'The work near the {place} is done.', 'Building takes longer than thinking.'],
  rest: ['We rested in the shade today.', 'A slow day by the {place}.', 'I did little and needed it.'],
  ordinary: ['The day passed quietly by the {place}.', 'Nothing happened that a story would hold.', 'The {season} goes on.'],
};
const GROUP_TAIL = {
  warm: ['I am glad of the others.', 'We should be together tonight.', 'It is good not to be alone.'],
  proud: ['I know what it means.', 'I will not be surprised again.', 'They will see what I do next.'],
  anxious: ['I do not trust it.', 'I fear what comes after.', 'We should be careful now.'],
  steady: ['It is what it is.', 'We go on.', 'The work is the answer.'],
};
for (const cls of Object.keys(EVENT_STEMS)) for (const group of GROUPS) for (let i = 0; i < 3; i++) {
  const text = `${EVENT_STEMS[cls][i]} ${GROUP_TAIL[group][i]}`;
  add('react', 'REACT', 'memory', { eventClass: cls, profileGroup: group }, text, T(cls === 'voice' || cls === 'messenger' ? true : false, cls === 'voice' ? [-0.3, 0.6] : null, cls === 'voice' || cls === 'sighting'), [cls]);
}
// one spoken line per event class
for (const cls of Object.keys(EVENT_STEMS)) {
  add('react', 'REACT', 'line', { eventClass: cls }, `So it is. ${EVENT_STEMS[cls][0]}`, T(cls === 'voice', cls === 'voice' ? [-0.2, 0.6] : null, cls === 'voice'));
}

// ---------- PLAN thoughts: 12 profiles × 6 needs × 2 ----------
const PROFILE_THOUGHT = {
  curious: ['I want to see what is past the {place}.', 'The day is a question.'],
  curious_proud: ['I will know the answer before the others.', 'No one will teach me; I will find it.'],
  gentle: ['The others come first today.', 'I hope {other} is well.'],
  gentle_anxious: ['I hope nothing changes today.', 'It is safer near the {place}.'],
  proud: ['Today I do my own work.', 'I owe nothing to the day.'],
  proud_brave: ['I will do the hard thing first.', 'Let the day bring what it brings.'],
  anxious: ['I should stay close to the fire.', 'The {weather} worries me.'],
  sociable: ['I will find someone to talk to.', 'A day with the others is a good day.'],
  diligent: ['There is work to do and I will do it.', 'The {place} needs hands today.'],
  brave: ['We will manage, as always.', 'I am not afraid of the work.'],
  quiet: ['A quiet day is enough.', 'Let it be simple.'],
  balanced: ['The day is what it is.', 'One thing at a time.'],
};
const NEED_CLAUSE = {
  hungry: ['First I eat.', 'Hunger sets the order.'],
  thirsty: ['First the river.', 'The throat speaks first.'],
  tired: ['The body wants rest.', 'I am slow today.'],
  cold: ['The cold sets the order.', 'Fire before anything.'],
  lonely: ['I want a voice near me.', 'I will find someone.'],
  afraid: ['I keep near shelter.', 'I look twice at every shadow.'],
};
for (const profile of PROFILES) for (const need of NEEDS) for (let i = 0; i < 2; i++) {
  add('plan', 'PLAN', 'thought', { profile, need }, `${PROFILE_THOUGHT[profile][i]} ${NEED_CLAUSE[need][i]}`, T(false, null, false), ['thought']);
}

// ---------- PLAN prayers: 5 faiths × 6 states × 3 ----------
const FAITH_PRAYER = {
  unknowing: ['If anything is up there, hear me.', 'The sky is quiet, but I speak.', 'I do not know who listens.'],
  doubting: ['I speak, though I am not sure you are there.', 'If you are real, prove it.', 'The others pray. I try.'],
  low: ['{voice_name}, I am still here.', 'Hear us, {voice_name}.', 'Give us one good day.'],
  mid: ['{voice_name}, we are {need}. Help us.', 'Thank you for the {season}, {voice_name}.', '{voice_name}, keep the children from harm.'],
  high: ['{voice_name}, you made the river and the sky. We are yours.', 'We keep your rules, {voice_name}.', 'Speak to us again, and we will follow.'],
};
const PRAYER_STATE = {
  hungry: ['Give us food.', 'The belly is empty.', 'We need meat or grain.'],
  thirsty: ['Send water.', 'The river is far today.', 'Give us rain.'],
  tired: ['Give us rest.', 'The body fails.', 'Let the night be kind.'],
  cold: ['Keep us warm.', 'The cold gets into the bones.', 'Send a mild wind.'],
  lonely: ['Stay near us.', 'We feel alone.', 'Do not leave us.'],
  afraid: ['Keep us safe.', 'The night is large.', 'Do not let harm come.'],
};
for (const faith of FAITHS) for (const need of NEEDS) for (let i = 0; i < 3; i++) {
  const text = `${FAITH_PRAYER[faith][i]} ${PRAYER_STATE[need][i]}`;
  add('plan', 'PLAN', 'prayer', { faithBand: faith, need }, text, T(true, faith === 'doubting' ? [-0.4, 0.2] : [0.1, 0.9], true, ['hope']), ['prayer']);
}

// ---------- REFLECT insights: 30 × 4 eras ----------
const INSIGHT = [
  'The day was mostly {season} work.', 'I did what the body asked.', 'The {place} takes and gives.',
  'I spoke more than I meant to.', 'I kept my own counsel today.', 'Hunger came before the rest.',
  'The weather decides more than I do.', 'I want to understand the voice.', 'The others are a weight and a help.',
  'I fear what I cannot see.', 'I am stronger than yesterday.', 'A small thing stayed with me.',
  'I did nothing that a song would hold.', 'The fire was the best part of today.', 'I thought of the dead.',
  'The child is growing.', 'I need to be alone more.', 'The work was good work.',
  'I learned nothing new.', 'The {place} felt different today.', 'Words are hard in this {weather}.',
  'I want the day again, but different.', 'The season turns and I turn.', 'I am tired of being afraid.',
  'I made a thing with my hands.', 'The voice was quiet today.', 'The people around me are all I have.',
  'I did not do enough.', 'Nothing is certain but the weather.', 'Tomorrow will ask the same things.',
];
const ERA_TAIL = {
  foraging: ['We follow what grows.', 'The forest decides for us.', 'We carry everything we own.'],
  settled: ['The shelter holds.', 'We stay where the water is.', 'A roof changes a person.'],
  farming: ['The field sets the days.', 'We wait on the grain.', 'The harvest is a promise.'],
  writing: ['The marks keep what words lose.', 'I write so it is not forgotten.', 'Names outlive the mouth that said them.'],
};
for (let i = 0; i < 30; i++) for (const era of ERAS) {
  add('reflect', 'REFLECT', 'insight', { era }, `${INSIGHT[i]} ${ERA_TAIL[era][i % 3]}`, T(false, null, false, [], 0), ['insight']);
}

// ---------- DECIDE reasons ----------
const REASON = {
  curious: 'I want to see what happens.', curious_proud: 'The choice is mine to make.', gentle: 'It is kinder this way.',
  gentle_anxious: 'It is the safer road.', proud: 'I will not be pushed.', proud_brave: 'I would rather face it than wait.',
  anxious: 'I do not want to be hurt.', sociable: 'The others would want this.', diligent: 'One should finish what one starts.',
  brave: 'We can do this.', quiet: 'It is simple enough.', balanced: 'It seems right.',
};
for (const profile of PROFILES) add('decide', 'DECIDE', 'reason', { profile }, REASON[profile], T(false, null, false));

// ---------- grammar ----------
const grammar = {
  water: ['the water', 'the river', 'the cold river'],
  fire: ['the fire', 'the hearth', 'the flames'],
  sky: ['the sky', 'the wide sky', 'the place above'],
  weather_words: ['quiet', 'grey', 'kind', 'hard'],
  ask_proof: ['Show me one true thing.', 'Give me a sign and I will believe.', 'Why should I trust this?'],
  conception_mid: ['Something watches us from above.', 'The voice is real but far.', 'The world was made and we live in it.'],
  doubt: ['It has not answered me.', 'Maybe it is only the wind.', 'The silence is long.'],
  greeting: ['Peace between us.', 'The day is with us.', 'We are here.'],
  thanks: ['I am grateful.', 'That is good of you.', 'You did well.'],
  retell_verbs: ['told', 'said', 'spoke'],
  softener: [
    'That is how it is.', 'So I believe.', 'Do you agree?', 'I have seen it myself.', 'It has always been so.',
    'The others say the same.', 'I could be wrong.', 'It is not a small thing.', 'We will know soon enough.',
    'Say what you will.', 'I am sure of it.', 'It matters to me.', 'Not everyone agrees.', 'It is worth a thought.',
    'I have thought about it.', 'That is all I know.', 'You know it too.', 'We saw it together.', 'It was not always so.',
    'My mother said so.', 'I heard it by the fire.', 'It is plain to see.', 'There is no other way.', 'Let it be.',
    'We do what we can.', 'The day will tell.', 'I keep it in mind.', 'It is the same everywhere.', 'Ask anyone.',
    'You saw what happened.', 'I do not say it lightly.', 'It is a small thing, and it matters.', 'Time will show.',
    'I want to be plain.', 'The river knows it.', 'The fire was witness.', 'I have no doubts.', 'It is not hidden.',
    'The people will say what they say.', 'There is more to it.', 'I said it before and I say it again.',
  ],
};

// ---------- P5.9 culture additions (appended so earlier ids do not move) ----------
// SCENE beats: the split topic (7 new culture topics live in their own files).
const SPLIT_LINES = [
  'Some of us left to found a new people.',
  'The split began with a quarrel by the fire.',
  'A new people took the far bank for their own.',
  'They say the split was long coming.',
  'Our people is two peoples now.',
  'I do not know yet which people I belong to.',
];
for (const stance of ['warm', 'neutral', 'cold']) for (let i = 0; i < 6; i++) {
  const tail = STANCE_TAIL[stance][i % 3];
  const text = tail ? `${SPLIT_LINES[i]} ${tail}` : SPLIT_LINES[i];
  add('scene', 'CONVERSE_SCENE', 'beat', { topic: 'split', stanceBand: stance }, `${text} #softener#`, T(false, null, false));
}
for (let i = 0; i < 2; i++) {
  add('scene', 'CONVERSE_SCENE', 'memory', { topic: 'split' }, i === 0 ? 'Talked with {other} about a new people.' : 'Heard more about the split.', T(false, null, false), ['memory']);
}
// REACT: the split event class (4 groups x 3).
const SPLIT_STEMS = [
  'Some of our people left to make a new home.',
  'A new people was founded beyond the {place}.',
  'The people is split, and the far bank is theirs now.',
];
for (const group of GROUPS) for (let i = 0; i < 3; i++) {
  add('react', 'REACT', 'memory', { eventClass: 'split', profileGroup: group }, `${SPLIT_STEMS[i]} ${GROUP_TAIL[group][i]}`, T(false, null, false), ['split']);
}
for (let i = 0; i < 3; i++) {
  add('react', 'REACT', 'line', { eventClass: 'split' }, SPLIT_STEMS[i], T(false, null, false));
}

// ---------- write ----------
const counts = {};
for (const [file, list] of Object.entries(frags)) {
  writeFileSync(join(out, `${file}.yaml`), stringify(list, { lineWidth: 120 }));
  counts[file] = list.length;
}
writeFileSync(join(out, 'grammar.yaml'), stringify(grammar, { lineWidth: 120 }));
counts.grammar = Object.keys(grammar).length;
console.log(JSON.stringify(counts), 'total fragments', Object.entries(counts).filter(([k]) => k !== 'grammar').reduce((s, [, v]) => s + v, 0));
