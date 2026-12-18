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
export { createMindRequest } from './mind/triggers.js';
export { expiredAt, dayEndTick, dayStartTick } from './mind/expire.js';
export { recomputeLod, lodScore, intervalMultiplier, effectiveLod } from './mind/lod.js';
export { canReach, reachableIds } from './creator/reach.js';
export type { ReachVerdict } from './creator/reach.js';
export { deliverCreatorMessage } from './creator/deliver.js';
export type { CreatorMessageInput } from './creator/deliver.js';
export { prayersDaily, unansweredDays, PRAYER_PATIENCE_DAYS, PRAYER_TRUST_DECAY } from './creator/prayers.js';
export type { PrayerState } from './creator/prayers.js';
export { needsText } from './humans/model.js';
export type { Human } from './humans/model.js';
export { startAction } from './humans/actions.js';
export {
  gateCovenant, keepProbability, knowsRule, recordTest, ruleMatches, targetKey, covenantActionsFor,
  excludeFor, isExcluded, requireBonus, covenantDaily,
} from './covenant/checker.js';
export { faithDaily, worldFaith, peopleFaith, componentsFor, knowsCreator, ALPHA_MIN } from './metrics/faith.js';
export type { FaithDay } from './metrics/faith.js';
export { trySkySighting, tryRiverbedSighting, trySummitSighting, applySignatureTag, worldAwareness } from './metrics/awareness.js';
export type { SightWhere } from './metrics/awareness.js';
export { generateFacts, createWeatherFact, stoneFlawFacts, STONE_FLAW_CHANCE, BURIED_TILE_CHANCE } from './facts/generate.js';
export { revealFact, verify, timeFactsDaily, WITNESS_RANGE } from './facts/reveal.js';
export { performMiracle, harvestMultiplier, MIRACLE_WITNESS_TILES } from './creator/miracles.js';
export type { MiracleKind } from './creator/miracles.js';
export { createDeity, nearRiver, mapFlawToIdol, carveIdol } from './religion/deities.js';
export { foundPeople } from './groups/peoples.js';
export { writeInscription } from './writing/inscribe.js';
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
