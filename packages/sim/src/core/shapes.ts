import type { Needs, Skill, Traits } from '@qh/contracts';
import type { StructureState } from '../build/basic.js';
import type { ActionInstance, BeliefState, Human, InventorySlot } from '../humans/model.js';
import type { RegardState, ResourceNodeState, TieState } from './state.js';

/**
 * Of some things a world has hundreds: people, what they need, believe, carry and do, buildings, bushes, ties, regards. Each kind is
 * built here and nowhere else, with all its fields in one order, the optional ones `undefined` until they are needed (a saved world
 * leaves those out). The machine finds a field at once in things of the same build. Things that got their fields one after the other
 * have many builds, and with more than four of them it has to search for every field at every look, which made a day of a grown
 * village a quarter longer.
 *
 * So a new field goes in here, and a field is emptied with `= undefined`, never with `delete`. `shapes.test.ts` watches over both.
 * Places are whole tiles, and `| 0` makes them whole for the machine as well: what comes out of a division it keeps in the slow way for
 * fractions, for all things of that build from then on, even when it is a whole number.
 */
export type Whole<T> = { [K in keyof Required<T>]: T[K] };

export const wholeNeeds = (n: Needs): Whole<Needs> =>
  ({ satiety: n.satiety, hydration: n.hydration, energy: n.energy, warmth: n.warmth, health: n.health, social: n.social, safety: n.safety });
export const wholeTraits = (t: Traits): Whole<Traits> =>
  ({ curiosity: t.curiosity, diligence: t.diligence, sociability: t.sociability, empathy: t.empathy, anxiety: t.anxiety, pride: t.pride, courage: t.courage });
export const wholeSkills = (s: Record<Skill, number>): Record<Skill, number> => ({
  foraging: s.foraging, hunting: s.hunting, fishing: s.fishing, building: s.building, crafting: s.crafting, farming: s.farming,
  carving: s.carving, healing: s.healing, speaking: s.speaking,
});
export const wholeSlot = (i: InventorySlot): Whole<InventorySlot> => ({ item: i.item, qty: i.qty, acquiredTick: i.acquiredTick, id: i.id, relic: i.relic });

/** What an action has to remember while it lasts. */
const wholeData = (d: NonNullable<ActionInstance['data']>): NonNullable<ActionInstance['data']> =>
  ({ herdId: d.herdId!, destX: d.destX!, destY: d.destY!, still: d.still!, settled: d.settled!, sid: d.sid!, planIndex: d.planIndex! });
export const wholeAction = (a: ActionInstance): Whole<ActionInstance> =>
  ({ kind: a.kind, target: a.target, startedTick: a.startedTick, durationTicks: a.durationTicks, data: a.data && wholeData(a.data) });

export function wholeBelief(b: BeliefState): Whole<BeliefState> {
  return {
    heardVoice: b.heardVoice, firstHeardTick: b.firstHeardTick, conception: b.conception, stance: b.stance, doubts: b.doubts, faith: b.faith,
    components: b.components, counts: b.counts, awareness: b.awareness, sightings: b.sightings, knownRules: b.knownRules, messenger: b.messenger,
    trustInVoice: b.trustInVoice, devotions: b.devotions, pendingFacts: b.pendingFacts, knownFactIds: b.knownFactIds, voiceFinished: b.voiceFinished,
    closedCanonStoryId: b.closedCanonStoryId, storyDevotions: b.storyDevotions, claimDevotions: b.claimDevotions,
  };
}

