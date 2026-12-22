import { clipText } from '@qh/contracts';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import type { WorldState } from '../core/state.js';

interface BiographyPersonOut {
  key?: unknown;
  lifeSummary?: unknown;
  memories?: unknown;
  conception?: unknown;
}

interface BiographyOutLike {
  people?: unknown;
}

/**
 * P7.4: a validated BIOGRAPHY result updates the named people's life summary,
 * conception and memories (memory.write events). Keys are human ids as strings.
 */
export function applyBiography(state: WorldState, out: BiographyOutLike): number {
  const people = Array.isArray(out.people) ? (out.people as BiographyPersonOut[]) : [];
  let applied = 0;
  for (const p of people) {
    const id = Number(p.key);
    if (!Number.isInteger(id)) continue;
    const h = state.humans.find((x) => x.id === id);
    if (!h) continue;
    if (typeof p.lifeSummary === 'string' && p.lifeSummary.trim()) {
      h.lifeSummary = clipText(p.lifeSummary, 400);
      applied += 1;
    }
    if (typeof p.conception === 'string' && p.conception.trim()) {
      h.belief.conception = clipText(p.conception, 200);
    }
    if (Array.isArray(p.memories)) {
      for (const m of p.memories.slice(0, 3)) {
        const mem = m as { text?: unknown; importance?: unknown };
        if (typeof mem.text !== 'string' || !mem.text.trim()) continue;
        const importance = typeof mem.importance === 'number' ? Math.round(mem.importance) : 3;
        emitMemoryWrite(state, h.id, {
          kind: 'reflection',
          text: mem.text,
          importance,
          tags: ['biography'],
        });
      }
    }
  }
  return applied;
}
