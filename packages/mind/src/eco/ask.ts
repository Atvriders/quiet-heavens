import type { Discovery, NamedPerson, PersonContext, PersonFacts } from '@qh/contracts';
import { doingText, hereText, homeText, listOf, numberWord } from '../facts.js';
import { DISCOVERY_WORDS } from '../prompts/persona.js';
import { wordsOf } from './nlu/intent.js';

/**
 * C-ASK: a plain question gets a plain and true answer, without any AI. asksIn finds the questions, answersTo looks up what is
 * true, and the engine says one of the written lines for it (corpus part REPLY/answer, `when.ask` and `when.state`).
 */

/** Every question and what can be true about it. */
export const ASK_STATES = {
  name: ['first', 'again'],
  age: ['any'],
  hungry: ['yes', 'some', 'no'],
  thirsty: ['yes', 'some', 'no'],
  tired: ['yes', 'some', 'no'],
  cold: ['yes', 'some', 'no'],
  ill: ['ill', 'weak', 'well'],
  afraid: ['yes', 'no'],
  lonely: ['yes', 'no'],
  need: ['hungry', 'thirsty', 'tired', 'cold', 'ill', 'lonely', 'afraid', 'nothing'],
  doing: ['busy', 'asleep', 'idle'],
  where: ['any'],
  home: ['roof', 'open'],
  partner: ['yes', 'lost', 'none', 'young'],
  children: ['one', 'some', 'lost', 'none', 'young'],
  parent: ['alive', 'dead', 'none'],
  parents: ['alive', 'mixed', 'dead', 'none'],
  family: ['none'],
  siblings: ['some', 'lost', 'none'],
  friends: ['some', 'none'],
  rivals: ['some', 'none'],
  whereabouts: ['self', 'near', 'away', 'stranger', 'dead'],
  about: ['self', 'partner', 'child', 'parent', 'sibling', 'friend', 'known', 'rival', 'stranger', 'dead'],
  mood: ['happy', 'steady', 'low', 'wretched', 'hungry', 'thirsty', 'tired', 'cold', 'ill', 'lonely', 'afraid'],
  people: ['any'],
  count: ['many', 'alone'],
  food: ['yes', 'no'],
  knows: ['some', 'none'],
  pregnant: ['yes', 'no'],
  // ext: r5 C-CONVERSATION — questions about the day, plans, belief, promises and memory
  today: ['some', 'none'],
  tomorrow: ['planned', 'none'],
  ambition: ['some', 'none'],
  fear: ['something', 'none'],
  events: ['some', 'none'],
  creator_told: ['some', 'none'],
  promise: ['open', 'kept', 'broken', 'none'],
  prediction: ['open', 'fulfilled', 'failed', 'none'],
  belief: ['faith', 'doubt', 'none'],
  teacher: ['some', 'none'],
  can: ['yes', 'no'],
  occupation: ['any'],
  kin_where: ['alive', 'dead', 'none'],
  dead: ['some', 'none'],
} as const satisfies Record<string, readonly string[]>;
export type Ask = keyof typeof ASK_STATES;

/** What the answer to one question is; `slots` are the words that go into the written line. */
export interface EcoAnswer {
  ask: Ask;
  state: string;
  slots: Record<string, string>;
}

// ---- the questions, on words without marks, contractions, greetings and small words ------------------------------------

const PARTNER = '(?:partner|wife|husband|spouse|mate|lover|sweetheart|beloved)';
const CHILDREN = '(?:children|child|kids?|little ones?|bab(?:y|ies)|offspring)';
const MOTHER = '(?:mother|mom|mum|mama)';
const FATHER = '(?:father|dad|papa)';
const PARENTS = `(?:parents|${MOTHER} (?:and|or) (?:your )?${FATHER}|${FATHER} (?:and|or) (?:your )?${MOTHER})`;
const SIBLINGS = '(?:siblings?|brothers? (?:and|or) (?:any |a )?sisters?|sisters? (?:and|or) (?:any |a )?brothers?)';
const PEOPLE = '(?:people|tribe|clan|group)';
const ONE = '(?:anyone|anybody|someone|somebody)';
const THING = '(?:anything|something)';
const HAVE = '(?:do you have|have you|have you got)';
const FINE = '(?:well|ok|okay|alright|fine|good|better|happy|sad|unhappy|content|glad|miserable|cheerful|upset|satisfied|at peace)';

const kin = (word: string): string[] => [
  `(?:who|what) (?:is|was|are|were) (?:the names? of )?your ${word}`,
  `what (?:is|was|are|were) your ${word}(?:'s?|s) names?`,
  `${HAVE} (?:a |any )?${word}`,
  `do you (?:remember|know|miss|love) your ${word}`,
  `(?:is|are) your ${word} (?:alive|dead|living|gone)`, `what happened to your ${word}`,
  `how (?:is|are) your ${word}`,
  `(?:tell me |what |how )?about your ${word}`,
];

