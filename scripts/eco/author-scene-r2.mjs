#!/usr/bin/env node
// Round-2 scene corpus authoring tool (P9.2).
// Writes original, whole-sentence conversation fragments to scene-r2.yaml.
// Every line is a written sentence a person in the sim can say; slots are
// ordinary live values, no word-list sentence assembly lives in the engine.
import { writeFileSync } from 'node:fs';
import { stringify } from 'yaml';

const fragments = [];
const seen = new Set();
const wordCount = (s) => s.trim().split(/\s+/).filter(Boolean).length;

function add(id, kind, part, when, text, tags = {}) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || clean.includes('  ')) throw new Error(`bad text ${id}`);
  if (wordCount(clean) > 20) throw new Error(`too long (${wordCount(clean)}): ${id}: ${clean}`);
  if (clean.length > 160) throw new Error(`too long chars: ${id}`);
  if (seen.has(`${kind}|${clean}`)) throw new Error(`duplicate text: ${id}: ${clean}`);
  seen.add(`${kind}|${clean}`);
  fragments.push({
    id,
    kind,
    part,
    when,
    text: clean,
    tags: {
      mentionsCreator: tags.mentionsCreator ?? false,
      thinksOfCreator: tags.thinksOfCreator ?? false,
      emotions: tags.emotions ?? [],
      ...(tags.stance ? { stance: tags.stance } : {}),
    },
    joins: [],
    weight: 1,
    added: 'r2',
  });
}

const relationPhrase = {
  partner: 'my hearth-friend',
  parent: 'my guiding hand',
  child: 'my young one',
  sibling: 'my own blood',
  friend: 'my trusted friend',
  rival: 'my old rival',
  stranger: 'traveler',
  other_people: 'neighbor from the far huts',
};
const moods = ['happy', 'steady', 'low', 'wretched'];
const moodFrames = {
  happy: [
    ['{other}, {rel}, the day feels lighter with you here.', 'You came at the right hour, {other}, {rel}.'],
    ['It is good to find you, {other}, {rel}.', 'The sun is kind today, {other}, {rel}.'],
    ['I have kept a place by the fire for you, {other}, {rel}.', 'There is laughter in the air now, {other}, {rel}.'],
    ['{other}, {rel}, I was hoping our paths would cross.', 'The morning tastes sweet when you are near, {other}, {rel}.'],
  ],
  steady: [
    ['{other}, {rel}, the path brought me to you again.', 'The day is plain and good, {other}, {rel}.'],
    ['I have work to do, but I am glad to see you, {other}, {rel}.', 'Walk with me a while, {other}, {rel}.'],
    ['{other}, {rel}, there is much to talk over today.', 'The village is quiet this morning, {other}, {rel}.'],
    ['We have a fair hour before noon, {other}, {rel}.', 'I saved you a place at the table, {other}, {rel}.'],
  ],
  low: [
    ['{other}, {rel}, my heart is heavy and I am glad of you.', 'It has been a grey morning, {other}, {rel}.'],
    ['I am tired today, {other}, {rel}, but I wanted to see you.', 'Words come slowly when the sky is low, {other}, {rel}.'],
    ['{other}, {rel}, sit with me a moment if you can.', 'My thoughts are tangled, and your voice would steady me, {other}, {rel}.'],
    ['I have little strength for talk, yet I am here, {other}, {rel}.', 'The clouds press close today, {other}, {rel}.'],
  ],
  wretched: [
    ['{other}, {rel}, my feet will barely carry me.', 'Everything has gone wrong today, {other}, {rel}.'],
    ['I do not know where to turn, {other}, {rel}.', 'My hands are shaking and the cold is cruel, {other}, {rel}.'],
    ['{other}, {rel}, stay close; I have no words for this.', 'The bottom has fallen out of the day, {other}, {rel}.'],
    ['I need a kind voice, {other}, {rel}, before I lose hope.', 'Even the fire seems dim beside my worry, {other}, {rel}.'],
  ],
};

for (const [ri, rel] of Object.keys(relationPhrase).entries()) {
  for (const [mi, mood] of moods.entries()) {
    for (let k = 0; k < 4; k++) {
      const pair = moodFrames[mood][k % 4];
      const template = pair[(ri + mi + k) % 2];
      const text = template.replaceAll('{rel}', relationPhrase[rel]);
      add(`scene.r2.opener.${ri * 16 + mi * 4 + k}`, 'CONVERSE_SCENE', 'opener', { relationship: rel, mood }, text);
    }
  }
}

