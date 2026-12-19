import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';

const DAY = TICKS_PER_DAY;

interface SignSeenLogEntry {
  humanId: number;
  tick: number;
}
interface HuntStateLike {
  targetId: number;
  startedTick: number;
  endedTick?: number | null;
  active?: boolean;
}
interface HumanStatusExt {
  status?: string;
  statusSinceTick?: number;
}
interface StateSituationExt {
  signSeenLog?: SignSeenLogEntry[];
  hunts?: HuntStateLike[];
}

/**
 * C-ECO-R3 §5: the speaker's most recent situation, or undefined when none
 * applies. Situations: marked (door marked in the last 60 days), burned (home
 * burned in the last 120 days), exiled (lives in a settlement founded by an
 * exodus), persecuted (on a running tally), haven (lives in a haven world),
 * witnessed_sign (saw a sign in the last 30 days; P12.2), servant (status
 * servant or temple_servant; P12.6), hunted (target of a running hunt; P12.6).
 */
export function speakerSituation(state: WorldState, h: Human): string | undefined {
  const candidates: Array<{ name: string; tick: number; order: number }> = [];
  const add = (name: string, tick: number) => candidates.push({ name, tick, order: candidates.length });

  // marked: their door was marked in the last 60 days.
  for (const p of state.persecutions ?? []) {
    for (const mark of p.marks ?? []) {
      if (mark.targetId !== h.id) continue;
      if (state.tick - mark.markedTick <= 60 * DAY) add('marked', mark.markedTick);
    }
  }
  // burned: their home was burned in the last 120 days.
  for (const e of state.exodusHarm ?? []) {
    if (e.kind === 'burned' && e.humanId === h.id && state.tick - e.tick <= 120 * DAY) add('burned', e.tick);
  }
  // exiled: they live in a settlement founded by an exodus.
  for (const ex of state.exoduses ?? []) {
    if (ex.settlementId === null) continue;
    const settlement = state.settlements.find((s) => s.id === ex.settlementId);
    if (!settlement || settlement.peopleId !== h.peopleId) continue;
    add('exiled', ex.arrivedTick ?? ex.startedTick);
  }
  // persecuted: they are on a running tally.
  for (const p of state.persecutions ?? []) {
    if (p.endedTick !== null) continue;
    if (p.targets.includes(h.id) && !p.done.includes(h.id)) add('persecuted', p.startedTick);
  }
  // haven: they live in a haven world.
  if (state.config.kind === 'haven') add('haven', state.config.havenLink?.grantedTick ?? 0);

  const ext = state as unknown as StateSituationExt;
  // witnessed_sign: saw a sign in the last 30 days (recorded by P12.2).
  for (const seen of ext.signSeenLog ?? []) {
    if (seen.humanId === h.id && state.tick - seen.tick <= 30 * DAY) add('witnessed_sign', seen.tick);
  }
  // servant: status servant or temple_servant (C-KINGDOM, P12.6).
  const status = (h as unknown as HumanStatusExt).status;
  if (status === 'servant' || status === 'temple_servant') {
    add('servant', (h as unknown as HumanStatusExt).statusSinceTick ?? 0);
  }
  // hunted: target of a running hunt (C-KINGDOM, P12.6).
  for (const hunt of ext.hunts ?? []) {
    if (hunt.targetId === h.id && hunt.endedTick == null && hunt.active !== false) add('hunted', hunt.startedTick);
  }

  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => b.tick - a.tick || a.order - b.order);
  return candidates[0]!.name;
}
