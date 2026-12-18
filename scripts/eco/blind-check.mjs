#!/usr/bin/env node
// P8.6 optional paid blind check (C-ECO "feels equal").
//
// The check is paid and runs ONLY when the owner's written approval is already
// recorded in the handoff PROGRESS.md "Owner approvals" section, naming the
// provider and key file. Without that approval this script performs no network
// call and records exactly: "blind check not run (no approval)".
//
// With approval: builds 40 real Eco REPLY outputs from the creator-message
// fixtures, asks the approved provider for an AI answer to the same requests,
// then asks a judge (same provider) to pick the AI output in each blinded pair.
// Target: judge accuracy <= 65%. Hard cap: <= $2.00.
//
// Usage:
//   node scripts/eco/blind-check.mjs [--out <file>]
//   node scripts/eco/blind-check.mjs --provider deepseek --key-file <path> \
//        --model <name> [--cap 2] [--base-url <url>] [--out <file>]
//
// Requires `npm run build` before a live run. Never prints keys or key file
// contents.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import {
  EcoEngine,
  extractFeatures,
  renderRequest,
} from '../../packages/mind/dist/index.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DEFAULT_PROGRESS = path.join(ROOT, '..', 'quiet-heavens-handoff', 'PROGRESS.md');
const NOT_RUN = 'blind check not run (no approval)';
const MAX_CAP = 2;

