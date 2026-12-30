export { Sim, SimError, tileTemperature, biomeName } from './sim.js';
export type { SimInit } from './sim.js';
export { canonicalStringify, fnv1a64Hex } from './core/canonical.js';
export { encodeSnapshot, decodeSnapshot } from './core/snapshot.js';
export type { WorldState, TileMapState, ResourceNodeState, HerdState, FireState } from './core/state.js';
export { generateWorld, generateOnce, checkWorld, constraintProblems, GenFailure } from './worldgen/generate.js';
export type { GeneratedWorld, WorldGenChecks } from './worldgen/generate.js';
export { ensureWeatherThrough, weatherDay, regenerateWeatherTable, WARMUP_START } from './weather/table.js';
export { weatherNow, forecast, tileTempC } from './weather/now.js';
export { ecologyDaily, ecologyHourly } from './ecology/ecology.js';
export { tryIgnite, FIRE_DURATION_TICKS, FIRE_REGROW_DELAY_DAYS, regrowNodes } from './ecology/nodes.js';
export { animalsFor, carryingCapacity } from './ecology/animals.js';
export { herdHungry } from './ecology/nodes.js';
export { buildStaticMap } from './views/staticMap.js';
export { historyView } from './views/history.js';
export { deitiesView, peoplesView } from './humans/views.js';
export { createMindRequest } from './mind/triggers.js';
export { expiredAt, dayEndTick, dayStartTick } from './mind/expire.js';
export { recomputeLod, lodScore, intervalMultiplier, effectiveLod } from './mind/lod.js';
export { canReach, reachableIds } from './creator/reach.js';
export type { ReachVerdict } from './creator/reach.js';
export { talkFacts } from './talk/facts.js';
export { deliverCreatorMessage } from './creator/deliver.js';
export type { CreatorMessageInput } from './creator/deliver.js';
export { prayersDaily, unansweredDays, closePrayer, answerMatchingPrayers, PRAYER_PATIENCE_DAYS, PRAYER_TRUST_DECAY } from './creator/prayers.js';
export type { PrayerState } from './creator/prayers.js';
export { needsText } from './humans/model.js';
export type { Human } from './humans/model.js';
export { startAction } from './humans/actions.js';
export {
  gateCovenant, keepProbability, knowsRule, recordTest, ruleMatches, targetKey, covenantActionsFor,
  excludeFor, isExcluded, requireBonus, covenantDaily,
} from './covenant/checker.js';
export { findCommandmentConflicts, commandmentConflictDaily, type CommandmentConflict } from './covenant/conflicts.js';
export { faithDaily, worldFaith, peopleFaith, componentsFor, knowsCreator, ALPHA_MIN } from './metrics/faith.js';
export type { FaithDay } from './metrics/faith.js';
export { pathFinderFor } from './humans/path.js';
export { nearestWater } from './humans/utility.js';
export { summitOf } from './metrics/summit.js';
export { covered, pieceAt } from './flood/level.js';
export { trySkySighting, tryRiverbedSighting, trySummitSighting, applySignatureTag, worldAwareness } from './metrics/awareness.js';
export type { SightWhere } from './metrics/awareness.js';
export { generateFacts, createWeatherFact, stoneFlawFacts, STONE_FLAW_CHANCE, BURIED_TILE_CHANCE } from './facts/generate.js';
export { revealFact, verify, timeFactsDaily, WITNESS_RANGE } from './facts/reveal.js';
export { performMiracle, harvestMultiplier, MIRACLE_WITNESS_TILES } from './creator/miracles.js';
export type { MiracleKind } from './creator/miracles.js';
export { recordIntervention } from './creator/interventions.js';
export type { InterventionKind } from './creator/interventions.js';
export {
  listMovableSigns, signsDaily, signMoveSummary, signDestinationAllowed, SIGN_RANGE, SIGN_PRAYER_DAYS, SignError,
} from './creator/signs.js';
export type { SignTargetKind } from './creator/signs.js';
export {
  heraldTick, heraldView, heraldPerceptionChance, rollHeraldPerception, heraldAcceptChance,
  nextHeraldDeliveryTick, HERALD_IDEA_MAX_WORDS, HERALD_DELIVERY_TICK_IN_DAY,
} from './creator/herald.js';
export { parseIdeaCommand } from './mind/ideaCommand.js';
export { createDeity, nearRiver, mapFlawToIdol, carveIdol } from './religion/deities.js';
export { foundPeople } from './groups/peoples.js';
export { writeInscription } from './writing/inscribe.js';
export {
  COPY_FIDELITY_BASE, COPY_FIDELITY_DILIGENCE, CHECK_COPY_RANGE, CHECK_COPY_WITNESS_TILES,
  RECITATION_RADIUS, RECITATION_CHANCE, SETTLEMENT_STELE_RANGE,
  copyFidelity, artifactFidelity, driftCopyText, copyableInscriptionNear, copyInscription,
  checkableCopyNear, checkCopy, recitationDawn,
} from './writing/copy.js';
export {
  CANON_HOLD_FIDELITY, CANON_ADULT_SHARE, CANON_DEVOTION_MIN, DENOUNCE_BASE,
  DENOUNCE_PRIDE_WEIGHT, DENOUNCE_DEVOTION_WEIGHT, DENOUNCE_FOLLOW_DAYS, DENOUNCE_FOLLOW_MULT,
  DENOUNCE_INCITE_CHANCE, storyDevotionOf, addStoryDevotion, closedCanonStoryFor,
  checkClosedCanon, denounceChanceFor, requestDenouncementsForPreach, denounceMessenger,
  resolveDenounce, denounceMultiplier,
} from './story/canon.js';
export {
  RESCUE_RADIUS, RESCUE_MIN_AFFINITY, RESCUE_CHANCE, RESCUE_MAX, RESCUE_PULL_DISTANCE,
  witnessedTargetTruth, eligibleRescuers, requestRescueDecisions, pullTargetAway, resolveRescue,
} from './mob/rescue.js';
export { formMobFromPending, dismissMob } from './mob/mob.js';
export { addRegardFor } from './social/relationships.js';
export {
  KINGDOM_MIN_POP, KINGDOM_MIN_SUCCESSIONS, KING_ROLE_WEIGHT, SERVANT_RANGE, SERVANT_POP_RATIO,
  SERVANT_SCARCITY, MAKE_SERVANTS_CHANCE, SERVANT_AFFINITY_DROP, SERVANT_END_POP,
  TRIBUTE_PRIDE_MIN, TRIBUTE_DEVOTION_MIN, TRIBUTE_CHANCE, TRIBUTE_FEAR_DAYS, TRIBUTE_AGE_MIN,
  TRIBUTE_AGE_MAX, MISSIONARY_FAITH_MIN, MISSIONARY_CHANCE, MISSIONARY_DEVOTION_MIN,
  MISSIONARY_DEVOTION_GAIN, HUNT_RADIUS, HUNT_SEARCH_MAX, HUNT_DAYS, HUNT_FIND_RANGE,
  HUNT_PUNISH_RANGE, HUNT_PUNISH_CHANCE, HUNT_SERVANT_DAYS, HIDE_BASE, HIDE_AFFINITY_WEIGHT,
  HIDE_FAITH_WEIGHT, HIDE_MAX, populationOf, adultsOfPeople, mainSettlementFor, kingdomOf,
  kingdomFoodSecurity, noteChiefChange, checkKingdoms, kingdomSuccessionDaily,
  servantCandidatesOf, requestMakeServantsDecisions, makeServants, resolveMakeServants,
  poorestHouseholdYoungAdult, requestTakeTributeDecisions, takeTribute, resolveTakeTribute,
  claimFor, peopleMainClaimKey, peopleFaithMean, requestMissionaryDecisions, sendMissionary,
  resolveSendMissionary, maybeRequestHuntDecisions, startHunt, resolveHuntFugitive,
  requestHideDecisions, resolveHideMessenger, huntDaily, kingdomDaily,
} from './groups/kingdom.js';
export {
  emptyMurmurState, queueMurmurPlan, placeWhispers, placeWhisper, whispersPlacedToday, limitWhisperWords, tacticOf,
} from './murmur/state.js';
export type { MurmurState, WhisperState, QueuedWhisper, WhisperTactic, MurmurPlanInput } from './murmur/state.js';
export { wakeMurmur, murmurDaily, murmurOnCreatorMessage, MURMUR_WAKE_DAY } from './murmur/wake.js';
export { perceptionChance, rollPerception, kinDeathWithin10Days } from './murmur/perceive.js';
export { takeIntrusiveWhisper, pendingIntrusiveWhisper } from './murmur/inject.js';
export { murmurPressure, PRESSURE_WINDOW_DAYS } from './murmur/pressure.js';
export {
  recordPublicEvents, forecastTextFor, peopleDigestFor, publicEventsText, whisperHistoryFor,
  murmurCandidates, recentPublicEvents, PUBLIC_LOG_LIMIT, FORECAST_DAYS,
} from './murmur/digest.js';
export type { PublicEvent } from './murmur/digest.js';
export { murmurPlanPayload, murmurPlanDue, MURMUR_PLAN_EVERY_DAYS } from './murmur/plan.js';
export { occupationFor, specializationsFor, labourDaily, OCCUPATIONS } from './society/labour.js';
export type { Occupation } from './society/labour.js';
export { culturalIdentityFor, cultureDaily, cultureTextFor, CULTURE_RECORD_WINDOW_YEARS } from './society/culture.js';
export type { CulturalIdentityState } from './society/culture.js';
export { exchangeDaily, exchangeLocal, exchangeCrossSettlement, TRADE_GOODS, LOCAL_TRADE_RADIUS, CROSS_SETTLEMENT_TRADE_RADIUS } from './society/exchange.js';
export { territoryDaily, territoryRadiusFor, activeTerritorialDisputes, SETTLEMENT_BASE_RADIUS, SETTLEMENT_MAX_RADIUS, TERRITORY_TREATY_DAYS } from './society/territory.js';
export type { MurmurPlanRequestPayload } from './murmur/plan.js';
export { outcomesDaily, OUTCOME_DAYS } from './murmur/outcomes.js';
export { spreadOverDays, scheduleWhispers } from './murmur/schedule.js';
export {
  isProxyEligible, maybeAttachProxyIdea, takeProxyIdea, PROXY_IDEA_HINT, PROXY_PRIDE_MIN, PROXY_INFLUENCE_MIN,
  PROXY_ROLES,
} from './murmur/proxy.js';
export { requestMurmurChat, applyMurmurChat } from './murmur/chat.js';
export type { MurmurChatInput } from './murmur/chat.js';
export {
  whisperSituationFor, latestAchievementFor, latestUnansweredPrayerFor, forecastHintFor, WHISPER_SITUATIONS,
} from './murmur/target.js';
export type { WhisperSituation } from './murmur/target.js';
export { ageView, ageActive, endAge, agesDaily, AGE_LENGTH_DAYS, AGE_LENGTH_TICKS, emptyAgeMeta } from './ages/ages.js';
export type { AgeMeta } from './ages/ages.js';
export { chooseMessenger } from './ages/messenger.js';
export type { ChooseMessengerResult } from './ages/messenger.js';
export { followChance, rollEcoFollow, resolveFollowMessenger, followersCount, setFollowerStatus, PREACH_RADIUS, ECO_REJECT_CHANCE } from './ages/follow.js';
export { preach } from './ages/preach.js';
export {
  exodusLeader, exodusDirectionFor, toldWaterFactFor, exodusTriggered, recentFollowerHarm,
  findExodusDestination, startExodus, resolveExodusJoin, exodusThirstMultiplier, arriveExodus,
  exodusTravelTick, peopleKnowledge, exodusDaily, EXODUS_HARM_DAYS, EXODUS_DIRECTION_DAYS,
  EXODUS_SITE_DISTANCE, EXODUS_DIRECTION_BONUS, EXODUS_LEAD_CHANCE, EXODUS_JOIN_CHANCE,
  EXODUS_JOIN_CONDITION_CHANCE, EXODUS_GOAT_RANGE, EXODUS_SHADE_TILES,
} from './groups/exodus.js';
export {
  WATER_FACT_TEXT, revealedWaterAt, builtWellAt, waterSourceTiles, isWaterSource, waterRevision,
  canBuildWellAt, buildWellAt,
} from './facts/water.js';
export {
  startPersecution, persecutionDaily, persecutionHourly, persecutionConditionsMet, persecutionChance,
  mainDeityIdFor, isPriestOrChief, offeringWindow, followersNear, counterFor, knownFollowers,
  orderedTargets, stakeOf, eligibleMarkingAgents, markNextDoor, bestBurnStructure, burnMarkedStructure,
  kinDefendersFor, attemptKinDefense, maybeIncitePersecutionMob, checkPersecutionEnd, isMakeItCostTarget,
  recantProbability, recantChance, rollEcoRecant, resolveRecantOrStand, holdsRelic,
  PERSECUTION_FALL_RATIO, PERSECUTION_MIN_FOLLOWERS, PERSECUTION_FOLLOWER_RANGE,
  PERSECUTION_BASE_CHANCE, PERSECUTION_WHISPER_CHANCE, PERSECUTION_WHISPER_DAYS,
  PERSECUTION_MAX_AGENTS, PERSECUTION_AGENT_DEVOTION, PERSECUTION_AGENT_AFFINITY,
  PERSECUTION_MARK_HOUR, PERSECUTION_BURN_DELAY_DAYS, PERSECUTION_WITNESS_TILES,
  PERSECUTION_FEAR_DAYS, PERSECUTION_TIMEOUT_DAYS, PERSECUTION_KIN_AFFINITY,
  PERSECUTION_DEFEND_CHANCE, PERSECUTION_DELAY_CHANCE, PERSECUTION_MOB_CHANCE,
} from './religion/persecution.js';
export { runEraYears } from './era/run.js';
export type { EraRunResult } from './era/run.js';
export { eraConvert, aggregateFor, peopleHasCreatorInscription } from './era/convert.js';
export {
  stepEraYear, eraSeasonExpectation, eraFoodSec, eraCrowd, eraDeathChance, eraRng, poisson, binomial,
  totalPopulation, popOf, fertileFemales, techFoodCount, landTilesOf, kIslandOf, midAgeOf, bandOf,
  emptyBandCounts, emptyBandAwareness, recordDroughts, checkEraAgeEnd, sortKnowledge,
  ERA_AGE_BANDS, ERA_FERTILE_BANDS, ERA_FOOD_TECH, ERA_FOOD_WEIGHT, ERA_K_ISLAND_DIVISOR,
  ERA_TECH_CHANCE, ERA_SPLIT_CHANCE, ERA_SPLIT_SHARE, ERA_IDOL_CHANCE, ERA_CULT_CHANCE,
  ERA_SETTLEMENT_CHANCE, ERA_EPIDEMIC_CHANCE, ERA_PROPHET_CHANCE, ERA_DECADE_YEARS, ERA_DRIFT_YEARS,
  ERA_MERGE_BELOW, ERA_REMATERIALIZE_MAX, ERA_FAMINE_FOODSEC, ERA_PRIEST_SHARE, ERA_IDOL_DEVSHARE,
  ERA_TEMPLE_DEVSHARE, ERA_TEMPLE_POP,
} from './era/model.js';
export type {
  EraAggregate, EraBandCounts, EraBandAwareness, EraMessenger, EraModelState, EraSeasonExpectation, EraSeasonInfo,
} from './era/model.js';
export { recordEraEvent } from './era/events.js';
export type { EraEvent } from './era/events.js';
export { seasonChronicleDaily, SEASON_DAYS, CHRONICLE_PRIORITY } from './chronicle/season.js';
export { recordHistoricalEvent, recordHistoryFromEvents, historicalEvidenceText, historyEventsBetween, HISTORY_LIMIT, HISTORY_WITNESS_RADIUS } from './history/records.js';
export type { HistoricalEventState, HistoricalEventInput } from './history/records.js';
export { eraChronicleRequests, ERA_CHRONICLE_CHUNK_YEARS } from './chronicle/era.js';
export { applyChronicle } from './chronicle/apply.js';
export { eraEventText, chronicleEventsText } from './chronicle/text.js';
export type { ChronicleEventView } from './chronicle/text.js';
export { rematerialize } from './era/rematerialize.js';
export type { RematerializeResult } from './era/rematerialize.js';
export { applyBiography } from './era/biography.js';
export {
  STONE_CHIP_CHANCE, PARTING_TOOL_CHANCE, RELIC_KIN_RANGE, RELIC_TOOL_KINDS,
  inscriptionStoryIdFor, hasRelicForStory, giveStoneChip, breakArtifactRelic,
  burnArtifactsAt, relicsLeftByExodus, mostUsedTool, partingToolsAtExodus, passRelicsAtDeath,
} from './items/relics.js';
export {
  havenSeed, isDeadMessenger, isDeadFollowerOf, havenEligible, eligibleHavenCompanions,
  havenConfig, populateHavenSim, createHavenSim,
} from './worldgen/haven.js';
export type { HavenConfigOptions, CreateHavenOptions, CreateHavenResult } from './worldgen/haven.js';
export { pressureView } from './views/pressure.js';
export { recordBurnedStructure } from './build/basic.js';
export {
  STRUCTURE_DEFS,
  STRUCTURES,
  SHIP_CAPACITY,
  artifactDecayDaily,
  createStructure,
  shipsDaily,
  structureDecayDaily,
  structureView,
  updateShips,
  waterReachesTile,
} from './build/basic.js';
