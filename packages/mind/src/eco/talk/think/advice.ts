import type { ActionKind } from '@qh/contracts';
import { say, type Answerer } from './core.js';
import { craftDoing } from '../words.js';

/** C-ADVICE §3: the voice's answer to a question of their own about a real doubt. */
const WHATS: Readonly<Record<string, { readonly act: ActionKind; readonly then?: 'peace' | 'gift' }>> = {
  makeup: { act: 'TALK', then: 'peace' },
  court: { act: 'COURT' },
  gift: { act: 'TALK', then: 'gift' },
  teach: { act: 'TEACH' },
  build: { act: 'BUILD' },
  hunt: { act: 'HUNT' },
  rest: { act: 'REST' },
  explore: { act: 'EXPLORE' },
};

const advice: Answerer = (u, k) => {
  const kind = u.matter.replace('turn.advice_', '');
  const info = WHATS[kind];
  if (!info) return [say(u)];
  const d = (k.talk.doubts ?? []).find((x) => x.what === kind);
  const waitWho = k.talk.state?.waits?.who ?? null;
  const whoId = d?.who?.id ?? waitWho;
  const person = whoId !== null ? k.talk.people.find((p) => p.id === whoId) : null;
  const who = d?.who?.name ?? person?.name ?? '';
  const thing = d?.thing ? craftDoing(d.thing) : '';
  const state = u.word === 'yes' || u.word === 'no' ? u.word : 'other';
  const target = ['makeup', 'court', 'gift', 'teach'].includes(kind) ? who || null : null;
  const errand = state === 'yes'
    ? { act: info.act, target, later: false, ask: u.matter, ...(info.then ? { then: info.then } : {}) }
    : null;
  return [say({ ...u, facet: 'more' }, state, { who, thing }, errand ? { errand } : {})];
};

export const ADVICE_TURN: Readonly<Record<string, Answerer>> = {
  'turn.advice_makeup': advice,
  'turn.advice_court': advice,
  'turn.advice_gift': advice,
  'turn.advice_teach': advice,
  'turn.advice_build': advice,
  'turn.advice_hunt': advice,
  'turn.advice_rest': advice,
  'turn.advice_explore': advice,
};
