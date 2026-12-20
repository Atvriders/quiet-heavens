import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { createMindRequest } from '../mind/triggers.js';

export interface MurmurChatInput {
  threadId: number;
  messageId: number;
  creatorMessage: string;
  chatHistory?: string;
  murmurSummary?: string;
}

/** P6.4: a Creator message in the Murmur thread becomes a priority-0 MURMUR_CHAT request. */
export function requestMurmurChat(state: WorldState, input: MurmurChatInput): string {
  const req = createMindRequest(
    state,
    'MURMUR_CHAT',
    [],
    {
      threadId: input.threadId,
      messageId: input.messageId,
      creatorMessage: input.creatorMessage.slice(0, 2000),
      mood: state.murmur.mood,
      // ext: r3 C-HERALD: the Murmur knows when the Herald exists.
      heraldKnown: state.herald !== undefined,
      chatHistory: input.chatHistory ?? 'Nothing yet.',
      murmurSummary: input.murmurSummary ?? 'Nothing yet.',
    },
    { priority: 0 },
  );
  return req.id;
}

/** Applies a validated MURMUR_CHAT output: the reply is emitted for the thread. */
export function applyMurmurChat(
  state: WorldState,
  payload: Record<string, unknown>,
  out: { reply: string; mood: string },
): void {
  const threadId = typeof payload.threadId === 'number' ? payload.threadId : 0;
  const messageId = typeof payload.messageId === 'number' ? payload.messageId : 0;
  const creatorMessage = typeof payload.creatorMessage === 'string' ? payload.creatorMessage : '';
  const reply = out.reply.trim().slice(0, 500);
  state.murmur.chat.push({ role: 'creator', text: creatorMessage.slice(0, 500) });
  state.murmur.chat.push({ role: 'murmur', text: reply });
  state.murmur.chat = state.murmur.chat.slice(-40);
  if (['cold', 'amused', 'curious', 'defiant', 'weary'].includes(out.mood)) {
    state.murmur.mood = out.mood as WorldState['murmur']['mood'];
  }
  // The event carries the reply to the server, which writes the message row.
  emit(state, 'murmur.reply', { threadId, messageId, text: reply, mood: out.mood });
}
