#!/usr/bin/env node
// Append one recorded round of original scene lines for C-ECO-R2 variety growth.
// Usage: node scripts/eco/grow-scene-r2.mjs 2|3
import { readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';

const round = Number(process.argv[2]);
const file = 'packages/mind/eco/corpus/scene-r2.yaml';
const fragments = parse(readFileSync(file, 'utf8'));
const existing = new Set(fragments.map((f) => `${f.kind}|${f.text}`));

const rounds = {
  2: [
    ['beat', { topic: 'weather', stanceBand: 'warm' }, 'The rain has softened the dust on the path, {other}.'],
    ['beat', { topic: 'season', stanceBand: 'neutral' }, 'The first apples are ripening near the old wall, {other}.'],
    ['beat', { topic: 'place', stanceBand: 'cold' }, 'The lower ford is too deep to cross today, {other}.'],
    ['beat', { topic: 'food', stanceBand: 'warm' }, 'A pot of barley porridge is cooling by the fire, {other}.'],
    ['beat', { topic: 'work', stanceBand: 'neutral' }, 'The roof over the drying rack needs two fresh poles, {other}.'],
    ['beat', { topic: 'shared_need', stanceBand: 'cold' }, 'My shoulders ache from carrying water since noon, {other}.'],
    ['beat', { topic: 'child', stanceBand: 'warm' }, 'The youngest ones are chasing beetles in the grass, {other}.'],
    ['beat', { topic: 'story', stanceBand: 'neutral' }, 'The fisher told a tale about a talking otter, {other}.'],
    ['beat', { topic: 'idol', stanceBand: 'cold' }, 'Someone painted blue clay on the old stone face, {other}.'],
    ['beat', { topic: 'messenger', stanceBand: 'warm' }, 'The traveler shared a meal with the elders last night, {other}.'],
    ['beat', { topic: 'grief', stanceBand: 'neutral' }, 'The loom by the window stands quiet these days, {other}.'],
    ['beat', { topic: 'gossip', stanceBand: 'cold' }, 'Two families are arguing about the boundary ditch, {other}.'],
    ['beat', { topic: 'temple', stanceBand: 'neutral' }, 'The steps of the meeting house want sweeping, {other}.'],
    ['beat', { topic: 'offering', stanceBand: 'warm' }, 'Fresh reeds were laid at the river stone, {other}.'],
    ['beat', { topic: 'prophecy', stanceBand: 'cold' }, 'A heron flew against the wind at dusk, {other}.'],
    ['beat', { topic: 'split', stanceBand: 'neutral' }, 'The northern families are building apart this year, {other}.'],
    ['beat', { topic: 'mob', stanceBand: 'cold' }, 'Angry voices carried from the mill yard at sundown, {other}.'],
    ['beat', { topic: 'defence', stanceBand: 'warm' }, 'A neighbor stood beside the accused this morning, {other}.'],
    ['beat', { topic: 'inscription', stanceBand: 'neutral' }, 'The moss is creeping over the carved stone by the gate, {other}.'],
    ['beat', { topic: 'recent_event', stanceBand: 'warm' }, 'The river dropped a whole hand after the rain, {other}.'],
    ['response', { profile: 'curious', stanceBand: 'warm' }, '{other}, I would like to hear how the tale ends.'],
    ['response', { profile: 'gentle', stanceBand: 'warm' }, '{other}, you must be tired from all that walking.'],
    ['response', { profile: 'proud', stanceBand: 'neutral' }, '{other}, I said what I meant and I meant it well.'],
    ['response', { profile: 'anxious', stanceBand: 'cold' }, '{other}, I keep fearing the river will rise again.'],
    ['response', { profile: 'sociable', stanceBand: 'warm' }, '{other}, sit closer and tell me your news.'],
    ['response', { profile: 'diligent', stanceBand: 'neutral' }, '{other}, we can finish the mending before supper.'],
    ['response', { profile: 'brave', stanceBand: 'cold' }, '{other}, I will walk the dark path if I must.'],
    ['response', { profile: 'quiet', stanceBand: 'neutral' }, '{other}, your words are worth keeping.'],
    ['response', { profile: 'balanced', stanceBand: 'warm' }, '{other}, both sides have a piece of the truth.'],
    ['closer', {}, 'Go home and dry your cloak by the hearth, {other}.'],
  ],
  3: [
    ['beat', { topic: 'weather', stanceBand: 'warm' }, 'The morning mist is lifting off the barley, {other}.'],
    ['beat', { topic: 'season', stanceBand: 'cold' }, 'The wind carries the smell of coming snow, {other}.'],
    ['beat', { topic: 'place', stanceBand: 'neutral' }, 'A new spring bubbles up behind the sheep pen, {other}.'],
    ['beat', { topic: 'food', stanceBand: 'cold' }, 'The last sack of millet is nearly gone, {other}.'],
    ['beat', { topic: 'work', stanceBand: 'warm' }, 'The new fence is straight enough to be proud of, {other}.'],
    ['beat', { topic: 'shared_need', stanceBand: 'neutral' }, 'My back hurts from lifting river stones, {other}.'],
    ['beat', { topic: 'child', stanceBand: 'cold' }, 'The little boy refuses to wear his shoes, {other}.'],
    ['beat', { topic: 'story', stanceBand: 'warm' }, 'The old woman remembers when the river froze over, {other}.'],
    ['beat', { topic: 'idol', stanceBand: 'neutral' }, 'A row of small shells was placed around the carving, {other}.'],
    ['beat', { topic: 'messenger', stanceBand: 'cold' }, 'The stranger asks questions nobody wants to answer, {other}.'],
    ['beat', { topic: 'grief', stanceBand: 'warm' }, 'We lit a candle for the one we lost, {other}.'],
    ['beat', { topic: 'gossip', stanceBand: 'neutral' }, 'Someone saw a fox carrying a hen at dawn, {other}.'],
    ['beat', { topic: 'temple', stanceBand: 'warm' }, 'The fire in the meeting house burned all night, {other}.'],
    ['beat', { topic: 'offering', stanceBand: 'cold' }, 'The offering basket by the door is empty again, {other}.'],
    ['beat', { topic: 'prophecy', stanceBand: 'neutral' }, 'The sky turned green before the storm arrived, {other}.'],
    ['beat', { topic: 'split', stanceBand: 'warm' }, 'Two old friends shared a cup at the well yesterday, {other}.'],
    ['beat', { topic: 'mob', stanceBand: 'neutral' }, 'The crowd quieted when the elder stepped out, {other}.'],
    ['beat', { topic: 'defence', stanceBand: 'cold' }, 'The storehouse door was barred before dusk, {other}.'],
    ['beat', { topic: 'inscription', stanceBand: 'warm' }, 'A child traced the old marks with her finger, {other}.'],
    ['beat', { topic: 'recent_event', stanceBand: 'neutral' }, 'A tree fell across the eastern trail in the night, {other}.'],
    ['response', { profile: 'curious_proud', stanceBand: 'neutral' }, '{other}, I already had a notion it would be so.'],
    ['response', { profile: 'gentle_anxious', stanceBand: 'cold' }, '{other}, please be careful on the wet stones.'],
    ['response', { profile: 'proud_brave', stanceBand: 'warm' }, '{other}, I am ready to answer any charge.'],
    ['response', { profile: 'sociable', stanceBand: 'neutral' }, '{other}, come by the fire after the work is done.'],
    ['response', { profile: 'diligent', stanceBand: 'warm' }, '{other}, I have gathered the tools for the morning.'],
    ['response', { profile: 'brave', stanceBand: 'neutral' }, '{other}, we have faced worse weather than this.'],
    ['response', { profile: 'quiet', stanceBand: 'cold' }, '{other}, I will keep my thoughts to myself for now.'],
    ['response', { profile: 'balanced', stanceBand: 'cold' }, '{other}, we should wait before deciding anything.'],
    ['response', { profile: 'anxious', stanceBand: 'warm' }, '{other}, hearing that eases my mind a little.'],
    ['closer', {}, 'Walk slowly and mind the loose stones, {other}.'],
  ],
};

const batch = rounds[round];
if (!batch) throw new Error('round must be 2 or 3');
let appended = 0;
for (let i = 0; i < batch.length; i++) {
  const [part, when, text] = batch[i];
  if (existing.has(`CONVERSE_SCENE|${text}`)) continue;
  if (text.split(/\s+/).length > 20) throw new Error(`too long: ${text}`);
  fragments.push({
    id: `scene.r2.grow${round}.${i}`,
    kind: 'CONVERSE_SCENE',
    part,
    when,
    text,
    tags: { mentionsCreator: false, thinksOfCreator: false, emotions: [] },
    joins: [],
    weight: 1,
    added: 'r2',
  });
  existing.add(`CONVERSE_SCENE|${text}`);
  appended += 1;
}
writeFileSync(file, stringify(fragments, { lineWidth: 120 }));
console.log(JSON.stringify({ round, appended, total: fragments.length }));
