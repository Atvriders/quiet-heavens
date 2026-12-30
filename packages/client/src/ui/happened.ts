import { FORETOLD, type ForetoldKind, type QuarrelCause, type SimEvent } from '@qh/contracts';
import { sentence } from './words.js';

export function about(cause?: QuarrelCause) {
  return cause
    ? { food: 'about food', love: 'out of jealousy', work: 'about who does the work', voice: 'about you' }[
        cause
      ]
    : '';
}

export function announcement(what: ForetoldKind, came: boolean, who: string | undefined, count: number) {
  const prediction = FORETOLD[what];
  let text: string;
  if (came) {
    const event =
      what === 'birth' && !who
        ? 'A child was born'
        : what === 'death' && !who
          ? 'Somebody died'
          : prediction.came.replace('{who}', () => who ?? '');
    text = sentence(event) + ', as you said.';
  } else if (what === 'dry') text = 'It rained after all.';
  else if (what === 'birth') text = who ? who + ' had no child.' : 'No child was born.';
  else if (what === 'death') text = who ? who + ' is still alive.' : 'Nobody died.';
  else text = sentence(prediction.thing) + ' did not come.';
  return text + ' ' + count + (count === 1 ? ' person' : ' people') + ' had been told.';
}

export type Tone = 'birth' | 'death' | 'discovery' | 'people' | 'announcement';
export interface Toast {
  id: number;
  text: string;
  tone: Tone;
  announcement?: string;
  listeners?: Set<number>;
}
// Recipients can arrive in separate socket frames, even for one announcement.
export function collect(prev: Toast[], events: SimEvent[], name: (id: number) => string | undefined) {
  const next = prev.slice();
  for (const e of events) {
    if (e.type !== 'foretold.resolved') continue;
    const key = [e.tick, e.what, e.whoId, e.came].join('/');
    const i = next.findIndex((n) => n.announcement === key);
    const old = next[i];
    const listeners = new Set(old?.listeners);
    listeners.add(e.humanId);
    const text = announcement(e.what, e.came, e.whoId == null ? undefined : name(e.whoId), listeners.size);
    next[i < 0 ? next.length : i] = {
      id: old?.id ?? e.seq,
      announcement: key,
      listeners,
      text,
      tone: 'announcement',
    };
  }
  return next;
}