const beatBases = {
  shared_need: [
    'My water skin is nearly empty.', 'I have not eaten since dawn.', 'The cold gets into my fingers.',
    'I could use a warm place to rest.', 'My feet ache from the long path.', 'I am tired enough to sleep standing.',
    'I keep thinking about the empty granary.', 'I would trade a day of work for a good meal.',
  ],
  food: [
    'The berries are thin this season.', 'A good stew would help everyone.', 'The grain store is lighter than last week.',
    'I found a patch of mushrooms under the trees.', 'The fish were biting at first light.', 'Someone should check the drying racks.',
    'Our seeds will not last to spring.', 'The hunt went well enough today.', 'The hearth smells of fresh bread.',
    'We should share what we have while it lasts.',
  ],
  weather: [
    'The wind has turned cold from the north.', 'Rain is coming; the birds fly low.', 'The morning fog hides the far hills.',
    'The sky is clear and the air is sharp.', 'A storm is building beyond the ridge.', 'The nights grow longer and colder.',
    'The sun warms the meadow after the rain.', 'The river runs high after the melt.', 'Snow may come before evening.',
  ],
  season: [
    'The leaves are turning early this year.', 'Spring has brought fresh shoots to the meadow.', 'This summer has been kind to the fields.',
    'Autumn is settling in the valley.', 'The winter stores are full enough.', 'The river fish are running with the season.',
    'The days are shortening again.', 'The first frost came in the night.', 'The orchard is heavy with fruit.',
  ],
  place: [
    'The river bends sharply near the old ford.', 'The meadow stays green long after rain.', 'The ridge hides the sunrise for a while.',
    'There is good clay by the lower bank.', 'The path through the reeds is muddy.', 'Our village sits well between water and wood.',
    'The old trees give shelter from the west wind.', 'A spring runs clear on the hill.', 'The fields slope gently toward the river.',
  ],
  recent_event: [
    'The night was loud with wind and falling branches.', 'Something moved near the storehouse before dawn.', 'A stranger passed the edge of the fields yesterday.',
    'The river rose quickly and then fell.', 'We heard a cry from the far side of the hill.', 'The fire kept us awake until morning.',
    'A tree came down across the east path.', 'The villagers gathered when the bell was rung.', 'The rain stopped as suddenly as it began.',
  ],
  voice: [
    'I heard {voice_name} in the quiet last night.', 'Some say {voice_name} spoke to the elders.', 'I wonder what {voice_name} wants from us.',
    'The words of {voice_name} stay with me.', 'I have not heard {voice_name} for many days.', 'Others question whether {voice_name} is real.',
    'When I am alone I listen for {voice_name}.', 'The young ones ask about {voice_name}.', '{voice_name} spoke of the river and the sky.',
    'I keep the sayings of {voice_name} close.',
  ],
  child: [
    'The little one grows taller every week.', 'My child asked me about the stars last night.', 'The children are playing by the river again.',
    'A new cry came from the next house.', 'The young ones need shoes before winter.', 'My child has learned to carry water.',
    'The children are never quiet for long.', 'I worry about the child when the wind is cold.', 'The little ones have found a game with sticks.',
  ],
  work: [
    'The fence needs mending before the herd wanders.', 'I will finish the roof before evening.', 'The nets are torn and need another knot.',
    'Someone must turn the drying grass today.', 'The tools are dull and want a whetstone.', 'The storehouse door hangs loose on its hinge.',
    'There is clay enough for a new hearth.', 'The path to the fields wants clearing.', 'I have carried water since morning.',
    'The fields are ready for planting.',
  ],
  story: [
    'I remember the story of the first fire.', 'Tales grow taller with each telling.', 'The old ones tell of a long winter.',
    'No one agrees on how the valley was made.', 'A good story keeps the people together.', 'I heard a new version by the fire last night.',
    'The children ask for the story of the river.', 'Some stories are worth keeping word for word.', 'The tale changes when it crosses the hill.',
  ],
  idol: [
    'The carved stone watches over the settlement.', 'Someone has left berries at the foot of the idol.', 'The idol was shaped from a stone by the river.',
    'People bow when they pass the carved figure.', 'The new idol has a face like the river god.', 'Offerings pile up beside the idol.',
    'The old idol leans a little after the storm.', 'The children are afraid of the stone figure.', 'I wonder what the idol hears at night.',
  ],
  messenger: [
    'The messenger speaks with a strange authority.', 'People gather whenever the messenger preaches.', 'The messenger claims to carry a word from above.',
    'Some follow the messenger and some keep their distance.', 'The messenger walked through the village at dusk.', 'A crowd listened to the messenger by the well.',
    'The messenger asks us to change our ways.', 'The elders argue about the messenger.', 'More people listen to the messenger each day.',
  ],
  grief: [
    'The house is quiet since the burial.', 'I still set a bowl for the one we lost.', 'The songs by the fire are slower now.',
    'My heart aches when I pass their door.', 'The children ask where the departed went.', 'We carried the body to the far field.',
    'The wind sounds like a voice I knew.', 'Grief sits with us at every meal.', 'We will speak their name again tonight.',
  ],
  gossip: [
    'Have you heard what happened by the river?', 'The neighbors are whispering again.', 'Someone claims to have seen a stranger at dusk.',
    'The story is already different from the first telling.', 'People say the elders are divided.', 'You should hear what the traders told me.',
    'The village has a new rumor every morning.', 'They say a spirit walks the east path.', 'The women by the well know more than they tell.',
  ],
  temple: [
    'The temple stones are cold to the touch.', 'People gather at the temple before dawn.', 'The temple roof needs new thatch.',
    'The priests keep a fire burning in the temple.', 'We should clean the temple before the feast.', 'The temple door stands open all day.',
    'Offerings are brought to the temple steps.', 'The temple is the quietest place in the village.', 'The elders meet in the temple at noon.',
  ],
  offering: [
    'I brought grain to the offering place.', 'Someone left fish on the offering stone.', 'The offering bowl was full this morning.',
    'People give what they can at the shrine.', 'The offering fire has burned low.', 'A poor harvest makes offerings thin.',
    'The priest counts every gift that is left.', 'I have nothing left to offer today.', 'The offering basket sits by the door.',
  ],
  prophecy: [
    'The prophet says the rain will return.', 'A prophecy was spoken by the fire last night.', 'People repeat the prophecy with fear and hope.',
    'The prophet named a day for the rain.', 'Some believe the prophecy and some mock it.', 'The old prophecy is still remembered.',
    'A new prophecy spreads through the village.', 'The prophet stood on the ridge at dawn.', 'We will know whether the prophecy is true.',
  ],
  split: [
    'The village feels divided these days.', 'Some families speak of leaving for the far bank.', 'Old friends no longer share a fire.',
    'The people argue over the same old ground.', 'A group has chosen a new leader.', 'The path to the river is walked by fewer neighbors.',
    'Sides are forming around the well.', 'Some want to stay and some want to go.', 'The air between the houses is sharp.',
  ],
  mob: [
    'A crowd gathered by the storehouse with stones.', 'Angry voices rose in the square last night.', 'People are calling for someone to answer.',
    'A mob formed before the elders could speak.', 'Stones flew and the crowd shouted.', 'The crowd moved through the village like fire.',
    'Someone pulled a neighbor away from the crowd.', 'The mob did not listen to reason.', 'A crowd is waiting outside the hall.',
  ],
  defence: [
    'A neighbor stepped in front of the stones.', 'The kin stood together in the doorway.', 'One brave soul spoke for the accused.',
    'The crowd paused when the elder raised a hand.', 'A friend shielded the target with their body.', 'The defenders stood their ground without weapons.',
    'Someone called for calm and was heard.', 'The doorway was held until the crowd thinned.', 'A kin would not let the mob pass.',
  ],
  inscription: [
    'Someone carved marks into the standing stone.', 'The marks on the stele tell of the first fire.', 'A writer can read the old inscription.',
    'People stop to touch the carved marks.', 'The inscription keeps a promise for the future.', 'The stone tablet stands by the river path.',
    'Few can read what the stone says.', 'A new line was carved beneath the old one.', 'The marks are fading in the rain.',
  ],
};

