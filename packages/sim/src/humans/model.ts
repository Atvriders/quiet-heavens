import type {
  ActionKind,
  Appearance,
  DeathCause,
  Discovery,
  LifeStage,
  Lod,
  NeedName,
  Needs,
  QuarrelCause,
  Role,
  Sex,
  Skill,
  Traits,
  TraitName,
} from '@qh/contracts';
import { LIFE_STAGE_START_YEARS, NEEDS, SKILLS, TRAITS, TICKS_PER_YEAR } from '@qh/contracts';
import { wholeBelief, wholeNeeds, wholeSkills, wholeTraits } from '../core/shapes.js';

export type TargetRef =
  | { kind: 'human'; id?: number }
  | { kind: 'node'; id?: number }
  | { kind: 'structure'; id?: number }
  | { kind: 'landmark'; id?: string }
  | { kind: 'tile'; x: number; y: number }
  | { kind: 'artifact'; id?: number }
  | { kind: 'resourceKind'; id: string };

export interface PlanStep {
  action: ActionKind;
  target: TargetRef | null;
  when: 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' | 'any';
  source: 'llm' | 'template';
  /** the mind's one-line reason, shown in the inspector */
  why?: string;
  /** C-DAYS §4: what became of it; nothing yet while it is still to come. Steps stay in the plan until midnight. */
  fate?: 'begun' | 'done' | 'dropped';
}

export interface InventorySlot {
  item: string;
  qty: number;
  /** tick the item was gathered; used for spoilage */
  acquiredTick: number;
  /** ext: r2 C-RELICS: unique item id for relic.made */
  id?: number;
  relic?: import('@qh/contracts').RelicInfo;
}

export interface ActionInstance {
  kind: ActionKind;
  target: TargetRef | null;
  startedTick: number;
  durationTicks: number;
  /** extra data per action (e.g. the node id being foraged) */
  data?: Record<string, number | string | null>;
}

export interface BeliefState {
  heardVoice: boolean;
  firstHeardTick: number | null;
  conception: string;
  stance: number;
  doubts: string[];
  faith: number;
  components: { T: number; A: number; X: number };
  counts: { T: number; A: number; X: number };
  awareness: 0 | 1 | 2 | 3;
  sightings: { sky: number | null; riverbed: number | null; summit: number | null };
  knownRules: Array<{ ruleId: number; fidelity: number }>;
  messenger: { messengerId: number | null; status: 'unaware' | 'heard' | 'follower' | 'rejecter' | 'undecided' | 'recanted' };
  trustInVoice: number;
  devotions: Array<{ deityId: number; devotion: number; acts?: number[] }>;
  pendingFacts: Array<{ factId: number; toldTick: number }>;
  /** ext: r3 C-SIGNS: facts this person was told (kept after verification). */
  knownFactIds?: number[];
  /** ext: r3 C-CANON: this people believes the voice has said all it will say. */
  voiceFinished?: boolean;
  /** ext: r3 C-CANON: the old story that closed the canon. */
  closedCanonStoryId?: number;
  /** ext: r3 C-CANON: devotion to a story, 0..1. */
  storyDevotions?: Array<{ storyId: number; devotion: number }>;
  /** ext: r3 C-KINGDOM: devotion to a claim (e.g. a king's house). */
  claimDevotions?: Array<{ claim: string; devotion: number }>;
}