type Question = Ask | 'mother' | 'father' | 'self';
const QUESTIONS: ReadonlyArray<readonly [Question, readonly string[]]> = [
  ['name', [
    'what (?:is|was) your name', 'what are your names', 'your name(?: is)?', 'what are you called', 'how are you called', 'who are you',
    'what (?:do|does|should|shall|can|may|must) (?:they|people|others|everyone|i|we|your people) call you',
    `${HAVE} a name`, 'do you know your name', '(?:may|can|could) i (?:know|have|ask|hear) your name', '(?:give me|say) your name',
    'what name (?:do you (?:have|bear|carry|go by)|were you given|did they give you)', 'name yourself',
  ]],
  ['self', ['tell me (?:something |more |a (?:little |bit |little bit ))?about (?:you|yourself)', '(?:introduce|describe) yourself']],
  ['age', [
    'how old are you', 'what is your age', 'what age are you', 'your age', 'are you (?:old|young)', 'how long have you (?:lived|been alive)',
    'how many (?:winters|summers|years|springs|autumns|seasons)(?: old)? (?:are you|do you have|have you(?: (?:seen|lived|known|had|counted))?)', 'when were you born',
    'are you (?:a |an )?(?:child|kid|baby|adult|elder|elderly|grown up|old (?:man|woman|person)|young (?:man|woman|person))',
  ]],
  ['hungry', [
    'are you (?:not )?(?:hungry|starving|starved|famished|peckish|full|fed|well fed)', 'how hungry are you', 'do you go hungry',
    `(?:do you (?:feel|need|want)|would you like) (?:hungry|hunger|(?:some |any )?food|to eat|${THING} to eat|a meal)`,
    `have you (?:eaten|had (?:food|${THING} to eat|enough to eat))(?: enough| well| ${THING})?`, `did you eat(?: enough| well| ${THING})?`,
    'is your (?:belly|stomach|tummy) (?:empty|full)',
  ]],
  ['thirsty', [
    'are you (?:not )?(?:thirsty|parched)', 'how thirsty are you', 'do you feel thirsty',
    `(?:do you (?:need|want|have)|would you like) (?:enough |any |some )?(?:water|a drink|to drink|${THING} to drink)`, 'have you (?:had )?(?:enough )?(?:water|to drink)',
    'have you drunk(?: enough)?',
  ]],
  ['tired', [
    'are you (?:not )?(?:feeling )?(?:tired|weary|sleepy|exhausted|worn out|rested|well rested)', 'how tired are you',
    'do you feel (?:tired|weary|sleepy|rested)', '(?:do you (?:need|want)|would you like) (?:to )?(?:a |some )?(?:rest|sleep)',
    '(?:have you|did you|do you) (?:slept|rested|sleep|rest)(?: enough| well)?', 'how did you sleep',
  ]],
  ['cold', [
    'are you (?:not )?(?:feeling )?(?:cold|freezing|chilly|warm|warm enough|shivering)', 'how cold are you', 'do you feel (?:cold|warm|the cold)',
    'is it (?:cold|warm|freezing)(?: here| there| where you are)?',
  ]],
  ['ill', [
    'have you (?:just )?been (?:hurt|injured|wounded)',
    'are you (?:not )?(?:feeling )?(?:ill|sick|hurt|injured|wounded|unwell|healthy|in pain|in good health|hurting|suffering)',
    `do you (?:hurt|suffer|have (?:any )?pain|have a fever|feel (?:any )?pain|feel (?:ill|sick|unwell|healthy))`,
    `does (?:it|${THING}|your body) hurt(?: you)?`, `is ${THING} hurting(?: you)?`, 'how is your (?:health|body)', 'what hurts(?: you)?', 'where (?:does it hurt|are you hurt)',
  ]],
  ['afraid', [
    `are you (?:not )?(?:feeling )?(?:afraid|scared|frightened|terrified|worried|nervous|safe|in danger)(?: of ${THING})?`,
    'do you feel (?:afraid|scared|frightened|safe|fear)', `do you fear ${THING}`, 'how (?:afraid|scared) are you',
  ]],
  ['fear', [
    'what are you (?:afraid|scared|frightened) of(?: most| the most)?',
    'what (?:do you fear|scares you|frightens you)(?: most| the most)?',
    'what is your (?:greatest |biggest |worst )?(?:fear|terror)', 'what are your (?:fears|worries)',
  ]],
  ['lonely', [
    'are you (?:not )?(?:feeling )?(?:lonely|alone|all alone|on your own|by yourself)', 'do you (?:feel|get) (?:lonely|alone)', `${HAVE} ${ONE} to talk to`,
    'do you live (?:alone|on your own|by yourself)',
  ]],
  ['need', [
    'what (?:do you|is it you|is it that you) (?:need|want|lack)(?: most| the most)?(?: from me| of me| me to do)?', 'what would you like(?: most)?(?: from me| me to do)?',
    `(?:do you (?:need|want|lack)|would you like) (?:${THING}|help|my help|any help|a hand)(?: from me)?`, 'do you have (?:all|everything)(?: that)? you need',
    'do you (?:need|want) me to help(?: you)?', `is there ${THING}(?: that)? (?:you (?:need|want|lack)|i can (?:do|give|bring|send|get)(?: for)?(?: you)?)`,
    'what (?:can|could|may|should|shall) i (?:do|give|bring|send|get)(?: for)?(?: you)?', '(?:how )?(?:can|could|may|shall|should) i help(?: you)?',
    'what would help(?: you)?', `are you in need(?: of ${THING}| of help)?`,
  ]],
  ['doing', [
    'what are you (?:doing|up to|working on|busy with|making|building)', 'what have you been (?:doing|up to)', 'what do you do(?: all day)?',
    'what (?:work|job) do you do', 'what is your (?:work|job|trade|task)',
    'are you (?:busy|working|sleeping|asleep|awake|resting)', 'where are you (?:going|headed|heading|walking|off to)',
  ]],
  ['today', [
    'what did you do(?: this morning| this afternoon)?', 'what have you done(?: today)?',
    'how did you spend (?:your )?day', 'what did you spend (?:your )?day (?:on|doing)', 'how has your day gone',
  ]],
  ['tomorrow', [
    'what (?:will|would) you (?:do|be doing) tomorrow', 'what are you (?:going to |planning to )?(?:do|be doing) tomorrow',
    'what do you (?:intend|plan|hope) to do tomorrow', 'what is your plan for tomorrow', 'what are your plans for tomorrow',
    'what will tomorrow bring', 'tomorrow',
  ]],
  ['ambition', [
    'what do you (?:want|hope|wish) to (?:do|become|be)(?: with your life| one day| in life)?',
    'what are your (?:dreams|ambitions|hopes|goals)', 'what is your (?:dream|ambition|goal|hope)', 'what do you hope for(?: in the future)?',
    'what would you like to (?:do|become|be)(?: one day| in the future)', 'where do you see yourself(?: in the future)?',
  ]],
  ['occupation', [
    'what is your (?:occupation|profession|craft|vocation)', 'what do you do for (?:a living|work|your living)',
    'how do you make a living', 'how do you earn your bread', 'what is your daily work',
  ]],
  ['where', ['where are you', 'where (?:can|do) i find you', 'where are you (?:standing|sitting|right)']],
  ['home', [
    'where do you (?:live|sleep|stay|dwell)', 'where (?:is|are) your (?:home|house|hut|village|bed|shelter|camp)', 'where is home', 'where do your people live',
    `what is your village(?: called|'?s? name)`, 'what is the name of your village', 'does your village have a name', '(?:what|which) village (?:are you from|do you live in)',
    '(?:tell me |what )?about your (?:home|house|village)', 'where (?:are you|do you come) from', 'is this your (?:home|house|hut|village|camp)', 'do you (?:live|sleep) (?:under a roof|in a (?:house|hut)|outside|in the open|under the (?:sky|stars))',
    `${HAVE} (?:a |any |some )?(?:home|house|hut|roof|shelter|place to (?:sleep|live|stay)|somewhere to (?:sleep|live|stay))(?: over your head| of your own)?`,
  ]],
  ['partner', [
    ...kin(PARTNER), 'are you (?:married|wed|bonded|in love|single|taken)', `are you with ${ONE}`, 'who are you (?:married|bonded|wed) to',
    'who do you love(?: most| the most| best)?', `do you love ${ONE}`, `is there ${ONE}(?: that| who)? you love`, `have you found (?:love|${ONE}|a ${PARTNER})`,
  ]],
  ['children', [
    ...kin(CHILDREN), `${HAVE} (?:any |a |some )?${CHILDREN} of your own`, `how many ${CHILDREN} (?:do you have|have you|have you got)`,
    `what are your ${CHILDREN} (?:called|named)`, `are you a (?:${MOTHER}|${FATHER}|parent)`,
  ]],
  ['parents', kin(PARENTS)],
  ['mother', kin(MOTHER)],
  ['father', kin(FATHER)],
  ['family', [...kin('family'), 'do you belong to a family', 'who are your kin', 'how (?:big|large) is your family', 'who (?:do you live|lives) with(?: you)?']],
  ['siblings', [...kin(SIBLINGS), `how many ${SIBLINGS} (?:do you have|have you|have you got)`, 'are you an only child']],
  ['friends', [
    'who (?:is|are) your (?:best |closest |dearest |good |close )?friends?', `${HAVE} (?:any |a |many |some )?(?:best |close |good )?friends?`,
    'how many friends do you have', 'who do you (?:like|trust|talk to)(?: most| the most| best)?', 'who are you (?:close|closest) to', 'who is closest to you',
    `do you (?:like|trust) ${ONE}`, '(?:tell me )?about your friends',
  ]],
  ['rivals', [
    'who (?:do you|do you not|do not you) (?:hate|dislike|despise|distrust|like|trust)(?: most| the most)?', `do you (?:hate|dislike|despise) ${ONE}`,
    `${HAVE} (?:any |an |a |many )?(?:enemy|enemies|rivals?|foes?)`, 'who (?:is|are) your (?:enemy|enemies|rivals?|foes?)',
    `is there ${ONE}(?: that| who)? you (?:hate|dislike|do not (?:like|trust))`, `are you angry (?:with|at) ${ONE}`,
  ]],
  ['about', [
    'do you (?:love|like|know|trust|hate|dislike|miss|remember|respect|care for|care about|get along with|talk to) <x>', 'have you met <x>',
    'who (?:is|was) <x>(?: to you)?', 'what do you (?:think|feel) (?:of|about|for) <x>', 'how do you feel about <x>', 'what is <x> (?:like|to you)',
    '(?:tell me |what |how )?about <x>', 'how is <x>(?: doing| feeling)?', 'is <x> (?:alive|dead|gone|kind|good|nice|ok|okay|alright|well|fine|safe)(?: to you)?',
    'is <x> (?:your|a) (?:good |best )?(?:friend|partner|wife|husband|mate|love|child|son|daughter|mother|father|parent|brother|sister|sibling|enemy|rival)(?: of yours)?',
    'are you (?:friends with|fond of|close to|in love with|angry (?:with|at)|related to|married to|bonded to) <x>',
    'are you and <x> (?:friends|close|enemies|rivals|partners|in love|related|married|together)',
  ]],
  ['whereabouts', ['where (?:is|was) <x>', 'where did <x> go', 'where has <x> gone', 'do you know where <x> is', 'is <x> (?:here|there|near|nearby|with you|around)', 'have you seen <x>']],
  ['mood', [
    'how are you(?: all)?(?: doing| feeling| faring| keeping| getting on| holding up)?', 'how are things(?: going)?(?: with you)?', 'what is (?:wrong|the matter)(?: with you)?', 'how do you (?:feel|do|fare)', 'how have you been', 'what (?:do you feel|are you feeling)',
    'what is up', 'how goes (?:it|life)', '(?:did you have|have you had|are you having) a (?:good|nice) (?:day|night|morning|evening)', `is ${THING} wrong(?: with you)?`,
    'how is (?:it|it going|everything|(?:your )?(?:life|day|morning|evening|heart|mood))(?: going)?', 'how (?:was|has|did) your (?:day|night|morning)(?: been| go)?',
    'do you like (?:it here|living here|this place|this island|your life)', `are you (?:not )?(?:feeling |doing )?${FINE}(?: here| there)?(?: with your life)?`, `do you feel ${FINE}`, `you ${FINE}`, 'are you angry',
    'is (?:everything|all|life) (?:well|alright|ok|okay|good|fine)(?: with you| for you| to you)?',
  ]],
  ['people', [
    `what (?:are|is) your ${PEOPLE} called`, `what is the name of your ${PEOPLE}`, `what is your ${PEOPLE}'s name`, `do your people have a name`, 'who are your people',
    'what (?:is|are) your (?:tribe|clan|people)', `(?:tell me |what )?about your ${PEOPLE}`, 'what do (?:you|your people) call (?:yourselves|themselves|your people|your tribe)', '(?:what|which) (?:people|tribe|clan) (?:are you(?: from| of)?|do you belong to)',
  ]],
  ['count', [
    'how many (?:of you |people |others )?(?:are|live) (?:there|here|you|left|with you)', 'how many of you are there', 'how many are (?:there of you|your people)',
    `how many (?:of you |people )?(?:are|live) in your (?:village|${PEOPLE})`, `how (?:big|large) is your (?:village|${PEOPLE})`, 'are there (?:many|others)(?: of you| like you)?',
    'are you the only (?:one|human|person)(?: here| there| left| alive)?', `is (?:there )?${ONE} (?:else )?(?:here|there|around|left|alive|with you)`, `is there ${ONE} else`,
  ]],
  ['food', [
    `${HAVE} (?:any |enough |some )?(?:food|to eat)`, `${HAVE} ${THING} to eat`, 'do you (?:get|find) enough(?: food)?(?: to eat)?',
    'is there (?:any |enough |some )?(?:food|to eat)(?: for you| left)?', 'how much food do you have',
  ]],
  ['knows', [
    'what (?:can|could) you (?:do|make)', 'what do (?:you|your people) know(?: how to (?:do|make))?', 'what have (?:you|your people) learned', 'what are you good at',
    'what skills do you have', 'what are your (?:skills|talents|abilities|crafts)', 'what are you able to do',
  ]],
  ['pregnant', ['are you (?:pregnant|with child|expecting)', 'are you (?:having|carrying|going to have) a (?:baby|child)', 'is there a (?:baby|child) (?:coming|on the way)']],
  ['belief', [
    'what do you believe', 'what are your (?:beliefs?|faith)', 'tell me about your (?:beliefs?|faith)',
    'what is your faith', 'do you have faith', 'do you believe me', 'do you trust me',
    'why (?:do|did|will) (?:not )?you (?:not )?(?:believe|trust) (?:me|my words|what i say|the voice|in me)',
    'why (?:do|did|will) you (?:not )?(?:believe|trust) (?:me|my words|what i say|the voice|in me)',
  ]],
  ['events', [
    'what (?:has )?happened(?: to (?:your )?(?:village|people|home|family|kin)| here| around here)?',
    'what (?:important |big |great )?(?:thing|event|news|events|things) (?:has |have )?happened(?: [a-z0-9 ]{0,30})?',
    'what (?:is |was )?the most important (?:thing|event) (?:that )?(?:has |have )?happened(?: [a-z0-9 ]{0,30})?',
    'tell me what happened(?: [a-z0-9 ]{0,30})?', 'what do you remember(?: most)?', 'what is the news(?: of your people)?',
  ]],
  ['creator_told', [
    'what did (?:the )?(?:creator|voice|god|maker) (?:previously |first |originally |last |once |earlier |before )?(?:tell|say to|speak to) you(?: [a-z0-9 ]{0,30})?',
    'what have i told you(?: [a-z0-9 ]{0,20})?', 'what did i tell you(?: [a-z0-9 ]{0,20})?',
    'what has (?:the )?(?:voice|creator) said to you(?: [a-z0-9 ]{0,20})?',
    'do you remember (?:what|the words) i (?:told|said)(?: to you)?', 'what did you hear from (?:me|the creator|the voice)',
  ]],
  ['dead', [
    'who (?:died|has died|have died|is dead|are dead)', 'which of your (?:family|people|kin) (?:died|has died)',
    'did (?:anyone|any of your (?:family|people|kin)) die', 'has anyone died', 'tell me about (?:your )?dead',
    'who did you lose', 'who have you lost', 'what happened to (?:the )?dead', 'who is gone',
  ]],
  ['promise', [
    'do you remember what i promised(?: you)?', 'do you remember (?:the|my|our|any) promise',
    'what did i promise(?: you)?', 'what have i promised(?: you)?', 'what was my promise(?: to you)?',
    'did i keep my (?:promise|word)', 'have i kept my (?:promise|word)', 'what happened to my promise',
  ]],
  ['prediction', [
    'did your (?:prediction|prophecy|foretelling|vision) (?:come true|happen|prove true|prove right|come to pass)',
    'has your (?:prediction|prophecy|foretelling|vision) (?:come true|happened|proved true|come to pass)',
    'was your (?:prediction|prophecy|vision) (?:right|true|fulfilled|correct)',
    'what happened to your (?:prediction|prophecy|vision)', 'did what you (?:foretold|predicted|prophesied) (?:come true|happen)',
    'what did you (?:foretell|prophesy|predict)', 'what was your (?:prediction|prophecy)',
  ]],
  ['teacher', [
    'who (?:taught|showed) you(?: [a-z0-9]+){0,6}', 'where did you learn(?: [a-z0-9]+){0,6}',
    'who was your teacher', 'who told you how to(?: [a-z0-9]+){0,4}',
  ]],
  ['can', [
    '(?:can|could) you (?:make|build|craft|do|start|light|grow|plant|farm|fish|hunt|cook|carve|weave|write|read|heal|keep|raise|count|dig|cut|shape|swim|sail)(?: (?:a |an |the )?[a-z0-9 ]{0,40})?',
    'do you know how to (?:make|build|craft|do|start|light|grow|plant|farm|fish|hunt|cook|carve|weave|write|read|heal|keep|raise|count|dig|cut|shape|swim|sail)(?: (?:a |an |the )?[a-z0-9 ]{0,40})?',
    'are you able to (?:make|build|craft|do|start|light|grow|plant|farm|fish|hunt|cook|carve|weave|write|read|heal|keep|raise|count|dig|cut|shape|swim|sail)(?: (?:a |an |the )?[a-z0-9 ]{0,40})?',
    'have you learned (?:how )?to (?:make|build|craft|do|start|light|grow|plant|farm|fish|hunt|cook|carve|weave|write|read|heal|keep|raise|count|dig|cut|shape|swim|sail)(?: (?:a |an |the )?[a-z0-9 ]{0,40})?',
  ]],
  ['kin_where', [
    'where (?:is|was|are|were) your (?:mother|mom|mum|mama|father|dad|papa|parents|partner|wife|husband|spouse|child|son|daughter|children|kids|siblings?|brother|sister|family)',
    'where (?:does|do|did) your (?:mother|father|partner|child|children|family|parents|siblings?) live',
  ]],
];
const READERS = QUESTIONS.map(([ask, forms]) => [ask, new RegExp(`^(?:${forms.join('|')})$`)] as const);
/** These are about somebody the message names, who stands in the forms as <x>. */
const ABOUT = READERS.filter(([ask]) => ask === 'about' || ask === 'whereabouts');

