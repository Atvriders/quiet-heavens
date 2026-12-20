import {
  ACTION_KINDS,
  MIND_KINDS,
  ROLES,
  type MemoryItem,
  type MindKind,
  type MindRequest,
  type PersonContext,
} from '@qh/contracts';
import { toProviderJsonSchema } from '../jsonSchema.js';
import { SCHEMAS } from '../schemas.js';
import { renderContext } from './context.js';
import { renderPersona } from './persona.js';
import { schemaHint } from './schemaHint.js';
import { STABLE_CHRONICLER, STABLE_COMPILER, STABLE_HUMAN, STABLE_MURMUR } from './stable.js';
import type { CompletionRequest } from '../providers/types.js';
import {
  biographyBlock,
  chronicleBlock,
  compileBlock,
  decideBlock,
  murmurChatBlock,
  murmurPlanBlock,
  nameBlock,
  planBlock,
  reactBlock,
  reflectBlock,
  replyBlock,
  retellBlock,
  sceneBlock,
  sceneSystemBlock,
  turnBlock,
} from './kinds/index.js';
import { payloadOf } from './payloads.js';
import type {
  BiographyPayload,
  ChroniclePayload,
  CompilePayload,
  DecidePayload,
  MurmurChatPayload,
  MurmurPlanPayload,
  NamePayload,
  ReactPayload,
  ReflectPayload,
  ReplyPayload,
  RetellPayload,
  ScenePayload,
  TurnPayload,
} from './payloads.js';

export interface RenderExtra {
  /** the model this call is routed to (from settings, never from the prompt) */
  model: string;
  /**
   * A perceived whisper is pending: it becomes an unattributed thought. Never
   * the Murmur's name, never who sent it (03-prompts.md, P-CONTEXT).
   */
  intrusive?: string | null;
  /** ext: r3 C-HERALD — the night idea as the person remembers it. */
  heraldIdea?: string | null;
}

const HINTS = Object.fromEntries(
  MIND_KINDS.map((k) => [k, schemaHint(SCHEMAS[k])]),
) as Record<MindKind, string>;

/** The memories the given person may see. */
function memoriesFor(req: MindRequest, person: PersonContext, memories: readonly MemoryItem[]): MemoryItem[] {
  if (req.persons.length <= 1) return [...memories];
  return memories.filter((m) => m.humanId === person.id);
}

function tidy(text: string): string {
  return text
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** P-ASSEMBLY: stable block, persona block, then the user message. */
export function renderRequest(
  req: MindRequest,
  memories: readonly MemoryItem[],
  extra: RenderExtra,
): CompletionRequest {
  const stable = stableFor(req);
  const persona = personaFor(req);
  const heraldIdea =
    extra.heraldIdea !== undefined
      ? extra.heraldIdea
      : typeof req.payload.heraldIdea === 'string'
        ? req.payload.heraldIdea
        : null;
  const user = tidy(userFor(req, memories, extra.intrusive ?? null, heraldIdea));
  return {
    kind: req.kind,
    tier: req.tier,
    model: extra.model,
    system: { stable, persona },
    user,
    schemaName: req.kind,
    jsonSchema: toProviderJsonSchema(SCHEMAS[req.kind]),
    effort: req.tier === 'smart' ? 'medium' : 'low',
  };
}

function stableFor(req: MindRequest): string {
  switch (req.kind) {
    case 'COMPILE':
      return STABLE_COMPILER;
    case 'MURMUR_PLAN':
    case 'MURMUR_CHAT':
      return STABLE_MURMUR;
    case 'CHRONICLE':
    case 'BIOGRAPHY':
      return STABLE_CHRONICLER;
    default:
      return STABLE_HUMAN;
  }
}

function personaFor(req: MindRequest): string | null {
  const first = req.persons[0];
  switch (req.kind) {
    case 'COMPILE':
    case 'CHRONICLE':
    case 'BIOGRAPHY':
      return null;
    case 'MURMUR_PLAN': {
      const name = payloadOf<MurmurPlanPayload>(req).murmurName;
      // 03-prompts.md: block 1 = STABLE_MURMUR + "Your name: {murmurName}."
      // Kept as block 2 so the stable block stays cacheable.
      return name ? `Your name: ${name}.` : null;
    }
    case 'MURMUR_CHAT':
      return null;
    case 'CONVERSE_SCENE':
      return sceneSystemBlock(req.persons.map(renderPersona));
    default:
      return first ? renderPersona(first) : null;
  }
}

function userFor(
  req: MindRequest,
  memories: readonly MemoryItem[],
  intrusive: string | null,
  heraldIdea: string | null = null,
): string {
  const s = req.situation;
  const first = req.persons[0];
  const withContext = (person: PersonContext | undefined, block: string): string =>
    [person ? renderContext(person, s, memoriesFor(req, person, memories), intrusive, heraldIdea) : '', block]
      .filter((p) => p.length > 0)
      .join('\n\n');

  switch (req.kind) {
    case 'PLAN':
      return withContext(first, planBlock(HINTS.PLAN));
    case 'REACT':
      return withContext(first, reactBlock(HINTS.REACT, payloadOf<ReactPayload>(req)));
    case 'CONVERSE_SCENE': {
      const p = payloadOf<ScenePayload>(req);
      const names = p.names && p.names.length ? p.names : req.persons.map((x) => x.name);
      const contexts = req.persons.map((person) =>
        renderContext(person, s, memoriesFor(req, person, memories), intrusive, heraldIdea),
      );
      return tidy([...contexts, sceneBlock(HINTS.CONVERSE_SCENE, names)].join('\n\n'));
    }
    case 'CONVERSE_TURN':
      return withContext(first, turnBlock(HINTS.CONVERSE_TURN, payloadOf<TurnPayload>(req)));
    case 'REFLECT':
      return withContext(first, reflectBlock(HINTS.REFLECT, payloadOf<ReflectPayload>(req)));
    case 'DECIDE':
      return withContext(first, decideBlock(HINTS.DECIDE, payloadOf<DecidePayload>(req)));
    case 'REPLY':
      return withContext(first, replyBlock(HINTS.REPLY, payloadOf<ReplyPayload>(req)));
    case 'NAME':
      return withContext(first, nameBlock(HINTS.NAME, payloadOf<NamePayload>(req)));
    case 'RETELL':
      return withContext(first, retellBlock(HINTS.RETELL, payloadOf<RetellPayload>(req)));
    case 'COMPILE':
      return compileBlock(HINTS.COMPILE, payloadOf<CompilePayload>(req), ACTION_KINDS, ROLES);
    case 'MURMUR_PLAN':
      return murmurPlanBlock(HINTS.MURMUR_PLAN, payloadOf<MurmurPlanPayload>(req), s);
    case 'MURMUR_CHAT':
      return murmurChatBlock(HINTS.MURMUR_CHAT, payloadOf<MurmurChatPayload>(req));
    case 'CHRONICLE':
      return chronicleBlock(HINTS.CHRONICLE, payloadOf<ChroniclePayload>(req));
    case 'BIOGRAPHY':
      return biographyBlock(HINTS.BIOGRAPHY, payloadOf<BiographyPayload>(req));
  }
}
