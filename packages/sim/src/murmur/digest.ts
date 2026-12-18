import { TICKS_PER_DAY, type SimEvent } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { ageOf, needsText } from '../humans/model.js';
import { forecast } from '../weather/now.js';

/**
 * P6.2 the Murmur's public digest. PUBLIC ONLY: public events, public
 * utterances (recentLines), needs, moods, relationships, expressed beliefs.
 * Never REFLECT outputs, private thoughts (recentMoments) or Creator threads.
 */

export interface PublicEvent {
  tick: number;
  text: string;
  people: number[];
}

export const PUBLIC_LOG_LIMIT = 80;
export const FORECAST_DAYS = 7;

function nameOf(state: WorldState, id: unknown): string {
  return state.humans.find((h) => h.id === id)?.name ?? 'someone';
}

/** Records the public part of the tick's events (never whispers, never creator messages). */
export function recordPublicEvents(state: WorldState, events: readonly SimEvent[]): void {
  for (const ev of events) {
    let entry: PublicEvent | null = null;
    switch (ev.type) {
      case 'human.born':
        entry = { tick: ev.tick, text: `${nameOf(state, ev.humanId)} was born.`, people: [ev.humanId as number] };
        break;
      case 'human.died':
        entry = { tick: ev.tick, text: `${nameOf(state, ev.humanId)} died.`, people: [ev.humanId as number] };
        break;
      case 'human.discovered':
        entry = {
          tick: ev.tick,
          text: `${nameOf(state, ev.humanId)} learned ${String(ev.discovery)}.`,
          people: [ev.humanId as number],
        };
        break;
      case 'structure.built':
        entry = { tick: ev.tick, text: `A ${String(ev.kind).replace(/_/g, ' ')} was built.`, people: [] };
        break;
      case 'artifact.made':
        entry = {
          tick: ev.tick,
          text: `${nameOf(state, ev.makerId)} made a ${String(ev.kind)}.`,
          people: [ev.makerId as number],
        };
        break;
      case 'inscription.made':
        entry = { tick: ev.tick, text: `${nameOf(state, ev.makerId)} wrote an inscription.`, people: [ev.makerId as number] };
        break;
      case 'people.founded':
        entry = { tick: ev.tick, text: `${nameOf(state, ev.leaderId)} led a new people away.`, people: [ev.leaderId as number] };
        break;
      case 'mob.incited':
        entry = {
          tick: ev.tick,
          text: `${nameOf(state, ev.inciterId)} spoke against ${nameOf(state, ev.targetId)}.`,
          people: [ev.inciterId as number, ev.targetId as number],
        };
        break;
      case 'prophecy.claimed':
        entry = { tick: ev.tick, text: `${nameOf(state, ev.claimantId)} spoke a prophecy.`, people: [ev.claimantId as number] };
        break;
      case 'prophecy.resolved':
        entry = {
          tick: ev.tick,
          text: ev.fulfilled === true ? 'A prophecy came true.' : 'A prophecy failed.',
          people: [],
        };
        break;
      default:
        break;
    }
    if (entry) state.publicLog.push(entry);
  }
  if (state.publicLog.length > PUBLIC_LOG_LIMIT) {
    state.publicLog = state.publicLog.slice(-PUBLIC_LOG_LIMIT);
  }
}

/** Exactly 7 forecast days (C-MURMUR). */
export function forecastTextFor(state: WorldState, days = FORECAST_DAYS): string {
  const rows = forecast(state, days);
  return rows
    .map((d, i) => {
      const label = i === 0 ? 'today' : `day +${i}`;
      const wind = d.windStrength > 0 ? `, wind ${d.wind} ${d.windStrength}` : '';
      return `${label}: ${d.sky}, ${d.regime}, rain ${d.precipMm}mm, ${Math.round(d.tMinC)}..${Math.round(d.tMaxC)}C${wind}, river ${d.riverLevel.toFixed(2)}`;
    })
    .join('\n');
}

function moodWord(mood: number): string {
  if (mood >= 30) return 'happy';
  if (mood >= -10) return 'steady';
  if (mood >= -50) return 'low';
  return 'wretched';
}

/** Structured candidates for the Eco rule (lowest faith among those who know the Creator). */
export function murmurCandidates(state: WorldState): Array<{ name: string; faith: number; knowsCreator: boolean; ageYears: number }> {
  return state.humans
    .filter((h) => h.alive)
    .map((h) => ({
      name: h.name,
      faith: Math.round(h.belief.faith * 10) / 10,
      knowsCreator: h.belief.heardVoice,
      ageYears: Math.round(ageOf(h, state.tick)),
    }));
}

/** Public view of the living: needs, moods, roles, expressed beliefs, public utterances. */
export function peopleDigestFor(state: WorldState): string {
  const lines: string[] = [];
  for (const h of state.humans) {
    if (!h.alive) continue;
    const people = state.people.find((p) => p.id === h.peopleId)?.name ?? 'the people';
    const roles = h.roles.length > 0 ? h.roles.join(', ') : 'no role';
    const says = h.recentLines.slice(-2).map((l) => `"${l}"`).join(' ');
    lines.push(
      `- ${h.name} (${people}), ${Math.round(ageOf(h, state.tick))} years, ${roles}. Needs: ${needsText(h.needs)}. Mood: ${moodWord(h.mood)}. Faith: ${Math.round(h.belief.faith)}${h.belief.heardVoice ? ', knows the Creator' : ', does not know the Creator'}. Believes: "${h.belief.conception}"${says ? `. Says: ${says}` : ''}`,
    );
  }
  return lines.join('\n') || 'No one lives here.';
}

/** The public record of late, newest last. */
export function publicEventsText(state: WorldState): string {
  if (state.publicLog.length === 0) return 'Nothing notable.';
  return state.publicLog.slice(-20).map((e) => `- ${e.text}`).join('\n');
}

/** What the Murmur has done lately and what followed (its own record). */
export function whisperHistoryFor(state: WorldState): string {
  const recent = state.murmur.whispers.slice(-10);
  if (recent.length === 0) return 'Nothing yet.';
  return recent
    .map((w) => {
      const target = state.humans.find((h) => h.id === w.targetId);
      const after = w.faithAfter10d ?? target?.belief.faith ?? w.faithBefore;
      return `- day ${w.day}: ${w.tactic} to ${w.targetName} — ${w.perceived ? 'perceived' : 'dissolved'} (faith ${Math.round(w.faithBefore)} → ${Math.round(after)})`;
    })
    .join('\n');
}

/** Ticks within which a public record entry counts as "recent" for the digest. */
export const RECENT_EVENT_DAYS = 7;

export function recentPublicEvents(state: WorldState): PublicEvent[] {
  const cutoff = state.tick - RECENT_EVENT_DAYS * TICKS_PER_DAY;
  return state.publicLog.filter((e) => e.tick >= cutoff);
}