/** Words that change nothing about a question ("are you still very hungry today"). */
const SMALL = new Set(['still', 'very', 'really', 'so', 'too', 'quite', 'just', 'even', 'ever', 'always', 'currently', 'also', 'actually', 'truly', 'perhaps',
  'maybe', 'already', 'yet', 'honestly', 'now', 'today', 'tonight', 'lately', 'nowadays', 'again', 'exactly', 'anyway', 'then', 'please', 'own']);
const SOMEBODY = '(?:my |you )?(?:dear |sweet |little |young |old |good )?(?:child|children|one|ones|friend|friends|human|humans|mortal|creature|people|man|woman|boy|girl|soul|dear|love)';
const BEFORE = new RegExp(`^(?:hello|hi|hey|greetings|good (?:morning|evening|day|afternoon|night)|welcome|oh|o|ah|and|but|or|well|listen|say|okay|ok|yes|no|alright|hm+|um|there|excuse me|you there|by the way|${SOMEBODY}|` +
  '(?:can|could|will|would) you tell me|tell me|(?:may|can|could) i ask(?: you)?(?: this| something)?|let me ask(?: you)?(?: this| something)?|i (?:want|wish|would like|would love|need) to know|i wonder|i am curious|answer me)(?: |$)');
const AFTER = new RegExp(`(?:^| )(?:${SOMEBODY}|all|at the moment|these days|this (?:morning|evening|day|night|season|spring|summer|autumn|winter)|right|down there|out there|over there|up there|in there|tell me|i wonder|if i may ask|by the way|by any chance|or not|or what)$`);

