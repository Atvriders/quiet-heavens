import { understandIntent } from './nlu/intent.js';
import { TICKS_PER_DAY, WATER_MOMENTS, WONDERS, asksToOpen, clipText, promisesNoFlood, speaksOfFlood } from '@qh/contracts';
import type { MemoryItem, MindRequest, PersonContext, PersonFacts } from '@qh/contracts';
import type { EcoWorldView } from './types.js';
import { NOTHING_RECENT, type RecentLines } from './recent.js';
import { profileOf } from './profiles.js';
import { entitiesIn } from './nlu/entities.js';
import { knownTo, namedIn } from './known.js';
import { answersTo, asksIn, type AskedQuestion, type EcoAnswer } from './ask.js';

/**
 * C-ECO-R3 §4: echo entities are NAMES only — people, landmarks, places and
 * deities the Creator's message names. Concept keywords ("sun", "moon",
 * "made", …) are never echoed.
 */
function creatorEntitiesOf(req: MindRequest, message: string): string[] {
  if (!message.trim()) return [];
  const names = (key: string): string[] =>
    Array.isArray(req.payload[key])
      ? (req.payload[key] as unknown[]).filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
  const people = names('entityPeople');
  const landmarks = [...names('entityLandmarks'), ...names('entityPlaces')];
  const deities = names('entityDeities');
  const found = entitiesIn(message, { people, landmarks: [...landmarks, ...deities] });
  return found.slice(0, 3);
}

const NEED_WORDS = ['hungry', 'thirsty', 'tired', 'cold', 'lonely', 'afraid'] as const;

/**
 * r5: the simulation's own sentences about what happened, each with its class. The third entry says that it happened to
 * them ('to_me') or was their own doing ('by_me'); named groups are the words a line may use.
 */
const EVENT_SENTENCES: ReadonlyArray<readonly [cls: string, sentence: RegExp, side?: 'to_me' | 'by_me']> = [
  ['death', /^(?<other>.+) (?:is gone|died)\.$/],
  ['birth', /^A child, (?<other>.+), was born to us\.$/],
  ['discovery', /^You learned (?<discovery>.+)\.$/],
  ['bond', /^You bonded with (?<other>.+)\.$/],
  ['whisper', /^A thought came: /],
  ['miracle', /^(?:The sky answered|Rain came out of a clear sky|The storm stopped as if it had been told to)\.$/],
  ['healing', /^(?<other>.+) was made well\.$/],
  ['voice_true', /^What the voice (?:said was true\.$|told you came true: )/],
  ['sighting', /^You saw a strange shape in the /],
  ['prophecy', /^A prophecy was spoken\.$/],
  ['prophecy_end', /^A prophecy came to its end\.$/],
  ['messenger', /^You heard (?<other>.+) speak of the voice\.$/],
  ['rule_broken', /^A rule of the voice was broken\.$/],
  ['split', /^You left your people to make a new home\.$/],
  ['mob', /^They are coming for you\.$/, 'to_me'],
  ['mob', /^You spoke against (?<other>.+)\.$/, 'by_me'],
  ['rescued', /^You were pulled out of the mob and rescued\.$/, 'to_me'],
  ['rescued', /^You pulled (?<other>.+) out of the mob\.$/, 'by_me'],
  ['messenger_denounced', /^(?<other>.+) denounced you before the people\.$/, 'to_me'],
  ['messenger_denounced', /^You denounced (?<other>.+) before the people\.$/, 'by_me'],
  ['messenger_denounced', /^.+ denounced (?<other>.+) before the people\.$/],
  ['taken_to_serve', /^You were taken to serve the temple\.$/, 'to_me'],
  ['taken_to_serve', /^You took (?<other>.+) to serve the temple\.$/, 'by_me'],
  ['made_servants', /^Your people were made servants of another people\.$/, 'to_me'],
  ['made_servants', /^A neighbouring people were made servants to the kingdom\.$/, 'by_me'],
  ['household_punished', /^Your household was punished for hiding /, 'to_me'],
  ['copy_error_found', /^You checked the tablet and found the copy was wrong\.$/, 'by_me'],
  ['copy_error_found', /^(?<other>.+) found the copy was wrong\.$/],
  ['missionary_preached', /^You went as a missionary /, 'by_me'],
  ['missionary_preached', /^(?<other>.+) came as a missionary /],
  // r6: the sentences of the contract, word for word
  ...[...Object.values(WONDERS).map((w) => ({ ...w, side: w.seen === 'one' ? ('to_me' as const) : null })), ...Object.values(WATER_MOMENTS)]
    .map(({ moment, event, side }) => [moment, new RegExp(`^${event.replaceAll('.', '\\.').replace('{name}', '(?<other>.+)')}$`), side ?? undefined] as const),
];

