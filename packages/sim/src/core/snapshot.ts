import { legacyPlaceMemory } from './places.js';
import { canonicalStringify, decodeUtf8, encodeUtf8 } from './canonical.js';
import type { WorldState } from './state.js';
import { emptyMurmurState } from '../murmur/state.js';
import { emptyAgeMeta } from '../ages/ages.js';
import { loadedDiaries } from '../talk/diary.js';
import { wholeHuman, wholeNode, wholeRegard, wholeStructure, wholeTie } from './shapes.js';

export const SNAPSHOT_SCHEMA = 1;

export interface SnapshotEnvelope {
  schema: number;
  state: WorldState;
}

export function encodeSnapshot(state: WorldState): Uint8Array {
  return encodeUtf8(canonicalStringify({ schema: SNAPSHOT_SCHEMA, state }));
}

export function decodeSnapshot(bytes: Uint8Array): WorldState {
  const env = JSON.parse(decodeUtf8(bytes)) as SnapshotEnvelope;
  if (env.schema !== SNAPSHOT_SCHEMA) throw new Error(`unsupported snapshot schema ${env.schema}`);
  return normalizeState(env.state);
}

/** Snapshots written before P3 lack the mind fields; fill them in additively. */
function normalizeState(s: WorldState): WorldState {
  for (const event of s.history ?? []) {
    event.summary = event.summary.replace(/disputed land near \d+,\d+\.$/, 'disputed this land.');
    event.consequences = event.consequences.map((text) => text.replace(/stood at \d+,\d+\.$/, 'stood here.'));
  }
  s.persecutions ??= []; // worlds saved by v1.0.0
  s.exoduses ??= [];
  s.interventions ??= 0; // ext: r3 C-INTERVENTIONS
  s.signSeenLog ??= []; // ext: r3 C-SIGNS
  s.copyCheckLog ??= []; // ext: r3 C-CANON
  s.denouncements ??= []; // ext: r3 C-CANON
  s.kingdoms ??= []; // ext: r3 C-KINGDOM
  s.hunts ??= []; // ext: r3 C-KINGDOM
  s.focus ??= { followedId: null, selectedId: null, openThreadIds: [] };
  s.mindRuntime ??= {
    maxFocal: 6,
    maxActive: 18,
    maxRequestsPerMinute: 60,
    createdPerMin: 0,
    projectedUsdPerHour: 0,
    pacingUsdPerHour: 0,
    speedIndex: 0,
    ecoMode: false,
  };
  s.mindRequests ??= [];
  s.newMindRequests ??= [];
  s.mindSeq ??= 0;
  s.lastBigSalienceTick ??= {};
  s.mindTagsDaily ??= {};
  s.murmur ??= emptyMurmurState();
  s.publicLog ??= [];
  s.age ??= emptyAgeMeta();
  s.eraEvents ??= [];
  s.eraModel ??= null;
  s.chronicle ??= [];
  s.messengerId ??= null;
  s.prayers ??= [];
  s.covenantTests ??= [];
  s.covenantDaily ??= {};
  s.faithLedger ??= [];
  s.faithDailyWorld ??= {};
  s.householdLexicons ??= {};
  for (const p of s.people) p.lexicon ??= {};
  s.humans = s.humans.map(wholeHuman);
  s.structures = s.structures.map(wholeStructure);
  s.nodes = s.nodes.map(wholeNode);
  s.ties = s.ties.map(wholeTie);
  s.regards = s.regards.map(wholeRegard);
  for (const h of s.humans) {
    h.lifeSummary ??= '';
    h.recentMoments = (h.recentMoments ?? []).map((text) => legacyPlaceMemory(text, h.homeX, h.homeY));
    h.mind ??= { planDebt: 0, reflectDebt: 0, lastPlanTick: null, lastReflectTick: null };
    h.lexicon ??= {};
    h.heardWords ??= {};
    h.privateWords ??= {};
    h.lexiconLearned ??= false;
    h.recentLines ??= [];
  }
  loadedDiaries(s);
  return s;
}