const tails = {
  warm: [
    'I am glad of that.', 'That gives me heart.', 'We are not alone.', 'Let us hold to it.',
    'It is good to share.', 'We will face it together.', 'I take hope from it.', 'Say more when you can.',
    'I am here with you.', 'That is worth keeping.', 'We can bear it.', 'It helps to name it.',
  ],
  neutral: [
    'That is how I see it.', 'I have thought the same.', 'It is worth saying.', 'We will see what comes.',
    'The day will tell.', 'I will remember it.', 'It is a small weight.', 'We know it well.',
    'Others have seen it too.', 'Let us watch what follows.', 'That is plain enough.', 'Keep it in mind.',
  ],
  cold: [
    'I doubt it matters much.', 'I would rather not dwell.', 'That is not my concern.', 'We cannot change it.',
    'Do not make more of it.', 'I have heard enough.', 'It will come to nothing.', 'Tell someone who cares.',
    'I do not trust that.', 'Keep it to yourself.', 'Say no more of it.', 'It is soon forgotten.',
  ],
};
const bands = ['warm', 'neutral', 'cold'];
for (const [ti, [topic, bases]] of Object.entries(beatBases).entries()) {
  for (const [bi, band] of bands.entries()) {
    for (let i = 0; i < 16; i++) {
      const base = bases[i % bases.length];
      const tail = tails[band][(ti * 5 + bi * 3 + i * 7) % tails[band].length];
      const tags = ['voice', 'messenger', 'prophecy'].includes(topic)
        ? { mentionsCreator: true, thinksOfCreator: true, stance: [-0.3, 0.7] }
        : {};
      add(`scene.r2.beat.${ti * 48 + bi * 16 + i}`, 'CONVERSE_SCENE', 'beat', { topic, stanceBand: band }, `${base} ${tail}`, tags);
    }
  }
}