/** Event classes (C-ECO) by words, for a sentence that is not one of the above; first match wins. */
const EVENT_CLASSES: Array<{ cls: string; words: string[] }> = [
  // ext: r3 C-STRUCTURES / corpus mapping — round-3 event classes first
  { cls: 'sign_seen', words: ['moved in the night', 'stone where none was', 'old stone moved', 'old stele moved', 'old idol moved', 'part of the old stone', 'a sign moved'] },
  { cls: 'herald_idea', words: ['idea came in the night', 'idea that came in the night', 'idea came to you', 'woke with an idea', 'a thought that was not yours', 'idea stayed with you'] },
  { cls: 'recitation', words: ['read aloud', 'recitation', 'old words were read', 'words were read at dawn', 'read the old words', 'at dawn the old words'] },
  { cls: 'copy_error_found', words: ['copy was wrong', 'copy is wrong', 'found the error', 'error in the copy', 'wrong mark', 'copy does not match', 'copy differed', 'copy was not right'] },
  { cls: 'messenger_denounced', words: ['denounced', 'no right to speak for the voice', 'elders have spoken against', 'spoken against the messenger'] },
  { cls: 'missionary_preached', words: ['missionary', 'preached to', 'stranger preached', 'preached against', 'came to preach', 'someone came to preach'] },
  { cls: 'taken_to_serve', words: ['taken to serve', 'taken to the temple', 'temple servant', 'sent to serve the temple', 'taken for the temple'] },
  { cls: 'made_servants', words: ['made servants', 'made to serve', 'put to work for', 'bound to serve', 'servants of', 'were made servants'] },
  { cls: 'household_punished', words: ['household was punished', 'households were punished', 'punished for hiding', 'household punished', 'families were punished', 'households punished'] },
  { cls: 'rescued', words: ['pulled you out', 'pulled them out', 'pulled from the stones', 'rescued', 'out of the mob', 'pulled clear'] },
  { cls: 'ship_built', words: ['ship was finished', 'great ship', 'built a ship', 'ship on dry land', 'boat this big', 'hull is done', 'ship is finished'] },
  // ext: r2 P10.7 — round-2 event classes (checked before the older classes)
  { cls: 'persecution', words: ['marked our door', 'door was marked', 'marked in the night', 'dwelling was burned', 'house was burned', 'began a tally', 'tally against'] },
  { cls: 'recant', words: ['took it back', 'taken back', 'recanted', 'denied the voice', 'denied the messenger'] },
  { cls: 'exodus', words: ['led the faithful', 'led them out', 'left by night', 'went out by night', 'crossed the desert', 'new home beyond', 'exodus'] },
  { cls: 'relic', words: ['chip of the', 'keepsake', 'broken stele', 'inscribed stone', 'relic'] },
  { cls: 'contest', words: ['appeared to contest', 'contested the', 'named day', 'stood against', 'said the rain claim was wrong'] },
  { cls: 'haven', words: ['quiet haven', 'given a haven', 'haven opened', 'dead wake together'] },
  { cls: 'death', words: ['died', 'dead', 'gone', 'death', 'grave'] },
  { cls: 'birth', words: ['born', 'birth', 'child came'] },
  { cls: 'drought', words: ['drought', 'river thin', 'dry'] },
  { cls: 'rain', words: ['rain', 'wet', 'storm'] },
  { cls: 'discovery', words: ['learned', 'found out', 'discovered', 'made fire'] },
  { cls: 'fight', words: ['fight', 'struck', 'hit', 'blood'] },
  { cls: 'food', words: ['food', 'ate', 'hunger', 'meat', 'berries'] },
  { cls: 'water', words: ['water', 'drink', 'river rose'] },
  { cls: 'voice', words: ['voice', 'spoke', 'heard it'] },
  { cls: 'prayer', words: ['pray', 'prayer', 'asked the voice'] },
  { cls: 'winter', words: ['cold', 'frost', 'snow'] },
  { cls: 'summer', words: ['hot', 'heat', 'sun'] },
  { cls: 'travel', words: ['left', 'walked', 'journey', 'far'] },
  { cls: 'return', words: ['came back', 'returned'] },
  { cls: 'shelter', words: ['shelter', 'hut', 'roof', 'fire'] },
  { cls: 'tool', words: ['tool', 'knife', 'spear', 'ax'] },
  { cls: 'story', words: ['story', 'told', 'tale'] },
  { cls: 'song', words: ['song', 'sang', 'sing'] },
  { cls: 'gift', words: ['gift', 'gave', 'offered'] },
  { cls: 'theft', words: ['stole', 'took it', 'theft'] },
  { cls: 'lie', words: ['lied', 'lie', 'false'] },
  { cls: 'bond', words: ['bond', 'partner', 'wed'] },
  { cls: 'quarrel', words: ['quarrel', 'angry', 'shout'] },
  // P5.9 culture classes
  { cls: 'temple', words: ['temple', 'shrine'] },
  { cls: 'offering', words: ['offering', 'offered at', 'gift before', 'left a gift'] },
  { cls: 'defence', words: ['defended', 'defender', 'stood between', 'stepped before', 'stood against the mob'] },
  { cls: 'inscription', words: ['inscription', 'stele', 'tablet', 'carved marks', 'writing marks'] },
  { cls: 'split', words: ['new people', 'new home', 'left the people', 'left your people', 'split from'] },
  { cls: 'mob', words: ['mob', 'stones', 'crowd'] },
  { cls: 'messenger', words: ['messenger', 'speaks for the voice'] },
  { cls: 'idol', words: ['idol', 'figure', 'carved'] },
  { cls: 'prophecy', words: ['prophecy', 'foretold', 'sign'] },
  { cls: 'star', words: ['star', 'sky', 'night light'] },
  { cls: 'sighting', words: ['shape', 'pattern', 'mark'] },
  { cls: 'animal', words: ['deer', 'goat', 'wolf', 'herd'] },
  { cls: 'fish', words: ['fish', 'net', 'river catch'] },
  { cls: 'grain', words: ['grain', 'field', 'harvest'] },
  { cls: 'fire', words: ['fire burned', 'flame', 'embers'] },
  { cls: 'illness', words: ['sick', 'fever', 'ill'] },
  { cls: 'healing', words: ['healed', 'well again', 'medicine'] },
  { cls: 'dream', words: ['dream', 'slept and saw'] },
  { cls: 'words', words: ['word', 'name', 'spoke a new'] },
  { cls: 'stranger', words: ['stranger', 'other people', 'new face'] },
  { cls: 'work', words: ['worked', 'built', 'dug'] },
  { cls: 'rest', words: ['rested', 'sat', 'quiet day'] },
];

