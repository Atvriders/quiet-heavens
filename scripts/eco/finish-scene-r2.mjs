#!/usr/bin/env node
// P9.2 authoring pass: run the scene-r2 generator, then address each beat and
// response to the live conversation partner so the written corpus itself has
// grounded lines (no engine-side sentence assembly).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';

execFileSync(process.execPath, ['scripts/eco/author-scene-r2.mjs'], { stdio: 'ignore' });
const file = 'packages/mind/eco/corpus/scene-r2.yaml';
const fragments = parse(readFileSync(file, 'utf8'));
let changed = 0;
for (const f of fragments) {
  if (f.kind !== 'CONVERSE_SCENE' || !['beat', 'response'].includes(f.part)) continue;
  if (/\{[a-z_]+\}/.test(f.text)) continue;
  const index = Number(String(f.id).split('.').pop());
  const match = f.text.match(/^([^.!?]+)([.!?])(.*)$/);
  if (!match) throw new Error(`unexpected sentence shape ${f.id}: ${f.text}`);
  const [, first, mark, rest] = match;
  const lower = first.charAt(0).toLowerCase() + first.slice(1);
  const grounded = index % 2 === 0
    ? `{other}, ${lower}${mark}`
    : `${first.replace(/\{[a-z_]+\}/g, '$&')}, {other}${mark}`;
  f.text = `${grounded}${rest}`;
  changed += 1;
}
for (const f of fragments) {
  f.text = String(f.text).replace(/hearth-friend/g, 'hearth friend');
}
writeFileSync(file, stringify(fragments, { lineWidth: 120 }));
console.log(JSON.stringify({ total: fragments.length, groundedNow: changed }));
