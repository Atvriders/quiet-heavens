import type { WarnedView } from './wonders.js';
import type { ActionKind } from './actions.js';
import type { BeliefView } from './belief.js';
import type { Discovery } from './culture.js';
import type { ItemKind } from './culture.js';
import type { HavenLink } from './world.js';
import type { QuarrelCause } from './talk.js';

export const TRAITS = ['curiosity', 'diligence', 'sociability', 'empathy', 'anxiety', 'pride', 'courage'] as const;
export type TraitName = (typeof TRAITS)[number];
export type Traits = Record<TraitName, number>; // 0..1
export const NEEDS = ['satiety', 'hydration', 'energy', 'warmth', 'health', 'social', 'safety'] as const;
export type NeedName = (typeof NEEDS)[number];
export type Needs = Record<NeedName, number>; // 0..100
export type Sex = 'F' | 'M';
export const LIFE_STAGES = ['infant', 'child', 'adolescent', 'adult', 'elder'] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];
export const LIFE_STAGE_START_YEARS: Record<LifeStage, number> = { infant: 0, child: 3, adolescent: 12, adult: 16, elder: 55 };
export interface Appearance { skin: number; hair: number; hairStyle: number; clothingHue: number } // 0..5,0..5,0..5,0..359
export const DEATH_CAUSES = ['starvation', 'dehydration', 'exposure', 'injury', 'illness', 'old_age', 'violence', 'drowning'] as const;
export type DeathCause = (typeof DEATH_CAUSES)[number];
export const SKILLS = ['foraging', 'hunting', 'fishing', 'building', 'crafting', 'farming', 'carving', 'healing', 'speaking'] as const;
export type Skill = (typeof SKILLS)[number];
export const ROLES = ['messenger', 'chief', 'king', 'priest', 'prophet', 'elder', 'healer', 'carver', 'ferryman', 'farmer', 'hunter'] as const;
export type Role = (typeof ROLES)[number]; // display at most 2, in this priority order
export type Lod = 'FOCAL' | 'ACTIVE' | 'BACKGROUND';

export interface HumanCreateInput {
  name: string; // 1..24 chars, letters/space/'-
  sex: Sex;
  traits?: Partial<Traits>;
  surprise?: boolean; // random traits from 'humans' stream
  ageYears?: number;  // 16..40, default 18: birthTick = now − ageYears·TICKS_PER_YEAR (may be negative)
  x: number;
  y: number;
}
export interface HumanView {
  id: number; name: string; sex: Sex; ageYears: number; stage: LifeStage; peopleId: number;
  x: number; y: number; action: ActionKind | null; lod: Lod; alive: boolean; roles: Role[];
  faith: number; awareness: 0 | 1 | 2 | 3; appearance: Appearance;
  /** ext: r5 C-SOCIETY — the work this person is known for, inferred from roles, skills and knowledge */
  occupation?: string;
  /** ext: r6 C-REFUGE — the ship they are aboard or the high house they are inside; their x and y are its own */
  refugeId?: number | null;
  /** ext: r6 C-WONDERS `shield` — present and true as long as nothing can harm them */
  shielded?: boolean;
}
export interface RelationshipView {
  otherId: number; otherName: string; kin: Kin; bond: Bond;
  affinity: number; trust: number; respect: number; familiarity: number;
  towardMe?: { affinity: number; trust: number; respect: number };
  /** ext: r5 C-FAMILY — deceased relationships remain visible with dates */
  alive?: boolean; deathTick?: number | null; deathCause?: DeathCause | null;
  /** ext: r7 C-QUARREL — present while they have fallen out and not made up yet */
  quarrel?: { cause: QuarrelCause; sinceTick: number };
}
export type Kin = 'none' | 'parent' | 'child' | 'sibling' | 'partner' | 'grandparent' | 'grandchild' | 'cousin' | 'other_kin';
export type Bond = 'none' | 'friend' | 'partner' | 'rival';
/** ext: r5 C-FAMILY — a relative in the family tree, living or dead. */
export interface FamilyMemberView {
  id: number; name: string; relation: 'partner' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'grandchild';
  alive: boolean; deathTick?: number | null; deathCause?: DeathCause | null; generation?: number;
}
/** ext: r5 C-FAMILY — a household tradition of craft, story, faith or custom. */
export interface FamilyTraditionView {
  id: number; kind: 'craft' | 'story' | 'faith' | 'custom'; label: string;
  discovery?: Discovery; storyId?: number; createdBy?: number; createdTick: number; passedTo: number[];
}
// ext: r2 C-RELICS
export interface RelicInfo { kind: 'stone' | 'tool'; label: string; storyId: number | null; giverId: number | null; holders: number[] }

export interface HumanDetail extends HumanView {
  /** ext: r6 C-REFUGE — present while a great water is called and they know of it */
  greatWater?: WarnedView;
  birthTick: number; generation: number; parents: [number | null, number | null]; partnerId: number | null;
  children: number[]; householdId: number | null; traits: Traits; needs: Needs; mood: number;
  knowledge: Discovery[]; skills: Record<Skill, number>; inventory: Array<{ item: ItemKind; qty: number; relic?: RelicInfo }>;
  plan: { summary: string; steps: string[]; madeTick: number; source: 'llm' | 'template' } | null;
  belief: BeliefView; relationships: RelationshipView[]; recentThoughts: Array<{ tick: number; text: string }>;
  pendingMind: number; deathTick: number | null; deathCause: DeathCause | null;
  /** C-ROLES influence (additive, P5.4) */
  influence: number;
  /** C-RELIGION devotions (additive, P5.8) */
  devotions: Array<{ deityId: number; devotion: number }>;
  /** ext: r2 C-HAVEN — this dead person's haven link, when one was granted */
  haven?: HavenLink | null;
  /** ext: r2 C-HAVEN — eligible to receive a haven (dead messenger or dead follower) */
  havenEligible?: boolean;
  /** ext: r2 C-HAVEN — the dead people who can share this person's haven */
  havenCompanions?: Array<{ id: number; name: string }>;
  /** ext: r3 C-KINGDOM — free, servant of a kingdom, or a temple servant */
  status?: 'free' | 'servant' | 'temple_servant';
  servantToKingdomId?: number | null;
  servantUntilTick?: number | null;
  /** ext: r3 C-KINGDOM — this person's people is a kingdom, with this king */
  kingdom?: { peopleId: number; kingId: number; kingName: string | null; divineRight: boolean } | null;
  /** ext: r5 C-FAMILY — family tree including deceased relatives and family traditions */
  family?: FamilyMemberView[];
  familyTraditions?: FamilyTraditionView[];
  /** ext: r5 C-RELIGION — the deity this person turned to, when one did */
  religiousAffiliation?: number | null;
  religiousAffiliationName?: string | null;
  /** ext: r5 C-LEXICON — this person's own words by concept */
  lexicon?: Record<string, string>;
}