/** Whole words only: "ill" is not in "will", "ate" not in "late". */
const EVENT_WORDS = EVENT_CLASSES.map((e) => ({ cls: e.cls, words: new RegExp(`\\b(?:${e.words.join('|')})(?:s|es|d|ed|ing)?\\b`, 'i') }));

export interface EventRead {
  cls: string;
  side: '' | 'to_me' | 'by_me';
  /** the words of the sentence a line may use: {other}, {discovery} */
  slots: Record<string, string>;
}

/** What a sentence about something that happened says. */
export function readEvent(text: string): EventRead {
  for (const [cls, sentence, side = ''] of EVENT_SENTENCES) {
    const found = sentence.exec(text);
    if (found) return { cls, side, slots: { ...found.groups } };
  }
  return { cls: EVENT_WORDS.find((e) => e.words.test(text))?.cls ?? 'ordinary', side: '', slots: {} };
}

export function eventClassOf(text: string): string {
  return readEvent(text).cls;
}

export const EVENT_CLASS_NAMES = EVENT_CLASSES.map((e) => e.cls).concat('ordinary');

const VOICE_NAMES = ['Voice', 'Maker', 'the One Above', 'Sky-that-speaks', 'the Quiet One', 'the Hand'];

export function voiceNameFor(peopleName: string, peopleId: number): string {
  let h = peopleId * 7919;
  for (let i = 0; i < peopleName.length; i++) h = (h * 31 + peopleName.charCodeAt(i)) >>> 0;
  return VOICE_NAMES[h % VOICE_NAMES.length]!;
}

