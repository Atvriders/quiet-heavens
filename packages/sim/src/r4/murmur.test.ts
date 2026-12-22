// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-MURMUR-R4: what the sim tells the Murmur. It gets its own last 10 replies and last 30 whispers so it need not repeat
// them, and hears about the Herald once. In v1.2.0 `heraldKnown` stayed true for ever after a Herald was made.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { Sim, applyMurmurChat, limitWhisperWords, murmurPlanPayload, queueMurmurPlan, requestMurmurChat } from '../index.js';

function world(): Sim {
  const config = { ...DEFAULT_WORLD_CONFIG, seed: 4, size: 'S' as const, vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false } };
  const sim = Sim.create({ worldId: 'w_r4murmur', config });
  const [x, y] = sim.state.map!.meadow;
  sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true });
  return sim;
}
/** Sends one message and returns the request's payload; `apply` answers it. */
function ask(sim: Sim, n: number): Record<string, unknown> {
  const id = requestMurmurChat(sim.state, { threadId: 1, messageId: n, creatorMessage: `Message ${n}.` });
  return sim.state.mindRequests.find((r) => r.id === id)!.payload;
}
const answer = (sim: Sim, payload: Record<string, unknown>, reply: string, mood = 'amused'): void => applyMurmurChat(sim.state, payload, { reply, mood });

describe('C-MURMUR-R4: what the Murmur is told', () => {
  it('hears of the Herald once: in every request until it has answered one', () => {
    const sim = world();
    expect(ask(sim, 1).heraldKnown).toBe(false);
    sim.createHerald();
    const first = ask(sim, 2);
    expect(first.heraldKnown).toBe(true);
    expect(ask(sim, 3).heraldKnown).toBe(true); // not answered yet
    answer(sim, first, 'A messenger. How crowded it gets up there.');
    expect(ask(sim, 4).heraldKnown).toBe(false);
    // An answer to a message from before the Herald does not use the news up.
    const again = world();
    const early = ask(again, 1);
    again.createHerald();
    answer(again, early, 'Hm.');
    expect(ask(again, 2).heraldKnown).toBe(true);
  });

  it('the news survives saving and loading', () => {
    const sim = world();
    sim.createHerald();
    const copy = structuredClone(sim.state);
    expect(copy.murmur.heraldNews).toBe(true);
  });

  it('gets its own last 10 replies, oldest first, and keeps the mood it ended in', () => {
    const sim = world();
    for (let n = 1; n <= 14; n++) answer(sim, ask(sim, n), `Reply ${n}.`, n % 2 ? 'curious' : 'weary');
    const payload = ask(sim, 15);
    expect(payload.recentReplies).toEqual(Array.from({ length: 10 }, (_, i) => `Reply ${i + 5}.`));
    expect(payload.mood).toBe('weary');
  });

  it('gets its last 30 whispers with a new plan, placed or waiting', () => {
    const sim = world();
    queueMurmurPlan(sim.state, { whispers: Array.from({ length: 34 }, (_, i) => ({ target: 'Ash', text: `Whisper number ${i}.`, tactic: 'doubt', rationale: '' })) });
    const { recentWhispers } = murmurPlanPayload(sim.state);
    expect(recentWhispers.length).toBeGreaterThan(0);
    expect(recentWhispers.length).toBeLessThanOrEqual(30);
    expect(recentWhispers.every((w) => /^Whisper number \d+\.$/.test(w))).toBe(true);
  });

  it('a whisper that is too long keeps its whole sentences, or is refused; it is never cut inside one', () => {
    const ten = 'The river does not care who thanks it for rising.';
    expect(limitWhisperWords(`${ten} ${ten} ${ten} ${ten}`)).toBe(`${ten} ${ten} ${ten}`);
    expect(limitWhisperWords(ten)).toBe(ten);
    expect(limitWhisperWords(Array.from({ length: 31 }, () => 'rain').join(' '))).toBe('');
  });
});