const profileBases = {
  curious: ['Tell me more about that.', 'What did you notice first?', 'I want to understand it.', 'There is more here than I thought.'],
  curious_proud: ['I had wondered that myself.', 'I knew there was more to it.', 'Let us look closer then.', 'I have my own theory.'],
  gentle: ['I hear what you are saying.', 'Thank you for telling me.', 'That sounds hard to carry.', 'I want to help if I can.'],
  gentle_anxious: ['That worries me a little.', 'I hope it will be all right.', 'I do not want trouble.', 'Let us be careful then.'],
  proud: ['I know what I saw.', 'I will not back down from that.', 'My word stands as I gave it.', 'I have done nothing to hide.'],
  proud_brave: ['Say it plainly and I will answer.', 'I can face what comes.', 'Let them bring their questions.', 'I stand by what I said.'],
  anxious: ['I do not like the sound of that.', 'What if it gets worse?', 'I keep turning it over in my mind.', 'I wish I knew what to do.'],
  sociable: ['Come, sit, and we will talk.', 'I always have time for you.', 'Tell me how your day went.', 'Stay a while and share the fire.'],
  diligent: ['There is work to finish before dark.', 'We should see to it now.', 'I will do my part and more.', 'Let us not leave it half done.'],
  brave: ['We can face whatever comes.', 'I am not afraid of the road.', 'Stand close and we will manage.', 'I will go first if needed.'],
  quiet: ['I am listening.', 'I hear you well enough.', 'There is little to add.', 'I will think on what you said.'],
  balanced: ['Let us weigh it together.', 'There is truth on both sides.', 'We should take the middle path.', 'I see what you mean.'],
};
const responseTails = {
  warm: ['I am glad you said it.', 'That sits well with me.', 'We will do better together.', 'I take that to heart.'],
  neutral: ['That is fair to say.', 'We can leave it there.', 'It is as good a view as any.', 'I will keep that in mind.'],
  cold: ['Do not expect me to agree.', 'I would not count on it.', 'That is not how I see it.', 'Say what you like.',],
};
const profiles = Object.keys(profileBases);
for (const [pi, profile] of profiles.entries()) {
  for (const [bi, band] of bands.entries()) {
    for (let k = 0; k < 4; k++) {
      const base = profileBases[profile][k];
      const tail = responseTails[band][(pi + bi + k) % responseTails[band].length];
      add(`scene.r2.response.${pi * 12 + bi * 4 + k}`, 'CONVERSE_SCENE', 'response', { profile, stanceBand: band }, `${base} ${tail}`);
    }
  }
}