function words(text: string): string {
  return text.toLowerCase();
}

export function needOf(person: PersonContext): string {
  const text = words(person.needsText);
  for (const n of NEED_WORDS) if (text.includes(n)) return n;
  return 'content';
}

/** "wood (3), stone_knife (1)" as numbers. */
function carriesOf(inventoryText: string): Record<string, number> {
  return Object.fromEntries([...inventoryText.matchAll(/(\w+) \((\d+)\)/g)].map((m) => [m[1]!, Number(m[2])]));
}

export function moodBandOf(person: PersonContext): string {
  if (person.mood >= 30) return 'happy';
  if (person.mood >= -10) return 'steady';
  if (person.mood >= -50) return 'low';
  return 'wretched';
}

export function weatherOf(situationText: string): string {
  const t = situationText.toLowerCase();
  if (t.includes('storm')) return 'storm';
  if (t.includes('snow')) return 'snow';
  if (t.includes('rain')) return 'rain';
  if (t.includes('fog')) return 'fog';
  if (t.includes('drought')) return 'drought';
  if (t.includes('clear')) return 'clear';
  return 'cloudy';
}

export function timeOfDayOf(calendarText: string): string {
  const t = calendarText.toLowerCase();
  for (const w of ['morning', 'midday', 'afternoon', 'evening', 'night']) if (t.includes(w)) return w;
  return 'day';
}

export function seasonOf(calendarText: string): string {
  const t = calendarText.toLowerCase();
  for (const w of ['spring', 'summer', 'autumn', 'winter']) if (t.includes(w)) return w;
  return 'spring';
}

export function eraOf(person: PersonContext): string {
  if (person.knowledge.includes('WRITING')) return 'writing';
  if (person.knowledge.includes('FARMING') || person.knowledge.includes('POTTERY')) return 'farming';
  if (person.knowledge.length > 0) return 'settled';
  return 'foraging';
}

interface BeliefPayload {
  peopleId?: number;
  heardVoice?: boolean;
  faith?: number;
  stance?: number;
  awareness?: number;
  conception?: string;
}

export function faithBandOf(belief: BeliefPayload): string {
  if (!belief.heardVoice) return 'unknowing';
  if ((belief.faith ?? 0) < 20) return 'doubting';
  if ((belief.faith ?? 0) < 45) return 'low';
  if ((belief.faith ?? 0) < 70) return 'mid';
  return 'high';
}

/** C-NLU-R4: what the Creator's message asks of the listener (see nlu/intent.ts). */
export function intentOf(message: string): string {
  return understandIntent(message);
}

/** What the Creator's message is about, as a noun slot. */
export function creatorNounOf(message: string): string {
  const m = message.toLowerCase().match(/\b(river|water|fire|stone|tree|forest|mountain|sea|night|day|rain|wind|sun|moon|star|child|mother|father|food|grain|wolf|deer|goat|fish|bird|house|path|gift|rule|voice)\b/);
  return m ? m[1]! : '';
}

