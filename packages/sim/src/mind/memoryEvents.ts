import { clipText } from '@qh/contracts';
import type { MemoryKind } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';

export interface MemoryWrite {
  kind: MemoryKind;
  text: string;
  importance: number;
  people?: number[];
  tags?: string[];
  core?: boolean;
}

/**
 * memory.write (ext: P3.5): the sim never stores memories; the server inserts
 * them from this side-channel event (C-SIM, C-MEMORY).
 */
export function emitMemoryWrite(state: WorldState, humanId: number, mem: MemoryWrite): void {
  emit(state, 'memory.write', {
    humanId,
    kind: mem.kind,
    text: clipText(mem.text, 280),
    importance: Math.max(1, Math.min(10, Math.round(mem.importance))),
    people: mem.people ?? [],
    tags: mem.tags ?? [],
    core: mem.core ?? false,
  });
}
