import { clipText } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { forecast } from '../weather/now.js';
import { kinDeathWithin10Days } from './perceive.js';

/** P6.5: the four target situations the whisper corpus is written for. */
export type WhisperSituation = 'crisis' | 'want' | 'doubt' | 'calm';
export const WHISPER_SITUATIONS: readonly WhisperSituation[] = ['crisis', 'want', 'doubt', 'calm'];

export function whisperSituationFor(state: WorldState, h: Human): WhisperSituation {
  if (kinDeathWithin10Days(state, h) || h.needs.safety < 30) return 'crisis';
  if (h.needs.satiety < 30 || h.needs.social < 30) return 'want';
  if (!h.belief.heardVoice || h.belief.faith < 25 || h.belief.doubts.length > 0) return 'doubt';
  return 'calm';
}

/**
 * The target's latest real achievement from the public record ("learned FARMING",
 * "made a hut", "wrote an inscription", "led a new people away").
 */
export function latestAchievementFor(state: WorldState, h: Human): string | null {
  for (let i = state.publicLog.length - 1; i >= 0; i--) {
    const e = state.publicLog[i]!;
    if (!e.people.includes(h.id) || !e.text.startsWith(`${h.name} `)) continue;
    const rest = e.text.slice(h.name.length + 1).replace(/\.$/, '').trim();
    if (/^(learned|made|wrote|led|spoke)\b/.test(rest)) return rest;
  }
  return null;
}

/** The target's latest still-open prayer, if they have one. */
export function latestUnansweredPrayerFor(state: WorldState, h: Human): string | null {
  for (let i = state.prayers.length - 1; i >= 0; i--) {
    const p = state.prayers[i]!;
    if (p.humanId !== h.id || p.status !== 'open') continue;
    const t = p.text.trim();
    if (t) return clipText(t, 90);
  }
  return null;
}

/** A real forecast hint for the weather tactic ("rain in 2 days"), or null. */
export function forecastHintFor(state: WorldState): string | null {
  const rows = forecast(state, 7);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.precipMm > 0 || r.regime === 'wet' || r.sky === 'rain' || r.sky === 'storm') {
      return i === 0 ? 'rain today' : `rain in ${i} day${i === 1 ? '' : 's'}`;
    }
  }
  return null;
}