export interface Human {
  id: number;
  name: string;
  sex: Sex;
  birthTick: number;
  generation: number;
  parents: [number | null, number | null];
  partnerId: number | null;
  children: number[];
  peopleId: number;
  householdId: number | null;
  appearance: Appearance;
  traits: Traits;
  needs: Needs;
  mood: number;
  emotionBias: number;
  x: number;
  y: number;
  action: ActionInstance | null;
  /** the tile path currently being walked */
  path: Array<[number, number]> | null;
  pathIndex: number;
  inventory: InventorySlot[];
  /** the last day this person looked for the riverbed pattern (C-AWARE) */
  lastRiverbedRollDay?: number;
  /** ext: r6 C-WONDERS — nothing harms this person until then */
  shieldUntilTick?: number;
  /** ext: r6 C-WONDERS — the picture they will dream at the end of the next sleep */
  dreamWaiting?: import('@qh/contracts').DreamPicture;
  /** ext: r6 C-WONDERS — the tick at 10:00 of the next day when a dream is told if they have not slept */
  dreamDueTick?: number;
  /** ext: r6 C-WONDERS — the places a dream of the sign sends them to seek, and the last day assigned */
  seeking?: { untilTick: number };
  seekingDay?: number;
  /** ext: r6 C-WONDERS — the summit is known as a refuge after a dream of the high ground */
  knowsSummit?: boolean;
  /** ext: r6 C-WONDERS — the tile of the guiding light they walked to, until they look there or midnight */
  cameForLight?: { x: number; y: number };
  /** ext: r6 C-REFUGE — the great ship they are aboard or the high house they are inside */
  refugeId?: number | null;
  /** ext: r6 C-REFUGE §5 — the ship or house they are walking to */
  doorGoalId?: number | null;
  /** ext: r6 C-REFUGE §5 — turned away from a door once, never twice */
  doorTurnedAway?: boolean;
  /** ext: r6 C-REFUGE §6 — the high house whose guest this person is, inside or out */
  houseGuestId?: number | null;
  /** ext: r6 C-SUMMIT — the last day this person rolled for the sign at the summit */
  lastSummitRollDay?: number;
  /** ext: r6 C-SUMMIT §5 — the person showing them a place of the sign, until midnight */
  shownBy?: number;
  /** P6.1: tick a kin died (C-MURMUR perception strain) */
  kinDeathTick?: number;
  /** P6.3: proxy prophecy idea hint, consumed by the next PLAN or REACT */
  proxyIdea?: string;
  /** ext: r2 C-PERSECUTION §Recant: Eco cannot make them a follower again before this tick */
  recantedUntilTick?: number;
  /** ext: r2 C-PERSECUTION §Recant: standing reduces the next p_recant by 0.15 each time */
  recantPenalty?: number;
  /** ext: r2 C-RELICS stub until P10.5: holding a relic lowers p_recant by 0.2 */
  relicHeld?: boolean;
  /** where a carried thing came from (C-COVENANT EAT_FROM) */
  itemSources: Record<string, string>;
  /** rules this person is keeping right now; the deed is excluded until then */
  ruleKeeps: Array<{ ruleId: number; action: string; target: string; untilTick: number }>;
  knowledge: Discovery[];
  skills: Record<Skill, number>;
  roles: Role[];
  influence: number;
  /** role-relevant acts this year (C-ROLES): kind -> ticks */
  roleActs?: Record<string, number[]>;
  lod: Lod;
  planSteps: PlanStep[];
  forcedAction: ActionKind | null;
  /** C-DAYS §4: what the decided act is aimed at, when the mind said so */
  forcedTarget?: TargetRef | null;
  belief: BeliefState;
  alive: boolean;
  deathTick: number | null;
  /** Their body is gone: they died before or during a time skip, which clears every grave. Nobody buries them again. */
  laidToRest?: boolean;
  deathCause: DeathCause | null;
  illUntilTick: number | null;
  conceivedTick: number | null;
  pregnantUntilTick: number | null;
  postpartumUntilTick: number | null;
  carerId: number | null;
  followingId: number | null;
  homeX: number;
  homeY: number;
  /** actions started, newest last (bounded) */
  recentActions: Array<{ kind: ActionKind; tick: number }>;
  actionCounts: Partial<Record<ActionKind, number>>;
  /** tiles this person has seen (for EXPLORE) */
  visited: string[];
  lastUnderRoofTick: number | null;
  bondsTestedDay: number | null;
  /** REFLECT's running life summary (C-MIND PersonContext.lifeSummary) */
  lifeSummary: string;
  /** ext: r3 C-SIGNS: movable signs this person has seen. */
  seenSigns?: Array<{ kind: 'artifact' | 'node'; id: number; tick: number }>;
  /** ext: r3 C-HERALD: a perceived idea waiting for the next mind request. */
  pendingHeraldIdea?: string;
  /** ext: r3 C-KINGDOM/C-CANON: free, servant or temple_servant. */
  status?: 'free' | 'servant' | 'temple_servant';
  statusSinceTick?: number;
  /** ext: r3 C-KINGDOM: a hunt-punished servant returns to free after a season. */
  servantUntilTick?: number;
  /** the last few things this person saw or heard, newest last (≤8) */
  recentMoments: string[];
  /** pacing debt so PLAN/REFLECT fire every baseDays × m */
  mind: { planDebt: number; reflectDebt: number; lastPlanTick: number | null; lastReflectTick: number | null };
  /** the person's own word forms (C-LEXICON): concept → word */
  lexicon: Record<string, string>;
  /** words heard once, adopted on the second hearing */
  heardWords: Record<string, { word: string; count: number }>;
  /** private words (BOND:a-b) that only their pair uses */
  privateWords: Record<string, string>;
  /** true once the lexicon was copied (with drift) at age twelve */
  lexiconLearned: boolean;
  devotionInherited?: boolean;
  /** ext: r5 C-FAMILY: parental beliefs about the Creator have been absorbed at age 6. */
  beliefsInherited?: boolean;
  /** ext: r5 C-CONVERSATION: who taught this person each discovery, and when. */
  discoveryTeachers?: Partial<Record<Discovery, { teacherId: number; tick: number }>>;
  /** ext: r5 C-RELIGION: the deity this person has turned to, if any */
  religiousAffiliation?: number | null;
  /** lines this person has said, so Eco never repeats one verbatim */
  recentLines: string[];
  /** ext: r7 C-DIARY: what they remember of their days, and the strongest moments of their life */
  diary?: import('../talk/diary.js').Diary;
  /** ext: r7 C-MATTERS: how their talk with the voice stands; only the Eco engine writes it */
  talk?: import('@qh/contracts').TalkState;
  /** ext: r7 C-ERRAND: what the voice asked for and they agreed to do */
  errand?: import('../talk/errands.js').Errand;
  /** ext: r7 C-QUARREL: the day this person was last in a quarrel */
  quarrelTick?: number;
  /** ext: r7 C-QUARREL: a cause they are about to take to somebody */
  grudge?: { id: number; cause: QuarrelCause; untilTick: number };
  /** ext: r7 C-QUARREL: whom they are walking to in order to make up */
  peaceWith?: number;
  /** ext: r7 C-FORETOLD: what the voice announced, newest last */
  foretold?: import('../creator/foretold.js').ForetoldState[];
  /** ext: r7 C-DEAL: the one deal with the voice that is still open */
  deal?: import('../talk/deals.js').DealState;
  /** ... and how the last one ended */
  lastDeal?: import('@qh/contracts').DealEnded;
}