/** What people leave out when they ask in short: "Hungry?", "You ok?", "Need anything?", "Any children?", "And your mother?" */
const LEFT_OUT = ['are', 'are you', 'is', 'do', 'do you', 'do you have', 'did you', 'have', 'have you', 'is there', 'about', 'your'];

/** "how old you are" -> "how old are you", "where you live" -> "where do you live", "are not you cold" -> "are you cold" */
const direct = (t: string): string =>
  t
    .replace(/^(are|is|do|did|have) not (you|your) /, '$1 $2 ')
    .replace(/^(who|what|where|how(?: (?!are |is |do |did |have )\w+)?|what age) (you|your .+) (is|are|was|were)$/, '$1 $3 $2')
    .replace(/^(who|what|where|how many \w+) you (live|sleep|need|want|love|like|trust|hate|have|know|do|feel)$/, '$1 do you $2');
/** After "tell me" or "I wonder": "if you are cold" -> "are you cold" */
const unsaid = (t: string): string => t.replace(/^(?:if|whether) (you|your \w+) (are|is|have) /, '$2 $1 ').replace(/^(?:if|whether) you /, 'do you ');

/**
 * What a piece of text asks when greetings, names and small words are left out, a little shorter each time: "hello ash tell me how
 * old you are my friend", "how old are you my friend", "how old are you". Nothing but greetings ends in ''.
 */