function relationshipOf(person: PersonContext, otherName: string): string {
  const text = person.relationshipsText;
  const idx = text.indexOf(otherName);
  if (idx < 0) return 'stranger';
  const around = text.slice(idx, idx + otherName.length + 20).toLowerCase();
  if (around.includes('partner')) return 'partner';
  if (around.includes('child')) return 'child';
  if (around.includes('parent')) return 'parent';
  if (around.includes('sibling') || around.includes('brother') || around.includes('sister')) return 'sibling';
  if (around.includes('rival')) return 'rival';
  return 'friend';
}

/** P5.9: topics with a live signal today — idols, temples, prophecies, mobs, splits, inscriptions, the messenger. */
const HOT_TOPIC_PATTERNS: Array<[string, RegExp]> = [
  ['idol', /\bidol\b|\bfigure\b|\bcarved\b/i],
  ['temple', /\btemple\b|\bshrine\b/i],
  ['offering', /\boffering\b|\boffered\b/i],
  ['prophecy', /\bprophec|\bforetold\b/i],
  ['mob', /\bmob\b|\bstones\b|\bcrowd\b/i],
  ['defence', /\bdefend|\bstood between\b|\bstood against\b/i],
  ['inscription', /\binscription\b|\bstele\b|\btablet\b/i],
  ['split', /\bnew home\b|\bleft your people\b|\bnew people\b|\bsplit\b/i],
  ['messenger', /\bmessenger\b/i],
  ['grief', /\b(?:is gone|died)\.$/],
];

function hotTopicsOf(req: MindRequest, person: PersonContext | null, memories: readonly MemoryItem[]): string[] {
  const out: string[] = [];
  const add = (t: string) => {
    if (t && !out.includes(t)) out.push(t);
  };
  if (Array.isArray(req.payload.hotTopics)) {
    for (const t of req.payload.hotTopics as unknown[]) if (typeof t === 'string') add(t);
  }
  if (person) {
    if (req.persons.some((p) => p.water)) add('great_water');
    for (const r of person.roles) {
      if (r === 'messenger') add('messenger');
      if (r === 'prophet') add('prophecy');
    }
  }
  for (const m of memories) {
    // only what happened today is on people's lips tonight
    if (req.createdTick - m.tick > TICKS_PER_DAY) continue;
    for (const [topic, re] of HOT_TOPIC_PATTERNS) if (re.test(m.text)) add(topic);
  }
  return out;
}

/** r5 C-CONVERSATION: a pronoun follow-up borrows the topic of the last question this person heard. */
function followUpFor(message: string, before: readonly string[]): AskedQuestion | null {
  const text = message.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const why = /^(?:and )?(?:why|how so|why not)$/.test(text);
  if (why) {
    for (let i = before.length - 1; i >= 0; i--) {
      if (/\b(?:believe|trust|faith|creator|voice|god)\b/i.test(before[i]!)) return { ask: 'belief' };
    }
    return null;
  }
  if (!/\b(?:she|her|he|him|they|them)\b/.test(text)) return null;
  if (!/\b(?:where|find|went|gone|is|are|live|living)\b/.test(text)) return null;
  for (let i = before.length - 1; i >= 0; i--) {
    const prior = before[i]!.toLowerCase();
    if (/\b(?:mother|mom|mum|mama)\b/.test(prior)) return { ask: 'kin_where', kin: 'mother' };
    if (/\b(?:father|dad|papa)\b/.test(prior)) return { ask: 'kin_where', kin: 'father' };
    if (/\b(?:parents?)\b/.test(prior)) return { ask: 'kin_where', kin: 'parents' };
    if (/\b(?:partner|wife|husband|spouse)\b/.test(prior)) return { ask: 'kin_where', kin: 'partner' };
    if (/\b(?:children|kids|child|son|daughter)\b/.test(prior)) return { ask: 'kin_where', kin: 'children' };
    if (/\b(?:siblings?|brothers?|sisters?)\b/.test(prior)) return { ask: 'kin_where', kin: 'siblings' };
    if (/\b(?:family|kin)\b/.test(prior)) return { ask: 'kin_where', kin: 'family' };
  }
  return null;
}