export function wholeHuman(h: Human): Whole<Human> {
  return {
    id: h.id, name: h.name, sex: h.sex, birthTick: h.birthTick, generation: h.generation, parents: h.parents, partnerId: h.partnerId,
    children: h.children, peopleId: h.peopleId, householdId: h.householdId, appearance: h.appearance, traits: wholeTraits(h.traits),
    needs: wholeNeeds(h.needs), mood: h.mood, emotionBias: h.emotionBias, x: h.x | 0, y: h.y | 0, action: h.action && wholeAction(h.action), path: h.path,
    pathIndex: h.pathIndex, inventory: h.inventory.map(wholeSlot), lastRiverbedRollDay: h.lastRiverbedRollDay, shieldUntilTick: h.shieldUntilTick,
    dreamWaiting: h.dreamWaiting, dreamDueTick: h.dreamDueTick, seeking: h.seeking, seekingDay: h.seekingDay, knowsSummit: h.knowsSummit,
    cameForLight: h.cameForLight, refugeId: h.refugeId, doorGoalId: h.doorGoalId, doorTurnedAway: h.doorTurnedAway, houseGuestId: h.houseGuestId,
    lastSummitRollDay: h.lastSummitRollDay, shownBy: h.shownBy, kinDeathTick: h.kinDeathTick, proxyIdea: h.proxyIdea,
    recantedUntilTick: h.recantedUntilTick, recantPenalty: h.recantPenalty, relicHeld: h.relicHeld, itemSources: h.itemSources,
    ruleKeeps: h.ruleKeeps, knowledge: h.knowledge, skills: wholeSkills(h.skills), roles: h.roles, influence: h.influence, roleActs: h.roleActs,
    lod: h.lod, planSteps: h.planSteps, forcedAction: h.forcedAction, forcedTarget: h.forcedTarget, belief: wholeBelief(h.belief), alive: h.alive,
    deathTick: h.deathTick, laidToRest: h.laidToRest, deathCause: h.deathCause, illUntilTick: h.illUntilTick, conceivedTick: h.conceivedTick,
    pregnantUntilTick: h.pregnantUntilTick, postpartumUntilTick: h.postpartumUntilTick, carerId: h.carerId, followingId: h.followingId,
    homeX: h.homeX | 0, homeY: h.homeY | 0, recentActions: h.recentActions, actionCounts: h.actionCounts, visited: h.visited,
    lastUnderRoofTick: h.lastUnderRoofTick, bondsTestedDay: h.bondsTestedDay, lifeSummary: h.lifeSummary, seenSigns: h.seenSigns,
    pendingHeraldIdea: h.pendingHeraldIdea, status: h.status, statusSinceTick: h.statusSinceTick, servantUntilTick: h.servantUntilTick,
    recentMoments: h.recentMoments, mind: h.mind, lexicon: h.lexicon, heardWords: h.heardWords, privateWords: h.privateWords,
    lexiconLearned: h.lexiconLearned, devotionInherited: h.devotionInherited, beliefsInherited: h.beliefsInherited,
    discoveryTeachers: h.discoveryTeachers, religiousAffiliation: h.religiousAffiliation, recentLines: h.recentLines, diary: h.diary, talk: h.talk,
    errand: h.errand, quarrelTick: h.quarrelTick, grudge: h.grudge, peaceWith: h.peaceWith, foretold: h.foretold, deal: h.deal, lastDeal: h.lastDeal,
  };
}

export function wholeStructure(s: StructureState): Whole<StructureState> {
  return {
    id: s.id, kind: s.kind, x: s.x | 0, y: s.y | 0, progress: s.progress, condition: s.condition, builtTick: s.builtTick, builderId: s.builderId,
    litUntilTick: s.litUntilTick, ownerId: s.ownerId, data: s.data, storage: s.storage, required: s.required, delivered: s.delivered,
    refuge: s.refuge,
  };
}

export const wholeNode = (n: ResourceNodeState): Whole<ResourceNodeState> =>
  ({ id: n.id, kind: n.kind, x: n.x | 0, y: n.y | 0, qty: n.qty, max: n.max, burnedUntilDay: n.burnedUntilDay });
export const wholeTie = (t: TieState): Whole<TieState> => ({ a: t.a, b: t.b, familiarity: t.familiarity, bond: t.bond, pangTick: t.pangTick, pangOver: t.pangOver, quarrel: t.quarrel, quarrelTick: t.quarrelTick });
export const wholeRegard = (r: RegardState): Whole<RegardState> =>
  ({ from: r.from, to: r.to, affinity: r.affinity, trust: r.trust, respect: r.respect, lastTalkTick: r.lastTalkTick });
