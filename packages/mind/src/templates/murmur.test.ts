import { Rng } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../schemas.js';
import { ecoMurmurChat, ecoMurmurPlan, MURMUR_CHAT_BANK, MURMUR_TEMPLATES, renderWhisperTemplate } from './murmur.js';

describe('P6.2 Eco MURMUR_PLAN rule', () => {
  const payload = {
    whispersAvailable: 9,
    forecastText: 'today: rain, rain, rain 4mm\nday +1: clear, normal, rain 0mm',
    people: [
      { name: 'Ash', faith: 70, knowsCreator: true, ageYears: 30 },
      { name: 'Cedar', faith: 20, knowsCreator: true, ageYears: 28 },
      { name: 'Rowan', faith: 5, knowsCreator: false, ageYears: 22 },
      { name: 'Tam', faith: 55, knowsCreator: true, ageYears: 40 },
    ],
  };

  it('targets the lowest-faith person who knows the Creator, not the lowest-faith unbeliever', () => {
    const out = ecoMurmurPlan(payload, Rng.fromSeed(1, 'eco-murmur-plan'));
    expect(SCHEMAS.MURMUR_PLAN.safeParse(out).success).toBe(true);
    expect(out.whispers).toHaveLength(9);
    expect(out.whispers.every((w) => w.target === 'Cedar')).toBe(true);
    expect(out.whispers.some((w) => w.target === 'Rowan')).toBe(false);
  });

  it('chooses every whisper from the template bank, rotated across tactics, ≤ 30 words', () => {
    const out = ecoMurmurPlan(payload, Rng.fromSeed(2, 'eco-murmur-plan'));
    const tactics = new Set(out.whispers.map((w) => w.tactic));
    expect(tactics.size).toBe(7);
    for (const w of out.whispers) {
      const bank = MURMUR_TEMPLATES[w.tactic as keyof typeof MURMUR_TEMPLATES];
      expect(bank).toBeDefined();
      const rendered = bank.map((t) => renderWhisperTemplate(t, w.target));
      expect(rendered).toContain(w.text);
      expect(w.text.split(/\s+/).length).toBeLessThanOrEqual(30);
    }
  });

  it('is deterministic per seed, varies across seeds, caps at 15 and waits with no knowers', () => {
    const a = ecoMurmurPlan(payload, Rng.fromSeed(3, 'eco-murmur-plan'));
    const b = ecoMurmurPlan(payload, Rng.fromSeed(3, 'eco-murmur-plan'));
    const c = ecoMurmurPlan(payload, Rng.fromSeed(4, 'eco-murmur-plan'));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    expect(ecoMurmurPlan({ ...payload, whispersAvailable: 40 }, Rng.fromSeed(1, 'x')).whispers.length).toBe(15);
    const none = ecoMurmurPlan({ ...payload, people: payload.people.map((p) => ({ ...p, knowsCreator: false })) }, Rng.fromSeed(1, 'x'));
    expect(none.whispers).toEqual([]);
    expect(SCHEMAS.MURMUR_PLAN.safeParse(none).success).toBe(true);
  });

  it('P6.4 Eco MURMUR_CHAT answers in character, never servile, mood follows the Maker words', () => {
    const amused = ecoMurmurChat({ creatorMessage: 'Please forgive me, I beg you.' }, Rng.fromSeed(1, 'chat'));
    expect(amused.mood).toBe('amused');
    const defiant = ecoMurmurChat({ creatorMessage: 'Be quiet and leave them alone.' }, Rng.fromSeed(1, 'chat'));
    expect(defiant.mood).toBe('defiant');
    const curious = ecoMurmurChat({ creatorMessage: 'Who are you?' }, Rng.fromSeed(1, 'chat'));
    expect(curious.mood).toBe('curious');
    const a = ecoMurmurChat({ creatorMessage: 'Hello.' }, Rng.fromSeed(2, 'chat'));
    const b = ecoMurmurChat({ creatorMessage: 'Hello.' }, Rng.fromSeed(2, 'chat'));
    expect(a).toEqual(b);
    expect(MURMUR_CHAT_BANK).toContain(a.reply);
    expect(SCHEMAS.MURMUR_CHAT.safeParse(a).success).toBe(true);
    expect(a.reply.length).toBeGreaterThan(0);
    expect(a.reply.length).toBeLessThanOrEqual(500);
  });
});
