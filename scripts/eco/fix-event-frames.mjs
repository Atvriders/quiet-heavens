#!/usr/bin/env node
// P9.3 corpus repair: event slots can contain full sentences or trailing
// punctuation, so every frame puts {event} at the end (never appends punctuation
// after it) and lowers "You" after a comma to satisfy H3. Also adds safe
// chronicle frames for the live season event type "event" (separate file).
import { readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';

const safeFrames = [
  'I keep this close today: {event}',
  'The day brought me this: {event}',
  'My mind returns to this: {event}',
  'I still carry this with me: {event}',
  'This stays with me tonight: {event}',
  'I will remember this day: {event}',
  'The talk returns to this: {event}',
  'My thoughts rest on this: {event}',
  'I have this to tell today: {event}',
  'The day holds this memory: {event}',
  'My mind will not let go: {event}',
  'This is the talk of the day: {event}',
  'I turn this over in my mind: {event}',
  'The story has come back: {event}',
  'My thoughts keep circling this: {event}',
  'I carry this into the evening: {event}',
  'This is what I heard today: {event}',
  'The day has left me this: {event}',
  'I hold this memory close: {event}',
  'This is the thing I remember: {event}',
];

let frameIndex = 0;
let eventRewritten = 0;
let youFixed = 0;
const files = ['react', 'scene', 'reflect', 'plan', 'decide', 'religion', 'writing', 'naming', 'retell', 'whisper', 'murmur-chat'];
for (const name of files) {
  const file = `packages/mind/eco/corpus/${name}.yaml`;
  const list = parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) continue;
  let changed = false;
  for (const f of list) {
    if (typeof f.text !== 'string') continue;
    if (/, You\b/.test(f.text)) {
      f.text = f.text.replace(/, You\b/g, ', you');
      youFixed += 1;
      changed = true;
    }
    if (
      f.text.includes('{event}') &&
      f.part !== 'ground' &&
      !f.text.trim().endsWith('{event}')
    ) {
      f.text = safeFrames[frameIndex % safeFrames.length];
      frameIndex += 1;
      eventRewritten += 1;
      changed = true;
    }
  }
  if (changed) writeFileSync(file, stringify(list, { lineWidth: 120 }));
}
console.log(JSON.stringify({ eventRewritten, youFixed }));