function shorter(text: string, name: string): string[] {
  const spelled = text.replace(/\ball right\b/gi, 'alright').replace(/\bhows\b/gi, 'how is').replace(/\b(is|are|whats|what's) ur\b/gi, '$1 your');
  let t = wordsOf(spelled).words.filter((w) => !SMALL.has(w)).join(' ');
  const wondering = /\b(?:tell|know|wonder|ask|curious|say)\b/.test(t);
  const out: string[] = [];
  const keep = (form: string): void => {
    t = form;
    out.push(direct(wondering ? unsaid(t) : t));
  };
  const until = (step: (t: string) => string): void => {
    for (let next = step(t).trim(); next !== t; next = step(t).trim()) keep(next);
  };
  keep(t);
  until((x) => (/^tell me about /.test(x) ? x : name && (x === name || x.startsWith(`${name} `)) ? x.slice(name.length) : x.replace(BEFORE, '')));
  until((x) => (name && (x === name || x.endsWith(` ${name}`)) ? x.slice(0, -name.length) : x.replace(AFTER, '')));
  return out;
}

export interface AskedQuestion {
  ask: Question;
  who?: PersonFacts['about'][number];
  /** r5: which relative a kin_where question asks about */
  kin?: 'mother' | 'father' | 'parents' | 'partner' | 'child' | 'children' | 'siblings' | 'family';
  /** r5: what a can question asks whether this person knows how to do */
  capability?: { label: string; discovery: Discovery | null };
}
export interface Asked {
  /** 'self' ("Tell me about yourself.") asks for the name and the age */
  questions: AskedQuestion[];
  /** what else the message says */
  rest: string;
}

const CAPABILITY_RULES: ReadonlyArray<readonly [RegExp, string, Discovery]> = [
  [/\bfire\b|\bflame\b|\bkindling\b/, 'make fire', 'FIRE'],
  [/\bhut\b|\bhouse\b|\bcabin\b/, 'build a hut', 'HUT'],
  [/\bshelter\b|\blean to\b|\broof\b/, 'build a shelter', 'SHELTER'],
  [/\bbasket/, 'weave a basket', 'BASKETRY'],
  [/\bpot\b|\bpottery\b|\bclay\b/, 'shape a pot', 'POTTERY'],
  [/\bfish/, 'fish', 'FISHING'],
  [/\bfarm\b|\bgrain\b|\bcrop\b|\bplant\b/, 'grow grain', 'FARMING'],
  [/\bcook\b|\bmeal\b/, 'cook food', 'COOKING'],
  [/\bcarv|\bfigure\b|\bstatue\b/, 'carve a figure', 'CARVING'],
  [/\braft\b/, 'make a raft', 'RAFT'],
  [/\bweav|\bcloth\b/, 'weave cloth', 'WEAVING'],
  [/\bstars?\b|\bsky\b/, 'read the stars', 'ASTRONOMY'],
  [/\bread\b/, 'read marks', 'WRITING'],
  [/\bwrite\b|\bmarks?\b|\btablet\b/, 'write marks', 'WRITING'],
  [/\bheal|\bherbs?\b|\bmedicine\b/, 'heal with herbs', 'MEDICINE'],
  [/\banimals?\b|\bgoats?\b|\bherd\b|\btame\b/, 'keep animals', 'DOMESTICATION'],
  [/\bspear\b/, 'make a spear', 'SPEAR'],
  [/\bstone\b|\bknife\b|\baxe\b|\btools?\b/, 'work stone', 'STONE_TOOLS'],
  [/\bcount\b|\btally\b/, 'count marks', 'COUNTING'],
  [/\btombs?\b|\bgrave\b|\bbury\b/, 'build a tomb', 'TOMBS'],
  [/\bcut stone\b|\bmason|\bmasonry\b/, 'cut stone', 'MASONRY'],
];

/** What a "Can you …?" question is really asking about, and which discovery would make it true. */
function capabilityOf(t: string): { label: string; discovery: Discovery | null } | null {
  const m = /^(?:(?:can|could) you|do you know how to|are you able to|have you learned (?:how )?to)\s+(.+)$/.exec(t);
  if (!m) return { label: 'do that', discovery: null };
  const phrase = m[1]!.replace(/^(?:a|an|the) /, '').trim();
  // These verbs are also used for favours, confidences and trust.
  if (/^do\b/.test(phrase)) return null;
  if (/^keep\b/.test(phrase) && !/^keep (?:a |the )?(?:goats?|animals?|herds?)$/.test(phrase)) return null;
  if (/^count\b/.test(phrase)) {
    return /^count(?: (?:the )?(?:marks|numbers))?$/.test(phrase) ? { label: 'count marks', discovery: 'COUNTING' } : null;
  }
  // Only what somebody wrote, and the sky, can be read. "Can you read my mind?" is no question about a skill.
  if (/^read\b/.test(phrase) && !/^read(?: .*\b(?:marks?|writing|words?|tablets?|signs?|steles?|inscriptions?|stars?|sky))?$/.test(phrase)) return null;
  for (const [re, label, discovery] of CAPABILITY_RULES) if (re.test(phrase)) return { label, discovery };
  return { label: phrase || 'do that', discovery: null };
}

/** Which relative a "Where is your …?" question asks about. */
function relationOf(t: string): AskedQuestion['kin'] | undefined {
  if (/\b(?:mother|mom|mum|mama)\b/.test(t)) return 'mother';
  if (/\b(?:father|dad|papa)\b/.test(t)) return 'father';
  if (t.includes('parents')) return 'parents';
  if (/\b(?:partner|wife|husband|spouse|mate)\b/.test(t)) return 'partner';
  if (/\b(?:children|kids|sons|daughters)\b/.test(t)) return 'children';
  if (/\b(?:child|son|daughter)\b/.test(t)) return 'child';
  if (/\b(?:siblings?|brothers?|sisters?)\b/.test(t)) return 'siblings';
  if (/\bfamily\b/.test(t)) return 'family';
  return undefined;
}

/** The plain questions in a message, at most three, and the rest of it. `about`: whoever the message names. */
export function asksIn(message: string, name: string, about: PersonFacts['about'] = []): Asked {
  const words = (text: string): string => wordsOf(text).words.join(' ');
  const own = words(name);
  const others = about.map((who) => [words(who.name), who] as const);
  const known = (t: string): Asked['questions'][number] | null => {
    if (t === `are you ${own}` || others.some(([theirs]) => t === `are you ${theirs}`)) return { ask: 'name' };
    for (const [theirs, who] of others) {
      const x = ` ${t} `.replace(` ${theirs} `, ' <x> ').trim();
      const found = x === t ? undefined : ABOUT.find(([, form]) => form.test(x));
      if (found) return { ask: found[0], who };
    }
    const found = READERS.find(([, form]) => form.test(t));
    if (!found) return null;
    if (found[0] === 'can') {
      const capability = capabilityOf(t);
      return capability ? { ask: 'can', capability } : null;
    }
    if (found[0] === 'kin_where') {
      const kin = relationOf(t);
      return kin ? { ask: 'kin_where', kin } : null;
    }
    return { ask: found[0] };
  };
  /** a question; '' when there are only greetings; null for anything else. `asking`: it stands before a question mark */
  const read = (text: string, asking: boolean): Asked['questions'][number] | '' | null => {
    const forms = shorter(text, own);
    for (const t of forms) {
      const found = known(t);
      if (found) return found;
    }
    // "Child?" calls somebody, "Children?" asks whether there are any.
    if (forms.at(-1) === '') return asking && /^(?:children|friends)$/.test(forms[0]!) ? known(`do you have ${forms[0]}`) : '';
    for (const t of forms.filter((f) => f.split(' ').length <= 5)) {
      const full = asking ? [t.replace(/^you (are|have) /, '$1 you '), ...LEFT_OUT.map((start) => `${start} ${t}`)] : t.startsWith('you ') ? [`are ${t}`] : [];
      for (const f of full) {
        const found = known(f);
        if (found) return found;
      }
    }
    return null;
  };
  const out: Asked = { questions: [], rest: '' };
  const rest: string[] = [];
  const add = (q: ReturnType<typeof read>): void => {
    if (q && !out.questions.some((o) => o.ask === q.ask && o.who === q.who && o.kin === q.kin && o.capability?.label === q.capability?.label)) out.questions.push(q);
  };
  for (const [i, sentence] of (message.match(/[^.!?;:\n…]+[.!?;:\n…]*/g) ?? []).entries()) {
    // Nobody asks in short a dozen times over, and guessing what was left out takes time.
    const asking = (text: string): boolean => i < 12 && (/\?/.test(text) || /^\s*(?:any|need|got|everything)\b[^.!;:…]*$/i.test(text));
    const whole = read(sentence, asking(sentence));
    if (whole !== null) {
      add(whole);
      continue;
    }
    // "What is your name, and how old are you?" is two questions; "I made the river, what is your name?" is one and a claim.
    const pieces = sentence.split(/,\s*(?:and\s+|or\s+|but\s+)?|\s+(?:and|or)\s+/i);
    const joined = pieces.length < 2 || pieces.length > 6 ? [null] : pieces.map((p) => read(p, asking(sentence)));
    if (joined.every((q) => q !== null)) {
      joined.forEach(add);
      continue;
    }
    const parts = sentence.split(/,\s*/);
    const apart = parts.length < 2 ? [] : parts.map((p) => read(p, asking(p)));
    if (apart.some((q) => q)) apart.forEach((q, j) => (q === null ? void rest.push(parts[j]!.trim()) : add(q)));
    else rest.push(sentence.trim());
  }
  return { questions: out.questions.slice(0, 3), rest: rest.join(' ') };
}

// ---- what is true ------------------------------------------------------------------------------------------------------

const LACKS: ReadonlyArray<readonly [keyof PersonFacts['needs'], string, number, number]> = [
  // need, its word, badly lacking below, lacking below
  ['hydration', 'thirsty', 30, 55], ['satiety', 'hungry', 30, 55], ['warmth', 'cold', 30, 55], ['energy', 'tired', 30, 40],
  ['health', 'ill', 50, 50], ['safety', 'afraid', 40, 40], ['social', 'lonely', 30, 30],
];
/** What the body lacks most, or null. */
function lack(f: PersonFacts, badly: boolean): string | null {
  const found = LACKS.filter(([need, , bad, some]) => f.needs[need] < (badly ? bad : some)).sort((a, b) => f.needs[a[0]] - f.needs[b[0]]);
  if (f.ill && !(found[0] && f.needs[found[0][0]] < 15)) return 'ill';
  return found[0]?.[1] ?? null;
}
const level = (v: number): string => (v < 30 ? 'yes' : v < 55 ? 'some' : 'no');
const YOUNG = new Set(['child', 'adolescent']);

/** The true answer to each question; one question can take two answers ("Do you have a family?"). */
export function answersTo(asked: Asked, person: PersonContext, f: PersonFacts, moodBand: string, askedNameBefore: boolean): EcoAnswer[] {
  const young = YOUNG.has(person.stage);
  const say = (ask: Ask, state: string, slots: Record<string, string> = {}): EcoAnswer => ({ ask, state, slots });
  const names = (list: readonly NamedPerson[]): string => listOf(list.map((p) => p.name));
  const some = (ask: Ask, slot: string, list: readonly string[]): EcoAnswer => (list.length ? say(ask, 'some', { [slot]: listOf(list) }) : say(ask, 'none'));
  const name = (): EcoAnswer => say('name', askedNameBefore ? 'again' : 'first', { name: person.name });
  const age = (): EcoAnswer => say('age', 'any', { age: numberWord(Math.max(0, Math.floor(person.ageYears))) });
  const parent = (word: string, p: NamedPerson | null): EcoAnswer =>
    say('parent', !p ? 'none' : p.alive ? 'alive' : 'dead', { parent_word: word, ...(p ? { parent: p.name } : {}) });
  const partner = (): EcoAnswer => (f.partner ? say('partner', f.partner.alive ? 'yes' : 'lost', { partner: f.partner.name }) : say('partner', young ? 'young' : 'none'));
  const children = (): EcoAnswer => {
    const living = f.children.filter((c) => c.alive);
    if (living.length === 1) return say('children', 'one', { child: living[0]!.name });
    if (living.length > 1) return say('children', 'some', { children: names(living) });
    if (f.children.length > 0) return say('children', 'lost', { children: names(f.children) });
    return say('children', young ? 'young' : 'none');
  };
  const siblings = (): EcoAnswer => {
    const living = f.siblings.filter((s) => s.alive);
    if (living.length === 0 && f.siblings.length > 0) return say('siblings', 'lost', { siblings: names(f.siblings) });
    return some('siblings', 'siblings', living.map((s) => s.name));
  };
  const parents = (): EcoAnswer => {
    if (!f.mother || !f.father) return f.mother ? parent('mother', f.mother) : f.father ? parent('father', f.father) : say('parents', 'none');
    const both = [f.mother, f.father];
    const living = both.filter((p) => p.alive);
    return say('parents', living.length === 2 ? 'alive' : living.length === 1 ? 'mixed' : 'dead', { parents: names(both), ...(living.length === 1 ? { parent: living[0]!.name } : {}) });
  };
  const family = (): EcoAnswer[] => {
    const have = [partner(), children(), parents(), siblings()].filter((a) => !['none', 'young'].includes(a.state));
    return have.length ? have.slice(0, 2) : [say('family', 'none')];
  };
  // The answer template supplies its own punctuation. Preserve names and the pronoun I.
  const fragment = (text: string): string => text.trim().replace(/[.!?…]+$/u, '');
  const kinWhere = (kin: AskedQuestion['kin']): EcoAnswer => {
    const relative = (p: NamedPerson | null, label: string, word: string, place?: string): EcoAnswer => {
      if (!p) return say('kin_where', 'none', { parent_word: word });
      const name = label === 'My child' || label === 'My sibling' ? `${label} ${p.name}` : label;
      if (!p.alive) return say('kin_where', 'dead', { other: name });
      return say('kin_where', 'alive', { other: name, here: fragment(place ?? f.kinWhere?.[kin ?? 'family'] ?? 'not far from here') });
    };
    if (kin === 'mother') return relative(f.mother, 'My mother', 'mother', f.kinWhere?.mother);
    if (kin === 'father') return relative(f.father, 'My father', 'father', f.kinWhere?.father);
    if (kin === 'partner') return relative(f.partner, 'My partner', 'partner', f.kinWhere?.partner);
    if (kin === 'child' || kin === 'children') {
      const p = f.children.find((c) => c.alive) ?? f.children[0] ?? null;
      return relative(p, 'My child', 'child', f.kinWhere?.children);
    }
    if (kin === 'siblings') {
      const p = f.siblings.find((c) => c.alive) ?? f.siblings[0] ?? null;
      return relative(p, 'My sibling', 'sibling', f.kinWhere?.siblings);
    }
    if (kin === 'parents') {
      const p = f.mother ?? f.father;
      return relative(p, p === f.mother ? 'My mother' : 'My father', 'parent', f.kinWhere?.parents);
    }
    const p = f.partner ?? f.mother ?? f.father ?? f.children[0] ?? null;
    return relative(p, p === f.partner ? 'My partner' : p === f.mother ? 'My mother' : p === f.father ? 'My father' : 'My child', 'family', f.kinWhere?.family);
  };
  const answer = ({ ask, who, kin, capability }: AskedQuestion): EcoAnswer | EcoAnswer[] => {
    switch (ask) {
      case 'name': return name();
      case 'age': return age();
      case 'self': return [name(), age()];
      case 'hungry': return say(ask, level(f.needs.satiety));
      case 'thirsty': return say(ask, level(f.needs.hydration));
      case 'tired': return say(ask, level(f.needs.energy));
      case 'cold': return say(ask, level(f.needs.warmth));
      case 'ill': return say(ask, f.ill ? 'ill' : f.needs.health < 50 ? 'weak' : 'well');
      case 'afraid': return say(ask, f.needs.safety < 40 ? 'yes' : 'no');
      case 'lonely': return say(ask, f.needs.social < 30 ? 'yes' : 'no');
      case 'need': return say(ask, lack(f, false) ?? 'nothing');
      case 'doing': return !f.doing ? say(ask, 'idle') : f.doing.act === 'SLEEP' ? say(ask, 'asleep') : say(ask, 'busy', { doing: doingText(f.doing) });
      case 'where': return say(ask, 'any', { here: hereText(f.at) });
      case 'home': return say(ask, f.home.roof ? 'roof' : 'open', { home: homeText(f.home) });
      case 'partner': return partner();
      case 'children': return children();
      case 'mother': return parent('mother', f.mother);
      case 'father': return parent('father', f.father);
      case 'parent':
      case 'parents': return parents();
      case 'family': return family();
      case 'siblings': return siblings();
      case 'friends': return some(ask, 'friends', f.friends);
      case 'rivals': return some(ask, 'rivals', f.rivals);
      case 'about': return say(ask, who!.alive || who!.tie === 'stranger' ? who!.tie : 'dead', { other: who!.name });
      case 'whereabouts': {
        const { name: other, alive, tie, near } = who!;
        return say(ask, tie === 'self' ? tie : !alive && tie !== 'stranger' ? 'dead' : near ? 'near' : tie === 'stranger' ? tie : 'away', { other });
      }
      case 'mood': return say(ask, lack(f, true) ?? moodBand);
      case 'people': return say(ask, 'any', { people: person.peopleName });
      case 'count': return f.peopleCount > 1 ? say(ask, 'many', { count: numberWord(f.peopleCount) }) : say(ask, 'alone');
      case 'food': return say(ask, f.food ? 'yes' : 'no');
      case 'knows': return some(ask, 'knows', person.knowledge.map((d) => DISCOVERY_WORDS[d]));
      case 'pregnant': return say(ask, f.pregnant ? 'yes' : 'no');
      case 'today': return f.todayText ? say(ask, 'some', { doing: fragment(f.todayText) }) : say(ask, 'none');
      case 'tomorrow': return f.tomorrowText ? say(ask, 'planned', { doing: fragment(f.tomorrowText) }) : say(ask, 'none');
      case 'ambition': return f.ambitionText ? say(ask, 'some', { doing: fragment(f.ambitionText) }) : say(ask, 'none');
      case 'fear': return f.fearText ? say(ask, 'something', { doing: fragment(f.fearText) }) : say(ask, 'none');
      case 'events': return f.eventText ? say(ask, 'some', { doing: fragment(f.eventText) }) : say(ask, 'none');
      case 'creator_told': return f.creatorToldText ? say(ask, 'some', { doing: fragment(f.creatorToldText) }) : say(ask, 'none');
      case 'promise':
        return f.promise ? say(ask, f.promise.status, { doing: fragment(f.promise.text) }) : say(ask, 'none');
      case 'prediction':
        return f.prediction ? say(ask, f.prediction.status, { doing: fragment(f.prediction.text) }) : say(ask, 'none');
      case 'belief': {
        if (f.belief) {
          if (!f.belief.heardVoice) return say(ask, 'none');
          if (f.belief.doubtReason) return say(ask, 'doubt', { doing: fragment(f.belief.doubtReason) });
          if (f.belief.faith >= 35 && f.belief.trust >= 0.3) return say(ask, 'faith');
          return say(ask, 'doubt', { doing: 'something in my heart will not settle' });
        }
        // Fallback for older saves/tests without the optional r5 belief block: read the persona's own words.
        const creator = person.creatorText.toLowerCase();
        if (creator.includes('never heard')) return say(ask, 'none');
        if (/doubt|not sure|anyone is there/.test(creator)) return say(ask, 'doubt', { doing: 'something in my heart will not settle' });
        return creator ? say(ask, 'faith') : say(ask, 'none');
      }
      case 'teacher': return f.teacherText ? say(ask, 'some', { other: f.teacherText }) : say(ask, 'none');
      case 'can': {
        const label = capability?.label || 'do that';
        const ok = Boolean(capability?.discovery && person.knowledge.includes(capability.discovery));
        return say(ask, ok ? 'yes' : 'no', { knows: label });
      }
      case 'occupation': {
        const occ = f.occupation ?? (person.knowledge[0] ? DISCOVERY_WORDS[person.knowledge[0]] : 'helping my people');
        return say(ask, 'any', { doing: fragment(occ) });
      }
      case 'kin_where': return kinWhere(kin);
      case 'dead': return f.dead && f.dead.length > 0 ? say(ask, 'some', { other: listOf(f.dead) }) : say(ask, 'none');
    }
  };
  const same = (a: EcoAnswer, b: EcoAnswer): boolean => JSON.stringify(a) === JSON.stringify(b);
  return asked.questions.flatMap(answer).filter((a, i, all) => all.findIndex((b) => same(a, b)) === i).slice(0, 3);
}
