import { TICKS_PER_DAY } from '@qh/contracts';
import type { MemoryItem, MindRequest, PersonContext } from '@qh/contracts';
import type { EcoWorldView } from './types.js';
import { profileOf } from './profiles.js';
import { entitiesIn } from './nlu/entities.js';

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

/** 40 event classes (C-ECO); first match wins. */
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

export function eventClassOf(text: string): string {
  const lower = text.toLowerCase();
  for (const e of EVENT_CLASSES) if (e.words.some((w) => lower.includes(w))) return e.cls;
  return 'ordinary';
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

/** Basic ordered intent rules; P4.9 broadens the pattern lists. */
export function intentOf(message: string): string {
  const t = message.toLowerCase().trim();
  if (!t) return 'unclear';
  // A long stretch of abstraction with no second person and no question is
  // understood only in part (C-ECO's in-character comprehension).
  if (t.split(/\s+/).length > 18 && !/\byou\b/.test(t) && !/\?$/.test(t)) return 'unclear';
  const rules: Array<[string, RegExp[]]> = [
    ['apology', [/\bsorry\b/, /\bapologi[sz]e\b/, /\bforgive\b/, /\bpardon\b/, /\bregret\b/]],
    ['comfort', [
      /\b(do not|don't|dont) (be afraid|fear|worry)\b/,
      /\b(fear not|be calm|be still|be at peace)\b/,
      /\bnot alone\b/, /\bnot angry\b/, /\bi am with you\b/,
      /\b(you are|feel|seems?) (sad|afraid|scared|worried|grieving|in pain)\b/,
      /\bgrief\b/, /\bsad\b/, /\bcomfort\b/, /\bsoothe\b/,
      /\byour (pain|grief|fear) will (ease|pass|end|heal)\b/,
    ]],
    ['greeting', [
      /^\s*(hi|hello|hey|greetings|good (morning|afternoon|evening|day))\b/,
      /\bi am here\b/, /\bdo you hear\b/, /\bcan you hear\b/, /\bhear me\b/,
    ]],
    ['praise_blessing', [
      /\bwell done\b/, /\bpleased\b/, /\bbless(ed|ing)?\b/, /\byou are good\b/,
      /\bthank(s| you)?\b/,
      /\byou (have )?(done|did) (well|good|wonderfully|great|finely|enough)\b/,
      /\b(wonderful|excellent|faithful|worthy)\b/, /\bpraise\b/,
    ]],
    ['rebuke_threat', [
      /\bpunish\w*\b/, /\byou have failed\b/,
      /\b(am|i'm|is) (angry|furious|wrathful|displeased)\b/,
      /\b(angry|furious|wrathful)\b/,
      /\bi will (send|smite|strike|curse|destroy|flood|punish|bring)\b/,
      /\bif you (keep|continue|do not|don't|refuse)\b.*\b(will|punish|flood|wrath|destroy)\b/,
      /\bkeep (fighting|lying|stealing|sinning|turning|refusing)\b/,
      /\b(threat|warn)\b/,
    ]],
    ['other_gods', [
      /\bother gods\b/, /\bidols?\b/, /\bother powers\b/,
      /\b(spirit|spirits|god|gods|goddess|deity|deities|shrine|shrines)\b/,
      /\bworship\b/, /\bbow to\b/, /\bcarved\b/,
    ]],
    ['test_of_faith', [
      /\bwould you\b/, /^if i\b/, /\bif i asked\b/,
      /\bdo you (trust|believe|love|follow|obey|serve) me\b/,
      /\b(would|will) you\b.*\b(leave|go|follow|die|give|walk|stand|obey|trust|sacrifice)\b/,
      /\benough to\b/,
    ]],
    ['revelation', [
      /\bhidden\b/, /\binside\b/, /\bunder the\b/, /\bbeneath\b/, /\bunderneath\b/,
      /\bburied\b/, /\bsecret\b/, /\breveal\b/, /\bstone that i should\b/,
    ]],
    ['ask_prayer_or_tell_others', [
      /\bpray\w*\b/,
      /\btell (them|the others|your|his|her|their|all|everyone|people|others|brothers|sisters|friends|neighbou?rs)\b/,
      /\bspread the word\b/, /\bspread my\b/, /\bspeak of me\b/, /\bcall on me\b/,
      /\bshare my words\b/,
    ]],
    ['commandment', [
      /\bnever\b/, /\balways\b/, /\b(do not|don't|dont)\b/, /\bmust not\b/,
      /\bmust never\b/, /\bshall not\b/, /\bshould not\b/, /\byou (must|shall|should)\b/,
      /\bnot forget\b/, /\byou shall not\b/, /\bforbidden\b/,
    ]],
    ['command', [
      /^\s*(go|take|bring|build|find|leave|come|make|tell me|gather|dig|lead|carry|keep|hold|walk|climb|fetch|cut|plant|clear|watch|stay|wait|give|put|set|open|close|call|follow|stand|sit|rise|speak|teach|show|guard|protect|share|help|send|choose|pick|fill|light|eat|drink|sleep|rest|run|return|search|look|listen|remember|forget|write|mark|carve|bury|hide|seek)\b/,
    ]],
    ['life_question', [
      /\bhow are the\b/, /\bhow (is|are) your\b/,
      /\b(food|partner|children|child|pain|hurt|ache|sick|health|body|back|family|home|harvest)\b/,
      /\bdo you have (enough|any)\b/, /\bwhere does the pain\b/,
      /\bdoes .* (still )?(hurt|ache)\b/,
    ]],
    ['small_talk', [
      /\bhow are you\b/,
      /\b(nice|good|fine|mild|lovely|bad|terrible|cold|warm|hot|cool) (weather|day|morning|evening)\b/,
      /\bweather (is|today|looks)\b/, /\bdays grow\b/, /\bmild for the season\b/,
      /\b(what|which) (songs?|music|games?|stories?|foods?)\b/,
      /\b(sing|dance|play|hobby|favorite|favourite)\b/, /\bisn't it\b/,
      /\bchat\b/, /\bsmall talk\b/,
    ]],
    ['origin_question', [
      /\bwho (made|created|formed)\b/, /\bwho are you\b/, /\bwhere did\b/,
      /\bwhere (do|does) .* come from\b/, /\bwhy is there\b/, /\bwhat is the meaning\b/,
      /\bhow (do|did) (you think|you believe|.*people).*\b(began|begin|started|start|came|come|formed|created|made)\b/,
      /\bhow (did|do) .*\b(begin|began|start|started|come from|form|formed|created|made)\b/,
      /\bwhat (do you (believe|think)|do you think).*\b(made|created|formed|began|started)\b/,
    ]],
    ['prophecy', [
      /\brain will\b/, /\bwind will\b/, /\bstorm will\b/, /\bweather will\b/,
      /\bin \d+ (days|nights|weeks)\b/,
      /\bbefore the (week|moon|morning|night|season|harvest)\b/,
      /\bwill (rise|fall|stop|turn|come|end|break|return|begin|last)\b/,
      /\b(rain|wind|storm|weather|sky|flood|winter|summer|season|sun|moon)\b.*\b(coming|approaching|tomorrow|soon|will)\b/,
      /\b(coming|approaching)\b.*\b(tomorrow|soon|from the|within)\b/, /\btomorrow\b/,
    ]],
    ['identity_claim', [
      /\bi am the (maker|one who|ground|light|creator|source|beginning)\b/,
      /\bi'm the (maker|one who|ground|light|creator|source|beginning)\b/,
      /\bi (made|shaped|created|formed|fashioned|built|set)\b/,
      /\bmy hand\b.*\b(made|shaped|created|formed|fashioned|built|set)\b/,
      /\byou were made\b/, /\bi am the one who\b/,
    ]],
  ];
  for (const [intent, patterns] of rules) if (patterns.some((p) => p.test(t))) return intent;
  if (/\?$/.test(t)) return 'origin_question';
  return 'unclear';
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

/** Builds the read-only world view the engine may use (C-ECO pipeline step 1). */
export function extractFeatures(
  req: MindRequest,
  memories: readonly MemoryItem[],
  worldSeed: number,
): EcoWorldView {
  const person = req.persons[0] ?? null;
  const belief = (req.payload.belief ?? {}) as BeliefPayload;
  const situation = req.situation;
  const eventText = typeof req.payload.eventText === 'string' ? req.payload.eventText : '';
  const eventClassOverride =
    typeof req.payload.eventClass === 'string' && req.payload.eventClass ? req.payload.eventClass : null;
  const creatorMessage = typeof req.payload.creatorMessage === 'string' ? req.payload.creatorMessage : '';
  const other = req.persons[1] ?? null;
  const placeText = situation?.placeText ?? 'the island';
  const near = placeText.match(/near (.+)$/);
  const slots: Record<string, string> = {};
  if (person) {
    slots.name = person.name;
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
    slots.need = needOf(person);
    const parentOrChild =
      person.relationshipsText
        .split(';')
        .map((s) => s.trim())
        .find((s) => /\((child|parent|partner)\)/.test(s)) ?? '';
    const relName = parentOrChild.split(' ')[0];
    if (/\(child\)/.test(parentOrChild) && relName) slots.child = relName;
    if (/\(partner\)/.test(parentOrChild) && relName) slots.partner = relName;
    const discovery = person.knowledge[Math.abs(person.id * 13) % Math.max(1, person.knowledge.length)];
    if (discovery) slots.discovery = discovery.toLowerCase().replace(/_/g, ' ');
    const memory = memories[0]?.text;
    if (memory) slots.event = memory.length > 70 ? `${memory.slice(0, 67)}…` : memory;
    if (eventText) slots.event = eventText.length > 70 ? `${eventText.slice(0, 67)}…` : eventText;
    const told = typeof req.payload.tellerVersion === 'string' ? req.payload.tellerVersion : '';
    if (told) slots.story_excerpt = told.length > 90 ? `${told.slice(0, 87)}…` : told;
    const noun = creatorNounOf(creatorMessage);
    if (noun) slots.creator_noun = noun;
  }
  if (situation) {
    slots.weather = weatherOf(situation.weatherText);
    slots.season = seasonOf(situation.calendarText);
  }
  const peopleId = belief.peopleId ?? 1;
  const peopleName = person?.peopleName ?? 'the people';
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
    eventClass: eventClassOverride ?? eventClassOf(eventText),
    intent: intentOf(creatorMessage),
    contact: typeof req.payload.contact === 'string' ? req.payload.contact : 'first',
    creatorMessage,
    creatorEntities: creatorEntitiesOf(req, creatorMessage),
    slots,
    recentFragments: Array.isArray(req.payload.recentFragments) ? (req.payload.recentFragments as string[]) : [],
    recentLines: Array.isArray(req.payload.recentLines) ? (req.payload.recentLines as string[]) : [],
    voiceName: voiceNameFor(peopleName, peopleId),
    exampleWords: Array.isArray(req.payload.exampleWords) ? (req.payload.exampleWords as string[]) : [],
    hotTopics: hotTopicsOf(req, person, memories),
    situation: typeof req.payload.situation === 'string' && req.payload.situation ? req.payload.situation : undefined,
  };
  // the voice name is per people, never global
  if (slots.voice_name !== undefined) slots.voice_name = view.voiceName;
  return view;
}

export { relationshipOf };
