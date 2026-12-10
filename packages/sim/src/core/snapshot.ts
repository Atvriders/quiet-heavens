import { canonicalStringify, decodeUtf8, encodeUtf8 } from './canonical.js';
import type { WorldState } from './state.js';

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
  return env.state;
}