function fail(message) {
  console.error(`blind-check: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const out = { cap: 2, progress: DEFAULT_PROGRESS };
  const takesValue = new Set([
    '--provider',
    '--key-file',
    '--model',
    '--base-url',
    '--cap',
    '--out',
    '--progress',
    '--price-in',
    '--price-out',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      out.help = true;
      continue;
    }
    if (!a.startsWith('--')) fail(`unknown argument: ${a}`);
    if (!takesValue.has(a)) fail(`unknown option: ${a}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith('--')) fail(`${a} needs a value`);
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[key] = v;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  node scripts/eco/blind-check.mjs [--out <file>]
  node scripts/eco/blind-check.mjs --provider <anthropic|deepseek|openai-compatible> \\
       --key-file <path> --model <name> [--cap 2] [--base-url <url>] [--out <file>]
Options: --cap (max 2.00), --progress <PROGRESS.md>, --price-in, --price-out`);
  process.exit(0);
}

function readApprovalLine(progressPath) {
  if (!existsSync(progressPath)) return null;
  const text = readFileSync(progressPath, 'utf8');
  const start = text.indexOf('## Owner approvals');
  if (start < 0) return null;
  const rest = text.slice(start).split('\n');
  const section = [];
  for (let i = 1; i < rest.length; i++) {
    const line = rest[i];
    if (/^## /.test(line)) break;
    section.push(line);
  }
  for (const raw of section) {
    const line = raw.trim();
    if (!line.startsWith('-')) continue;
    if (line === '-' || line === '- (none)') continue;
    if (/blind\s*check/i.test(line) && /\b(approve|approved|authoriz\w*)\b/i.test(line)) {
      return line;
    }
  }
  return null;
}

function recordNotRun(outPath) {
  if (outPath) {
    mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    writeFileSync(outPath, `${NOT_RUN}\n`);
  }
  console.log(NOT_RUN);
  process.exit(0);
}

const approvalLine = readApprovalLine(args.progress);
if (!approvalLine) recordNotRun(args.out);

const provider = String(args.provider ?? '');
if (!['anthropic', 'deepseek', 'openai-compatible'].includes(provider)) {
  fail('approved run requires --provider anthropic|deepseek|openai-compatible');
}
if (!args.keyFile) fail('approved run requires --key-file');
if (!existsSync(args.keyFile)) fail('key file does not exist');
const keyText = readFileSync(args.keyFile, 'utf8').trim();
if (!keyText) fail('key file is empty');
if (!approvalLine.toLowerCase().includes(provider)) {
  fail(`owner approval does not name the requested provider (${provider})`);
}
const keyBase = path.basename(args.keyFile);
if (!approvalLine.includes(args.keyFile) && !approvalLine.includes(keyBase)) {
  fail('owner approval does not name the requested key file');
}
const cap = Number(args.cap);
if (!Number.isFinite(cap) || cap <= 0 || cap > MAX_CAP) {
  fail(`--cap must be greater than 0 and at most ${MAX_CAP.toFixed(2)}`);
}
const baseUrl = args.baseUrl ?? (provider === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.deepseek.com');
const model = args.model ?? (provider === 'anthropic' ? 'claude-opus-5-5' : provider === 'deepseek' ? 'deepseek-chat' : null);
if (!model) fail('--model is required for openai-compatible');
const priceIn = Number(args.priceIn ?? (provider === 'anthropic' ? 3 : 5));
const priceOut = Number(args.priceOut ?? (provider === 'anthropic' ? 15 : 15));
if (!Number.isFinite(priceIn) || priceIn < 0 || !Number.isFinite(priceOut) || priceOut < 0) {
  fail('--price-in/--price-out must be non-negative numbers (USD per 1M tokens)');
}

let spent = 0;
function reserveBudget(promptChars, maxTokens) {
  const estIn = Math.ceil(promptChars / 4);
  const worst = (estIn * priceIn + maxTokens * priceOut) / 1_000_000;
  if (spent + worst > cap + 1e-9) {
    fail(`hard cap $${cap.toFixed(2)} would be exceeded (spent ~$${spent.toFixed(3)}, next worst $${worst.toFixed(3)})`);
  }
  return estIn;
}

async function callModel(system, user, maxTokens) {
  const estIn = reserveBudget(system.length + user.length, maxTokens);
  let url;
  let headers;
  let body;
  if (provider === 'anthropic') {
    url = `${baseUrl.replace(/\/$/, '')}/v1/messages`;
    headers = {
      'content-type': 'application/json',
      'x-api-key': keyText,
      'anthropic-version': '2023-06-01',
    };
    body = { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] };
  } else {
    const base = baseUrl.replace(/\/$/, '');
    url = base.endsWith('/chat/completions')
      ? base
      : /\/v1$/.test(base)
        ? `${base}/chat/completions`
        : `${base}/v1/chat/completions`;
    headers = { 'content-type': 'application/json', authorization: `Bearer ${keyText}` };
    body = {
      model,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
  }
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const raw = await res.text();
  if (!res.ok) fail(`provider request failed with HTTP ${res.status}`);
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    fail('provider returned non-JSON response');
  }
  let text;
  let usedIn = estIn;
  let usedOut = maxTokens;
  if (provider === 'anthropic') {
    text = Array.isArray(data.content)
      ? data.content.map((c) => (typeof c?.text === 'string' ? c.text : '')).join('')
      : '';
    usedIn = Number(data.usage?.input_tokens ?? estIn);
    usedOut = Number(data.usage?.output_tokens ?? maxTokens);
  } else {
    text = data.choices?.[0]?.message?.content ?? '';
    usedIn = Number(data.usage?.prompt_tokens ?? estIn);
    usedOut = Number(data.usage?.completion_tokens ?? maxTokens);
  }
  spent += (usedIn * priceIn + usedOut * priceOut) / 1_000_000;
  if (spent > cap + 1e-9) fail(`hard cap $${cap.toFixed(2)} exceeded (spent ~$${spent.toFixed(3)})`);
  return String(text);
}

function parseJsonObject(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced ? fenced[1] : text).trim();
  for (const candidate of [raw, raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)]) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* try next */
    }
  }
  return null;
}

const fixturePath = path.join(ROOT, 'packages/mind/eco/fixtures/creator-messages.yaml');
const fixtures = parseYaml(readFileSync(fixturePath, 'utf8'));
if (!Array.isArray(fixtures) || fixtures.length < 40) fail('could not read 40 creator-message fixtures');

const engine = new EcoEngine();
const names = ['Ash', 'Birch', 'Cedar', 'Dune', 'Elm', 'Fern'];
const pairs = [];
for (let i = 0; i < 40; i++) {
  const message = String(fixtures[i]?.text ?? '').trim();
  if (!message) fail(`fixture ${i} has no text`);
  const name = names[i % names.length];
  const id = i + 1;
  const person = {
    id,
    name,
    sex: i % 2 === 0 ? 'F' : 'M',
    ageYears: 22 + (i % 10),
    stage: 'adult',
    peopleName: 'the Ashfolk',
    traitsText: i % 3 === 0 ? 'gentle, curious' : 'steady, diligent',
    needsText: i % 4 === 0 ? 'hungry' : 'content',
    mood: 50 + (i % 20),
    knowledge: ['fishing', 'farming', 'shelter'],
    roles: [i % 5 === 0 ? 'forager' : 'builder'],
    inventoryText: 'a basket and a knife',
    planText: null,
    creatorText: 'You have heard the voice.',
    deitiesText: '',
    relationshipsText: '',
    sharedWords: [],
    lifeSummary: '',
    ideaHint: null,
  };
  const req = {
    id: `blind:${i}`,
    worldId: 'blind',
    kind: 'REPLY',
    tier: 'fast',
    priority: 2,
    createdTick: i,
    expiresTick: null,
    subjects: [id],
    persons: [person],
    situation: {
      tick: i,
      calendarText: 'Day 3, morning',
      weatherText: i % 3 === 0 ? 'clear skies' : i % 3 === 1 ? 'light rain' : 'cold wind',
      placeText: 'the meadow near the Violet Tree',
      nearbyText: '',
      recentEventsText: [],
    },
    payload: {
      belief: {
        peopleId: 1,
        heardVoice: true,
        faith: 24 + (i % 6) * 5,
        stance: 0.05,
        awareness: 10,
        conception: 'I have heard the voice.',
      },
      creatorMessage: message,
      entityPeople: ['Ash', 'Birch', 'Cedar'],
      entityLandmarks: ['Violet Tree', 'White Stone'],
      contact: i < 20 ? 'new' : 'known',
      recentLines: [],
      recentFragments: [],
      exampleWords: ['ash', 'birch', 'cedar', 'dune'],
    },
    memoryQuery: '',
  };
  const view = extractFeatures(req, [], 1);
  const out = engine.complete(req, [], view);
  const eco = typeof out?.reply === 'string' ? out.reply.trim() : '';
  if (!eco) fail(`Eco reply empty for fixture ${i}`);
  const rendered = renderRequest(req, [], { model, intrusive: null });
  const system = [rendered.system.stable, rendered.system.persona].filter(Boolean).join('\n\n');
  const user = `${rendered.user}\n\nReturn only a JSON object with a single string field "reply".`;
  const aiText = await callModel(system, user, 300);
  const aiObj = parseJsonObject(aiText);
  const ai = typeof aiObj?.reply === 'string' ? aiObj.reply.trim() : aiText.trim().slice(0, 600);
  if (!ai) fail(`AI reply empty for fixture ${i}`);
  pairs.push({ message, eco, ai });
}

// Deterministically blind each pair and ask the judge to spot the AI.
let seed = 0x9e3779b9;
const nextBit = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 31) === 1;
};
const blinded = pairs.map((p, i) => {
  const aiIsB = nextBit();
  return {
    index: i + 1,
    message: p.message,
    a: aiIsB ? p.eco : p.ai,
    b: aiIsB ? p.ai : p.eco,
    aiSide: aiIsB ? 'B' : 'A',
  };
});
const judgeUser = [
  'You are judging a blind test. For each numbered pair, one answer was written by a',
  'simple rule/template villager simulation (Eco), and the other was written by an AI',
  'language model. Read both answers and pick which one you believe is AI-written.',
  'Return JSON only: {"choices":["A" or "B", ...]} with exactly one entry per pair, in order.',
  '',
  ...blinded.map(
    (p) =>
      `PAIR ${p.index}\nMessage: ${p.message}\nA: ${p.a}\nB: ${p.b}`,
  ),
].join('\n');
const judgeText = await callModel(
  'You are a careful, literal blind judge. Never explain; output only the requested JSON.',
  judgeUser,
  400,
);
const judgeObj = parseJsonObject(judgeText);
const choices = Array.isArray(judgeObj?.choices) ? judgeObj.choices.map((c) => String(c).trim().toUpperCase()) : [];
if (choices.length !== blinded.length) {
  fail(`judge returned ${choices.length} choices, expected ${blinded.length}`);
}
let picksAi = 0;
for (let i = 0; i < blinded.length; i++) {
  if (choices[i] === blinded[i].aiSide) picksAi += 1;
}
const accuracy = picksAi / blinded.length;
const pass = accuracy <= 0.65;
const lines = [
  '# P8.6 — Optional blind check (paid, <= $2)',
  '',
  `Approval: ${approvalLine}`,
  `Provider: ${provider}; model: ${model}`,
  `Pairs: ${blinded.length} (40 Eco REPLY outputs vs AI outputs for the same requests)`,
  `Judge picked the AI output: ${picksAi}/${blinded.length} = ${(accuracy * 100).toFixed(1)}%`,
  `Target: <= 65% (the judge should not reliably spot the AI)`,
  `Estimated spend: $${spent.toFixed(3)} (hard cap $${cap.toFixed(2)})`,
  `Result: ${pass ? 'PASS' : 'FAIL'}`,
  '',
];
if (args.out) {
  mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  writeFileSync(args.out, lines.join('\n'));
}
console.log(lines.join('\n'));
process.exit(pass ? 0 : 1);