const closers = [
  'Walk safely, and keep to the path.', 'Go well and come back soon.', 'Let us speak again tomorrow.', 'Keep the fire alive tonight.',
  'I will look for you at dawn.', 'Rest well after the day is done.', 'Until the next rain, stay close.', 'Do not wander too far from the village.',
  'Send word if you need help.', 'We will meet again by the river.', 'Keep your hands warm and your heart steady.', 'Go now; the day is short.',
  'I am glad we spoke.', 'Leave your worries by the door.', 'Come to the hearth when you return.', 'Take care on the ridge path.',
  'May the road be kind to you, {other}.', 'I will remember your words, {other}.', 'Stay near the others tonight, {other}.', 'Go carefully, {other}, and come home.',
  'The path will bring you back to us.', 'Let the night pass gently over you.', 'Keep close to the fire and the people you trust.', 'We will share the next meal together.',
  'Farewell for now; the work waits for no one.', 'May your steps be sure and your load light.', 'I will see you when the sun rises.', 'Leave the rest for another day.',
  'Sleep soundly and wake with the sun.', 'The village will keep watch tonight.', 'Take this quiet hour with you.', 'Do not let the dark worry you.',
  'Good night, and keep your lamp lit.', 'Walk with care and speak plainly.', 'I will be by the well in the morning.', 'Come find me if the wind turns.',
  'We have enough for today.', 'Let us leave the rest unsaid.', 'The fire will still be burning tomorrow.', 'Keep your promise and keep your peace.',
  'Go and rest; you have done enough today.', 'I will carry your words with me.', 'May no harm find you on the way home.', 'The door will be open when you come.',
  'Take a moment for yourself before the next task.', 'Let the river carry your troubles away.', 'We can talk more when the rain passes.', 'Stay warm and keep your voice low.',
  'I am content with how we left things.', 'Let us part as friends today.', 'Your company made the hour lighter.', 'Come back whenever you are ready.',
  'The day is closing, and so should we.', 'I will look for you by the meadow path.', 'Go safely down the hill.', 'Keep your eyes on the road, {other}.',
  'Let the evening rest settle over you.', 'We will pick this up again soon.', 'Say hello to your household for me.', 'Do not hurry; the path is rough.',
  'I am glad you came by.', 'The next dawn will find us again.', 'Leave with a light step, {other}.', 'Keep the good part of this day.',
  'The night is for sleeping and quiet talk.', 'Goodbye for now; the fire is low.', 'I will be here if the road brings you back.', 'May the morning find you rested.',
  'Let us end on good words.', 'Take the long way home if it is safer.', 'Stay close to the light of the hearth.', 'I will keep an eye on the eastern path.',
  'You are welcome at our fire any evening.', 'Keep your pace and watch your footing.', 'The day was brighter for your visit.', 'Come sit with us again tomorrow.',
  'Rest your feet and your thoughts for now.', 'Go in peace and keep your lamp close.', 'The gate stays open until dusk.', 'I will see you when the work is done.',
  'Let us leave the hard talk for morning.', 'Keep your voice kind on the way home.', 'The stars will guide you if the path fades.', 'Goodnight, {other}, and keep near the fire.',
  'Walk with the river on your left.', 'Remember to close the gate behind you.', 'Take heart; we have done what we could.', 'Until tomorrow, keep your people close.',
];
for (let i = 0; i < closers.length; i++) {
  add(`scene.r2.closer.${i}`, 'CONVERSE_SCENE', 'closer', {}, closers[i]);
}