export function freshTraits(partial?: Partial<Traits>): Traits {
  const out = {} as Traits;
  for (const t of TRAITS) out[t] = partial?.[t] ?? 0.5;
  return wholeTraits(out);
}

export function fullNeeds(): Needs {
  const out = {} as Needs;
  for (const n of NEEDS) out[n] = n === 'social' ? 70 : 100;
  return wholeNeeds(out);
}

export function freshSkills(): Record<Skill, number> {
  const out = {} as Record<Skill, number>;
  for (const s of SKILLS) out[s] = 0;
  return wholeSkills(out);
}

export function freshBelief(): BeliefState {
  return wholeBelief({
    heardVoice: false,
    firstHeardTick: null,
    conception: '',
    stance: 0,
    doubts: [],
    faith: 0,
    components: { T: 0, A: 0, X: 0 },
    counts: { T: 0, A: 0, X: 0 },
    awareness: 0,
    sightings: { sky: null, riverbed: null, summit: null },
    knownRules: [],
    messenger: { messengerId: null, status: 'unaware' },
    trustInVoice: 0,
    devotions: [],
    pendingFacts: [],
  });
}

export function stageFor(ageYears: number): LifeStage {
  if (ageYears >= LIFE_STAGE_START_YEARS.elder) return 'elder';
  if (ageYears >= LIFE_STAGE_START_YEARS.adult) return 'adult';
  if (ageYears >= LIFE_STAGE_START_YEARS.adolescent) return 'adolescent';
  if (ageYears >= LIFE_STAGE_START_YEARS.child) return 'child';
  return 'infant';
}

export function ageOf(h: Human, tick: number): number {
  return (tick - h.birthTick) / TICKS_PER_YEAR;
}

const STAGE_ORDER: LifeStage[] = ['infant', 'child', 'adolescent', 'adult', 'elder'];
export function stageAtLeast(stage: LifeStage, min: LifeStage): boolean {
  return STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(min);
}

export const NAME_RE = /^[A-Za-z][A-Za-z '-]{0,23}$/;

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
export function clamp100(v: number): number {
  return Math.max(0, Math.min(100, v));
}
export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function needsText(n: Needs): string {
  const parts: string[] = [];
  if (n.hydration < 30) parts.push('thirsty');
  else if (n.hydration < 55) parts.push('a little thirsty');
  if (n.satiety < 30) parts.push('hungry');
  else if (n.satiety < 55) parts.push('peckish');
  if (n.energy < 30) parts.push('tired');
  if (n.warmth < 30) parts.push('cold');
  if (n.health < 50) parts.push('unwell');
  if (n.social < 30) parts.push('lonely');
  if (n.safety < 40) parts.push('afraid');
  return parts.length ? parts.join(', ') : 'content';
}

export function urgentNeed(n: Needs): NeedName | null {
  if (n.hydration < 30) return 'hydration';
  if (n.satiety < 30) return 'satiety';
  if (n.energy < 30) return 'energy';
  if (n.warmth < 30) return 'warmth';
  if (n.social < 30) return 'social';
  if (n.safety < 30) return 'safety';
  return null;
}

export function traitName(t: TraitName): string {
  return t;
}

export function moodWord(m: number): string {
  if (m >= 75) return 'glad';
  if (m >= 55) return 'steady';
  if (m >= 40) return 'low';
  return 'wretched';
}

/** C-DAYS §8: they live here from now on. Every move for good goes through this, or they would walk back to their old home in the evening. */
export function moveIn(h: Human, x: number, y: number): void {
  h.x = x | 0;
  h.y = y | 0;
  h.homeX = h.x;
  h.homeY = h.y;
  h.action = null;
  h.path = null;
  h.pathIndex = 0;
}
