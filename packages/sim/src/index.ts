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