/** C-ASK: what the Creator plainly asks, and what is true. Babies do not answer questions. */
function plainAnswers(req: MindRequest, person: PersonContext | null, message: string): { answers: EcoAnswer[]; restIntent: string } {
  const facts = req.payload.facts as PersonFacts | undefined;
  if (!facts || !person || person.stage === 'infant') return { answers: [], restIntent: '' };
  const before = Array.isArray(req.payload.priorContacts) ? (req.payload.priorContacts as string[]) : [];
  let asked = asksIn(message, person.name, facts.about);
  if (asked.questions.length === 0) {
    const follow = followUpFor(message, before);
    if (follow) asked = { questions: [follow], rest: '' };
  }
  const nameBefore = before.some((text) => asksIn(text, person.name).questions.some((q) => q.ask === 'name' || q.ask === 'self'));
  const answers = answersTo(asked, person, facts, moodBandOf(person), nameBefore);
  return { answers, restIntent: answers.length > 0 && /\S\s+\S/.test(asked.rest) ? intentOf(asked.rest) : '' };
}

/** C-ECO-R6 §4 */
const aboutWater = (message: string): string => (!message ? '' : speaksOfFlood(message) ? 'great_water' : promisesNoFlood(message) ? 'no_flood' : asksToOpen(message) ? 'open_door' : '');