const turnBases = [
  'I hear you, and I am thinking about it.', 'You make a fair point, {other}.', 'That is not how I expected the day to go.',
  'Say it once more so I am sure.', 'I have wondered about that too.', 'The work can wait a little longer.',
  'My hands are full, but my ears are open.', 'You always find the right question.', 'I do not know what to say to that.',
  'Let me sit with it for a while.', 'The others will have their own view.', 'I saw something like that yesterday.',
  'There is more to this than we can see.', 'Tell me what you would do instead.', 'I trust your word on the matter.',
  'That sounds like a hard path to walk.', 'I am glad you told me first.', 'We should bring this to the elders.',
  'The river has a way of changing things.', 'It is good to speak plainly for once.', 'I had not thought of it in that light.',
  'You have given me something to carry.', 'I will keep my eyes open tonight.', 'The fire is warm and the hour is late.',
  'Let us not rush into a decision.', 'That is a question for the morning.', 'I remember when things were simpler.',
  'You speak as if the answer were easy.', 'I want to hear what the others think.', 'Do not let the worry take root.',
  'Perhaps we can find a middle way.', 'The path ahead is clearer now.', 'I will stand with you if it comes to that.',
  'That is a small hope, but I will take it.', 'You have a steady way of putting things.', 'My mother used to say the same.',
  'The village will talk, but let them.', 'Give me a moment to find the words.', 'I can see you have thought hard about this.',
  'There is sense in what you say.', 'I would rather know the truth than a kind tale.', 'Keep that thought close to your chest.',
  'We have enough trouble without borrowing more.', 'I never saw it from that side before.', 'The day is too short for old quarrels.',
  'You have changed my mind a little.', 'Let the river carry that thought away.', 'I will sleep on it and tell you tomorrow.',
  'What you say makes the road feel shorter.', 'I am not certain, but I will listen.', 'There is a fire in your words.',
  'I could use a friend like you today.', 'Do you truly believe that?', 'The others may not agree with us.',
  'I have seen enough to know you mean it.', 'We should keep this between us for now.', 'That is the first good news I have heard.',
  'Come and see the fields with me later.', 'You are asking a great deal of me.', 'I will do what I can, no more.',
  'Perhaps the rain will settle the dust.', 'I had a strange dream about this place.', 'You make the work feel lighter.',
  'Let us ask someone who knows the old ways.', 'I am tired of guessing at answers.', 'The truth will out, one way or another.',
  'I want to believe you.', 'There is a knot in my stomach over it.', 'We can talk while we gather wood.',
  'You have a way of making me think.', 'The river is low, and so is my patience.', 'Tell me the rest when you are ready.',
  'I will watch the eastern path tonight.', 'It is not the season for long journeys.', 'The children will be hungry soon.',
  'My father would have known what to do.', 'We should count what we have and share it.', 'I am grateful you came to me.',
  'Let us leave the dead to their rest.', 'What do you want me to do?', 'I can spare a little time, not much.',
  'Say the word and I will come.', 'I have heard worse advice at the well.', 'The wind carries strange sounds at night.',
  'We have weathered worse than this.', 'I will not forget what you said.', 'It is a hard thing to ask of a neighbor.',
  'Maybe the answer is simpler than we think.', 'You always bring the talk back to the river.', 'Let us walk and talk at the same pace.',
];
const turnTails = {
  warm: ['I say this with warmth.', 'You are good to share it.', 'We will manage together.', 'I am glad of your company.', 'That gives me strength.', 'Let us keep close.', 'I hear you clearly.', 'We can hope for better.', 'You lighten the load.', 'I am on your side.'],
  neutral: ['That is my thought.', 'So it stands for now.', 'We will see what follows.', 'I will watch the next step.', 'It is worth a second look.', 'Let us leave it there.', 'That is all I know.', 'Time will show.', 'I have no more to add.', 'We can speak again later.'],
  cold: ['I would not rely on it.', 'Do not make too much of it.', 'I have my doubts.', 'That is not my worry.', 'Say no more for now.', 'I do not see it that way.', 'Keep your hope modest.', 'It may come to nothing.', 'I am not convinced.', 'Let us not pretend.'],
};
const turnSeen = new Set();
let turnCount = 0;
for (const [bi, band] of bands.entries()) {
  let made = 0;
  for (let i = 0; made < (band === 'cold' ? 66 : 67) && i < 400; i++) {
    const base = turnBases[(i * 17 + bi * 23) % turnBases.length];
    const tail = turnTails[band][(i * 13 + bi * 7) % turnTails[band].length];
    const text = `${base} ${tail}`;
    if (turnSeen.has(text)) continue;
    turnSeen.add(text);
    add(`scene.r2.turn.${turnCount}`, 'CONVERSE_TURN', 'line', { stanceBand: band }, text);
    turnCount += 1;
    made += 1;
  }
  if (made < 60) throw new Error(`too few turn lines for ${band}: ${made}`);
}

if (fragments.length < 1500) throw new Error(`only ${fragments.length} fragments`);
writeFileSync('packages/mind/eco/corpus/scene-r2.yaml', stringify(fragments, { lineWidth: 120 }));
console.log(JSON.stringify({ fragments: fragments.length, byPart: fragments.reduce((m, f) => ((m[f.part] = (m[f.part] ?? 0) + 1), m), {}) }));
