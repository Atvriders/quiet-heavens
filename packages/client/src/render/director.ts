import type { SimEvent } from '@qh/contracts';
export interface Shot {
  id: number;
  seq: number;
  priority: number;
  at: number;
  x: number;
  y: number;
  kind: SimEvent['type'];
}
export function subject(ev: SimEvent) {
  switch (ev.type) {
    case 'people.founded':
      return { id: ev.leaderId ?? ev.memberIds[0], priority: 6 };
    case 'human.died':
      return { id: ev.humanId, priority: 5 };
    case 'human.born':
      return { id: ev.motherId, priority: 4 };
    case 'human.argued':
      return { id: ev.humanId, priority: 2 };
    case 'relationship.reconciled':
      return { id: ev.a, priority: 2 };
    case 'human.fought':
      return { id: ev.humanId, priority: 4 };
    case 'mob.formed':
    case 'rescued':
    case 'persecution.burned':
      return { id: ev.targetId, priority: 4 };
    case 'human.discovered':
      return ev.first ? { id: ev.humanId, priority: 3 } : undefined;
    case 'prayer':
      return { id: ev.humanId, priority: 1 };
  }
  return undefined;
}
export function nextShot<T extends Shot>(queue: T[], now: number, last: number, recent: number[]) {
  if (last && now - last < 8500) return;
  return queue
    .filter((s) => now - s.at <= 22000 && !recent.includes(s.id))
    .sort((a, b) => b.priority - a.priority || b.seq - a.seq)[0];
}