/** What some skills are called after "we learned"; the others are called by their name. */
const SKILL_WORDS: Partial<Record<string, string>> = { SPEAR: 'the spear', HUT: 'huts', DOMESTICATION: 'herding', RAFT: 'the raft' };
/** r5: the slot values that are about one person. Of two people who talk, each speaks of their own need and child. */
export function ownSlots(req: MindRequest, person: PersonContext): Record<string, string> {
  const slots: Record<string, string> = { name: person.name };
  const need = needOf(person);
  if (need !== 'content') slots.need = need;
  for (const [, name, kin] of person.relationshipsText.matchAll(/(?:^|; )(\S+) \((child|partner)\b/g)) slots[kin!] ??= name!;
  const { littleOnes } = req.payload;
  const little: unknown = Array.isArray(littleOnes) ? littleOnes[req.persons.indexOf(person)] : undefined;
  if (typeof little === 'string') slots.child = little;
  else if (little === null) delete slots.child;
  const discovery = person.knowledge[Math.abs(person.id * 13) % Math.max(1, person.knowledge.length)];
  if (discovery) slots.discovery = SKILL_WORDS[discovery] ?? discovery.toLowerCase().replace(/_/g, ' ');
  return slots;
}

/** Builds the read-only world view the engine may use (C-ECO pipeline step 1). */
export function extractFeatures(
  req: MindRequest,
  memories: readonly MemoryItem[],
  worldSeed: number,
  recent: RecentLines = NOTHING_RECENT,
): EcoWorldView {
  const person = req.persons[0] ?? null;
  const belief = (req.payload.belief ?? {}) as BeliefPayload;
  const situation = req.situation;
  const eventText = typeof req.payload.eventText === 'string' ? req.payload.eventText : '';
  const eventClassOverride =
    typeof req.payload.eventClass === 'string' && req.payload.eventClass ? req.payload.eventClass : null;
  const event = readEvent(eventText);
  const creatorMessage = typeof req.payload.creatorMessage === 'string' ? req.payload.creatorMessage : '';
  const other = req.persons[1] ?? null;
  const placeText = situation?.placeText ?? 'the island';
  const near = placeText.match(/near (.+)$/);
  const slots: Record<string, string> = {};
  if (person) {
    Object.assign(slots, ownSlots(req, person));
    if (other) slots.other = other.name;
    if (!slots.other && Array.isArray(req.payload.otherNames)) {
      const name = req.payload.otherNames.find((n): n is string => typeof n === 'string');
      if (name) slots.other = name;
    }
    if (typeof req.payload.targetName === 'string' && req.payload.targetName) slots.other = req.payload.targetName;
    if (typeof req.payload.defenderName === 'string' && req.payload.defenderName) slots.other = req.payload.defenderName;
    slots.place = placeText.replace(/^the /, '');
    if (near) slots.landmark = near[1]!;
    slots.voice_name = '';
    const memory = memories[0]?.text;
    if (memory) slots.event = clipText(memory, 70);
    if (eventText) slots.event = clipText(eventText, 70);
    Object.assign(slots, event.slots);
    const told = typeof req.payload.tellerVersion === 'string' ? req.payload.tellerVersion : '';
    if (told) slots.story_excerpt = clipText(told, 90);
    const noun = creatorNounOf(creatorMessage);
    if (noun) slots.creator_noun = noun;
  }
  if (situation) {
    slots.weather = weatherOf(situation.weatherText);
    slots.season = seasonOf(situation.calendarText);
  }
  const peopleId = belief.peopleId ?? 1;
  const peopleName = person?.peopleName ?? 'the people';
  const named = namedIn(eventText, creatorMessage, placeText, situation?.nearbyText ?? '');
  const view: EcoWorldView = {
    worldSeed,
    personId: person?.id ?? 0,
    personName: person?.name ?? 'someone',
    peopleId,
    profile: profileOf(person),
    faithBand: faithBandOf(belief),
    faith: typeof belief.faith === 'number' ? belief.faith : 0,
    stance: typeof belief.stance === 'number' ? belief.stance : 0,
    awareness: typeof belief.awareness === 'number' ? belief.awareness : 0,
    need: person ? needOf(person) : 'content',
    moodBand: person ? moodBandOf(person) : 'steady',
    weather: slots.weather ?? 'clear',
    season: slots.season ?? 'spring',
    timeOfDay: situation ? timeOfDayOf(situation.calendarText) : 'day',
    stage: person?.stage ?? 'adult',
    role: person?.roles[0] ?? 'none',
    era: person ? eraOf(person) : 'foraging',
    eventClass: eventClassOverride ?? event.cls,
    eventSide: event.side,
    intent: intentOf(creatorMessage),
    contact: typeof req.payload.contact === 'string' ? req.payload.contact : 'first',
    creatorMessage,
    ...plainAnswers(req, person, creatorMessage),
    creatorEntities: creatorEntitiesOf(req, creatorMessage),
    slots,
    recent,
    recentLines: Array.isArray(req.payload.recentLines) ? (req.payload.recentLines as string[]) : [],
    voiceName: voiceNameFor(peopleName, peopleId),
    exampleWords: Array.isArray(req.payload.exampleWords) ? (req.payload.exampleWords as string[]) : [],
    hotTopics: hotTopicsOf(req, person, memories),
    situation: typeof req.payload.situation === 'string' && req.payload.situation ? req.payload.situation : undefined,
    water: person?.water ?? '',
    about: aboutWater(creatorMessage),
    ...(eventText ? { eventText } : {}),
    ...(typeof req.payload.decision === 'string' && req.payload.decision
      ? { decision: req.payload.decision }
      : {}),
    ...(req.payload.chances && typeof req.payload.chances === 'object'
      ? {
          chances: Object.fromEntries(
            Object.entries(req.payload.chances as Record<string, unknown>)
              .filter(([, n]) => typeof n === 'number')
              .map(([k, n]) => [k, n as number]),
          ),
        }
      : {}),
    named,
    known: knownTo(person, named),
    carries: person ? carriesOf(person.inventoryText) : {},
  };
  // the voice name is per people, never global
  if (slots.voice_name !== undefined) slots.voice_name = view.voiceName;
  return view;
}

export { relationshipOf };
