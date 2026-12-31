import { z } from 'zod';
import { ACTION_KINDS, DISCOVERIES, FACETS, MOMENT_KINDS, TRAITS } from '@qh/contracts';

export const Emotion = z.enum(['joy', 'gratitude', 'awe', 'love', 'grief', 'fear', 'anger', 'shame', 'doubt', 'loneliness', 'hope']);
export const Tags = z.object({
  mentionsCreator: z.boolean(),
  stanceToCreator: z.number().min(-1).max(1),
  thinksOfCreator: z.boolean(),
  signature: z.enum(['none', 'pattern', 'meaningful', 'maker']),
  emotions: z.array(Emotion).max(3),
});
const Memory = z.object({ text: z.string().min(1).max(280), importance: z.number().int().min(1).max(10) });
const RelChange = z.object({
  name: z.string().max(40),
  affinity: z.number().int().min(-15).max(15),
  trust: z.number().int().min(-15).max(15),
  respect: z.number().int().min(-10).max(10),
});
const Idea = z.object({ description: z.string().max(140), discovery: z.enum(DISCOVERIES).nullable() });
const Act = z.object({ action: z.enum(ACTION_KINDS), target: z.string().max(60).nullable() });
const Coin = z.array(z.string().max(40)).max(2);

export const PlanOut = z.object({
  thought: z.string().max(240),
  intentions: z.array(Act.extend({
    when: z.enum(['morning', 'midday', 'afternoon', 'evening', 'night', 'any']),
    why: z.string().max(100),
  })).min(1).max(5),
  prayer: z.string().max(200).nullable(),
  prayerTo: z.string().max(40).nullable(),
  idea: Idea.nullable(),
  coin: Coin,
  tags: Tags,
});
export const ReactOut = z.object({
  thought: z.string().max(240),
  says: z.array(z.object({ to: z.string().max(40).nullable(), text: z.string().max(160) })).max(2),
  memory: Memory,
  prayer: z.string().max(200).nullable(),
  prayerTo: z.string().max(40).nullable(),
  decision: Act.nullable(),
  beliefUpdate: z.object({ conception: z.string().max(200).nullable(), doubt: z.string().max(120).nullable() }),
  relationshipChanges: z.array(RelChange).max(3),
  idea: Idea.nullable(),
  coin: Coin,
  tags: Tags,
});
export const SceneOut = z.object({
  lines: z.array(z.object({
    speaker: z.string().max(40),
    text: z.string().max(160),
    gesture: z.string().max(60).nullable(),
    mentionsCreator: z.boolean(),
    stance: z.number().min(-1).max(1),
  })).min(2).max(8),
  coined: z.array(z.object({ concept: z.string().max(40), by: z.string().max(40) })).max(2),
  outcomes: z.array(z.object({
    name: z.string().max(40),
    memory: Memory,
    relationshipChanges: z.array(RelChange).max(3),
    taught: z.enum(DISCOVERIES).nullable(),
    storyTold: z.boolean(),
    tags: Tags,
  })).min(1).max(4),
});
export const TurnOut = z.object({
  says: z.string().max(160),
  gesture: z.string().max(60).nullable(),
  thought: z.string().max(200),
  endConversation: z.boolean(),
  memory: Memory.nullable(),
  relationshipChanges: z.array(RelChange).max(2),
  coin: Coin,
  tags: Tags,
});
export const ReflectOut = z.object({
  insights: z.array(Memory).min(1).max(3),
  lifeSummary: z.string().max(400),
  conception: z.string().max(200),
  doubts: z.array(z.string().max(120)).max(3),
  devotionShift: z.array(z.object({ deity: z.string().max(40), delta: z.number().min(-0.2).max(0.2) })).max(3),
  summary: z.string().max(600).nullable(),
  traitShift: z.object({ trait: z.enum(TRAITS), delta: z.number().min(-0.05).max(0.05) }).nullable(),
  tags: Tags,
});
export const DecideOut = z.object({
  choice: z.string().max(40),
  reason: z.string().max(200),
  says: z.string().max(160).nullable(),
  tags: Tags,
});
export const ReplyOut = z.object({
  reply: z.string().min(1).max(300),
  thought: z.string().max(240),
  memory: Memory,
  conception: z.string().max(200),
  willDo: Act.nullable(),
  tellOthers: z.boolean(),
  coin: Coin,
  tags: Tags,
});
/** r7 C-MATTERS: what an Eco answer leaves behind besides its words. No AI model is asked for it (see ECO_SCHEMAS). */
const ShortText = z.string().max(200);
const TalkStateOut = z.object({
  tick: z.number().int(), matter: z.string().min(1).max(60), facet: z.enum(FACETS), state: z.string().max(40),
  who: z.array(z.number().int()).max(3), moment: z.object({ kind: z.enum(MOMENT_KINDS), tick: z.number().int() }).nullable(), day: z.number().int().nullable(), thing: z.string().max(80).nullable(),
  waits: z.object({ turn: z.string().max(60), tick: z.number().int(), who: z.number().int().nullable() }).nullable(), asked: z.array(z.object({ about: z.string().max(100), tick: z.number().int() })).max(12),
  name: z.string().max(24).nullable(), you: z.array(ShortText).max(6), words: z.array(z.object({ word: z.string().max(40), means: ShortText })).max(12),
  hurt: z.object({ times: z.number().int().min(1).max(5), tick: z.number().int() }).nullable(),
});
const ErrandOut = z.object({ act: z.enum(ACTION_KINDS), target: z.string().max(60).nullable(), later: z.boolean(), then: z.enum(['peace', 'gift']).nullable(), done: ShortText.min(1), failed: ShortText.min(1), lacking: ShortText.min(1) });
export const TalkLeftOut = z.object({
  state: TalkStateOut, errand: ErrandOut.nullable(),
  deal: ErrandOut.extend({ wonder: z.string().min(1).max(30), first: z.enum(['they', 'voice']), late: ShortText, kept: ShortText }).nullable(),
  off: z.enum(['errand', 'deal']).optional(),
  foretold: z.object({ came: ShortText.min(1), not: ShortText.min(1) }).nullable(), tone: z.number().min(-1).max(1),
});
export const NameOut = z.object({
  name: z.string().min(1).max(24),
  gloss: z.string().max(60),
  domain: z.enum(['river', 'sun', 'stone', 'sky', 'ancestor', 'voice']).nullable(),
});
export const RetellOut = z.object({ text: z.string().min(1).max(600) });
export const CompileOut = z.object({
  rules: z.array(z.object({
    mode: z.enum(['FORBID', 'REQUIRE']),
    action: z.string().max(20),
    target: z.object({
      kind: z.enum(['landmark', 'resource', 'item', 'human', 'deity', 'any']),
      id: z.string().max(40).nullable(),
      resource: z.string().max(20).nullable(),
      item: z.string().max(20).nullable(),
      role: z.string().max(20).nullable(),
    }),
    when: z.object({
      season: z.enum(['spring', 'summer', 'autumn', 'winter']).nullable(),
      everyNthDay: z.number().int().min(2).max(120).nullable(),
      timeOfDay: z.enum(['day', 'night']).nullable(),
    }).nullable(),
    frequency: z.object({ perDays: z.number().int().min(1).max(120), min: z.number().int().min(1).max(20) }).nullable(),
    text: z.string().max(160),
    checkable: z.boolean(),
    confidence: z.number().min(0).max(1),
  })).max(5),
  notes: z.string().max(200),
});
export const MurmurPlanOut = z.object({
  assessment: z.string().max(400),
  whispers: z.array(z.object({
    target: z.string().max(40),
    text: z.string().max(220),
    tactic: z.enum(['credit', 'silence', 'tangible', 'weather', 'grievance', 'fear', 'pride', 'make_it_cost', 'other']),
    rationale: z.string().max(200),
  })).max(15),
  notes: z.string().max(300),
});
export const MurmurChatOut = z.object({ reply: z.string().min(1).max(500), mood: z.enum(['cold', 'amused', 'curious', 'defiant', 'weary']) });
export const ChronicleOut = z.object({ title: z.string().max(80), text: z.string().max(1200) });
export const BiographyOut = z.object({
  people: z.array(z.object({
    key: z.string().max(20),
    lifeSummary: z.string().max(400),
    memories: z.array(Memory).max(3),
    conception: z.string().max(200),
  })).max(6),
});

export const SCHEMAS = {
  PLAN: PlanOut, REACT: ReactOut, CONVERSE_SCENE: SceneOut, CONVERSE_TURN: TurnOut, REFLECT: ReflectOut,
  DECIDE: DecideOut, REPLY: ReplyOut, NAME: NameOut, RETELL: RetellOut, COMPILE: CompileOut,
  MURMUR_PLAN: MurmurPlanOut, MURMUR_CHAT: MurmurChatOut, CHRONICLE: ChronicleOut, BIOGRAPHY: BiographyOut,
} as const;

export type SchemaName = keyof typeof SCHEMAS;
/** r7: how an answer of the Eco engine is checked. What an AI model is asked for stays exactly as it was. */
export const ECO_SCHEMAS = {
  ...SCHEMAS,
  REPLY: ReplyOut.extend({ left: TalkLeftOut.optional() }),
  /** C-GOSSIP: the news of `payload.news` was told */
  CONVERSE_SCENE: SceneOut.extend({ told: z.boolean().optional() }),
} as const;
