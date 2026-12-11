import { Rng, type ProviderId } from '@qh/contracts';
import type { CompletionRequest, CompletionResult, ProviderAdapter } from './types.js';

/**
 * The Eco adapter: no network, no model. Until the full engine lands (P3.8) it
 * answers with a schema-valid template chosen deterministically from the request
 * id, so Eco worlds still speak, plan and reflect.
 */
export function ecoCompletion(
  req: CompletionRequest,
  seedFor: (req: CompletionRequest) => number = () => 1,
): CompletionResult {
  const rng = new Rng([seedFor(req) >>> 0, 0, 0, 0]);
  return {
    text: JSON.stringify(ecoOutput(req, rng)),
    refusal: false,
    model: 'eco',
    latencyMs: 0,
    usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, reasoningTokens: 0 },
  };
}

export function ecoAdapter(seedFor: (req: CompletionRequest) => number = () => 1): ProviderAdapter {
  return {
    id: 'eco' as ProviderId,
    async complete(req: CompletionRequest): Promise<CompletionResult> {
      return ecoCompletion(req, seedFor);
    },
  };
}

const TAGS = {
  mentionsCreator: false,
  stanceToCreator: 0,
  thinksOfCreator: false,
  signature: 'none' as const,
  emotions: [] as string[],
};

/** The P-TEMPLATES stub, also used as the engine's fallback for later-phase kinds. */
export function ecoFallback(schemaName: string): unknown {
  return ecoOutput({ schemaName } as CompletionRequest, new Rng([1, 0, 0, 0]));
}

function ecoOutput(req: CompletionRequest, rng: Rng): unknown {
  switch (req.schemaName) {
    case 'PLAN':
      return {
        thought: 'The day is mine to use.',
        intentions: [
          { action: 'EXPLORE', target: null, when: 'morning', why: 'the island is not yet known' },
          { action: 'EAT', target: null, when: 'midday', why: 'food is the first work' },
          { action: 'DRINK', target: null, when: 'afternoon', why: 'the river is close' },
          { action: 'SLEEP', target: null, when: 'night', why: 'night is for sleeping' },
        ],
        prayer: null,
        prayerTo: null,
        idea: null,
        coin: [],
        tags: TAGS,
      };
    case 'REACT':
      return {
        thought: 'This will be remembered.',
        says: [],
        memory: { text: 'Something happened today worth keeping.', importance: 5 },
        prayer: null,
        prayerTo: null,
        decision: null,
        beliefUpdate: { conception: null, doubt: null },
        relationshipChanges: [],
        idea: null,
        coin: [],
        tags: TAGS,
      };
    case 'CONVERSE_SCENE': {
      const names = personaNames(req.system.persona);
      const a = names[0] ?? 'a';
      const b = names[1] ?? 'b';
      return {
        lines: [
          { speaker: a, text: 'The river is high today.', gesture: null, mentionsCreator: false, stance: 0 },
          { speaker: b, text: 'It is. We should keep to the high ground.', gesture: null, mentionsCreator: false, stance: 0 },
        ],
        coined: [],
        outcomes: [
          { name: a, memory: { text: `Talked with ${b} by the water.`, importance: 3 }, relationshipChanges: [{ name: b, affinity: 2, trust: 1, respect: 0 }], taught: null, storyTold: false, tags: TAGS },
          { name: b, memory: { text: `Talked with ${a} by the water.`, importance: 3 }, relationshipChanges: [{ name: a, affinity: 2, trust: 1, respect: 0 }], taught: null, storyTold: false, tags: TAGS },
        ],
      };
    }
    case 'CONVERSE_TURN':
      return {
        says: 'I hear you.',
        gesture: null,
        thought: 'They mean well.',
        endConversation: false,
        memory: null,
        relationshipChanges: [],
        coin: [],
        tags: TAGS,
      };
    case 'REFLECT':
      return {
        insights: [{ text: 'The seasons turn and we turn with them.', importance: 6 }],
        lifeSummary: 'A life of work and weather.',
        conception: 'We are small under a large sky.',
        doubts: [],
        devotionShift: [],
        summary: null,
        traitShift: null,
        tags: TAGS,
      };
    case 'DECIDE':
      return { choice: 'a', reason: 'It is the safer road.', says: null, tags: TAGS };
    case 'NAME':
      return { name: ecoName(rng), gloss: 'a name from the river', domain: null };
    case 'RETELL':
      return { text: 'So it was told, and so it is told again.' };
    default:
      return {};
  }
}

/** The persona block of a scene lists every person as "You are <name>." */
function personaNames(persona: string | null): string[] {
  if (!persona) return [];
  const out: string[] = [];
  for (const m of persona.matchAll(/You are ([^.]+)\./g)) {
    const name = m[1]?.trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

const SYL = ['ka', 'ro', 'mi', 'the', 'lu', 'sa', 'ne', 'vo'];

function ecoName(rng: Rng): string {
  const n = 2 + rng.int(0, 1);
  let out = '';
  for (let i = 0; i < n; i++) out += SYL[rng.int(0, SYL.length - 1)];
  return out.charAt(0).toUpperCase() + out.slice(1);
}
