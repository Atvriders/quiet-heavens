#!/usr/bin/env node
// C-ECO quality report (round 3: C-ECO-R3 §8).
//
// Runs a 30-game-day Eco world (seed 1, 6 founders, Medium) in-process with the
// real Sim and EcoEngine (the same request → features → engine → apply loop the
// server uses), plus real Creator messages so REPLY metrics have data. It prints
// every C-ECO metric and sample lines:
//   - repetition (lines heard again within 3 days, and the same person saying one again within
//     30 days: at most 1% each, gated — C-ECO-R4 §5)
//   - variety (distinct-2, measured and reported, NOT gated)
//   - grounding (measured and reported, NOT gated)
//   - understanding (60 labelled messages >=85% intent is gated; main-entity
//     mentions reported, NOT gated — C-ECO-R3 §4 echoes names only)
//   - consistency (Spearman stance vs faith >= 0.5, gated)
//   - pacing (real browser + Voice panel: 1.2–4 s with typing indicator when
//     eco.typingDelay is on; off quickly when disabled, gated)
//
// The gate is structural: `npm run eco:check` (check-lines C1–C9, H0–H8,
// F1–F2 and provenance) plus the locked held-out understanding ≥ 85% test and a
// person reading the 40 samples. Requires `npm run build` and Playwright
// Chromium. Use --markdown <file> to write the evidence report.
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { repeatShares } from './check-lines.mjs';
import { chromium } from '@playwright/test';
import { Sim } from '../../packages/sim/dist/sim.js';
import { createMindRequest } from '../../packages/sim/dist/index.js';
import { DEFAULT_WORLD_CONFIG } from '../../packages/contracts/dist/index.js';
import {
  EcoEngine,
  InMemoryMemoryStore,
  RecentUse,
  SCHEMAS,
  ecoCompletion,
  extractFeatures,
  renderRequest,
  retrieve,
} from '../../packages/mind/dist/index.js';
import { intentOf } from '../../packages/mind/dist/eco/features.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DAY = 144;
const RUN_DAYS = 30;
const RUN_TICKS = RUN_DAYS * DAY;
const PASSPHRASE = 'eco-quality-passphrase';

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const markdownPath = argValue('--markdown');
const dumpLinesPath = argValue('--dump-lines');
const skipPacing = args.includes('--skip-pacing') || Boolean(dumpLinesPath);

const round = (n, digits = 3) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** digits) / 10 ** digits);
const pct = (a, b) => (b === 0 ? null : round((a / b) * 100, 1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// 1. In-process 30-day Eco world (seed 1, 6 founders)
// ---------------------------------------------------------------------------
function runWorld() {
  const config = {
    ...DEFAULT_WORLD_CONFIG,
    seed: 1,
    size: 'M',
    name: 'Eco quality',
    murmur: { enabled: true, name: 'the Murmur', whispersPerDay: 3 },
  };
  const worldId = 'w_ecoquality00';
  const sim = Sim.create({ worldId, config });
  const memory = new InMemoryMemoryStore();
  const engine = new EcoEngine();
  const recent = new RecentUse(); // C-ECO-R4 §5: the same memory of recent lines the server keeps

  let invalidOutputs = 0;
  let fallbackOutputs = 0;
  const spoken = [];
  const records = [];
  const pendingResults = [];
  const conversationSamples = [];
  const replySamples = [];
  const prayerSamples = [];
  const whisperSamples = [];

  function processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'memory.write') {
        memory.add({
          humanId: ev.humanId,
          tick: ev.tick,
          kind: ev.kind,
          text: ev.text,
          importance: ev.importance,
          people: ev.people,
          tags: ev.tags,
          core: ev.core,
        });
      } else if (ev.type === 'speech') {
        spoken.push({ tick: ev.tick, speakerId: ev.speakerId, text: ev.english });
      } else if (ev.type === 'creator.reply') {
        spoken.push({ tick: ev.tick, speakerId: ev.humanId, text: ev.text });
      } else if (ev.type === 'prayer' && ev.text) {
        prayerSamples.push({ tick: ev.tick, humanId: ev.humanId, text: ev.text });
      }
    }
  }

  // Place the six founders on land around the meadow.
  const [mx, my] = sim.state.map.meadow;
  const founderSpecs = [
    ['Ash', 'F', 22],
    ['Birch', 'M', 24],
    ['Cedar', 'F', 21],
    ['Dune', 'M', 26],
    ['Elm', 'F', 20],
    ['Fern', 'M', 23],
  ];
  const founderIds = {};
  for (const [index, [name, sex, ageYears]] of founderSpecs.entries()) {
    let placed = false;
    for (let radius = 0; radius <= 5 && !placed; radius++) {
      for (let dx = -radius; dx <= radius && !placed; dx++) {
        for (let dy = -radius; dy <= radius && !placed; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          try {
            const res = sim.createHuman({
              name,
              sex,
              ageYears,
              x: mx + dx + (index % 3) - 1,
              y: my + dy,
              surprise: true,
            });
            founderIds[name] = res.humanId;
            processEvents(res.events);
            placed = true;
          } catch {
            /* try another nearby tile */
          }
        }
      }
    }
    if (!placed) throw new Error(`could not place founder ${name}`);
  }
  sim.setMindRuntime({ maxFocal: 6, maxActive: 18 });

  // A spread of Creator messages across the 30 days exercises every intent,
  // gives REPLY samples for grounding/entity/consistency, and wakes the Murmur.
  const schedule = new Map();
  const addAt = (day, messages) => {
    const tick = day * DAY + 72; // noon, always on an hour boundary
    schedule.set(tick, messages);
  };
  addAt(2, [
    ['Ash', 'Do you know who made the river?'],
    ['Birch', 'Tell me about the water and the tree.'],
    ['Cedar', 'The rain will come before the week ends.'],
    ['Dune', 'Do not fear, I am with you.'],
    ['Elm', 'Is there a stone under the ground that I should know about?'],
    ['Fern', 'I am the maker of all this, and I made the sky above you.'],
  ]);
  addAt(5, [
    ['Ash', 'The river will rise and then fall again.'],
    ['Birch', 'Who made the sun and the moon?'],
    ['Cedar', 'Do not eat the fruit of the tree by the water.'],
    ['Dune', 'I bless your hands and your grain.'],
    ['Elm', 'What is the meaning of the small bird that comes before the rain?'],
    ['Fern', 'I am here. Can you hear me?'],
  ]);
  addAt(10, [
    ['Ash', 'Well done. I am pleased with you.'],
    ['Birch', 'You are good, and your work is good.'],
    ['Cedar', 'How are the children?'],
    ['Dune', 'You have failed me, and I am angry.'],
    ['Elm', 'I have seen the idol at the edge of the village.'],
    ['Fern', 'I will punish the village if it does not turn.'],
  ]);
  addAt(16, [
    ['Ash', 'I made you, and I made the sky above you.'],
    ['Birch', 'I am sorry for the silence.'],
    ['Cedar', 'Would you give your food to a stranger?'],
    ['Dune', 'Do not harm the children of the village.'],
    ['Elm', 'The days grow shorter now.'],
    ['Fern', 'There is something hidden inside the stone.'],
  ]);
  addAt(22, [
    ['Ash', 'Tell them I am listening.'],
    ['Birch', 'Where does the pain sit in your body?'],
    ['Cedar', 'Forgive me for what was taken.'],
    ['Dune', 'You are not alone in this.'],
    ['Elm', 'I have seen the idols at the edge of the village.'],
    ['Fern', 'Do not lie to your neighbour.'],
  ]);
  // C-ASK: plain questions, which get plain and true answers.
  addAt(26, [
    ['Ash', 'What is your name, and how old are you?'],
    ['Birch', 'Are you hungry?'],
    ['Cedar', 'Where do you live?'],
    ['Dune', 'Hello Dune, what are you doing?'],
    ['Elm', 'Who are your friends?'],
    ['Fern', 'Do you have any children?'],
  ]);

  const GROUND_KEYS = ['name', 'other', 'child', 'partner', 'place', 'landmark', 'need', 'event', 'creator_noun'];
  const groundValues = (slots) => {
    const out = [];
    for (const key of GROUND_KEYS) {
      const v = slots[key];
      if (typeof v === 'string') {
        const t = v.trim();
        if (t.length >= 2 && !out.includes(t)) out.push(t);
      }
    }
    return out;
  };
  const isGrounded = (text, values) => {
    const lower = text.toLowerCase();
    return values.some((v) => lower.includes(v.toLowerCase()));
  };

  let nextMessageId = 1;
  while (sim.tick < RUN_TICKS) {
    // The player follows Ash for two days: pairs with Ash become CONVERSE_TURN
    // (the one-person reply to the player) instead of a two-person scene, so the
    // dump and samples include real turn lines.
    if (sim.tick === 12 * DAY) {
      const ash = sim.state.humans.find((h) => h.id === founderIds.Ash && h.alive);
      if (ash) sim.setFocus(ash.id, null, []);
    }
    if (sim.tick === 14 * DAY) sim.setFocus(null, null, []);
    if (sim.tick % 6 === 0) {
      for (const result of pendingResults.splice(0)) {
        processEvents(sim.applyMindResult(result));
      }
      sim.expireMindRequests();

      const due = schedule.get(sim.tick);
      if (due) {
        for (const [name, text] of due) {
          const h = sim.state.humans.find((x) => x.alive && x.name === name);
          if (!h) continue;
          const events = sim.deliverCreatorMessage({
            threadId: 1,
            messageId: nextMessageId++,
            toIds: [h.id],
            text,
            kind: 'speech',
            factId: null,
          });
          processEvents(events);
        }
      }

      const requests = sim.drainMindRequests();
      for (const req of requests) {
        const person = req.persons[0] ?? null;
        const lod = req.tier === 'bulk' ? 'BACKGROUND' : req.tier === 'smart' ? 'FOCAL' : 'ACTIVE';
        const memories = person ? retrieve(memory, person.id, req.memoryQuery, lod) : [];
        const view = extractFeatures(req, memories, config.seed, recent.view(req));
        let output = engine.complete(req, memories, view);
        let rawOutput = output;
        let checked = SCHEMAS[req.kind].safeParse(output);
        if (!checked.success) {
          invalidOutputs += 1;
          const completion = renderRequest(req, memories, {
            model: 'eco',
            intrusive: typeof req.payload.intrusive === 'string' ? req.payload.intrusive : null,
          });
          try {
            const fallback = JSON.parse(ecoCompletion(completion).text);
            const checkedFallback = SCHEMAS[req.kind].safeParse(fallback);
            if (checkedFallback.success) {
              output = checkedFallback.data;
              rawOutput = output;
              checked = checkedFallback;
              fallbackOutputs += 1;
            }
          } catch {
            /* remains invalid */
          }
        }
        const ok = checked.success;
        const value = ok ? checked.data : null;
        if (ok) recent.record(req, rawOutput); // the schema drops `parts`
        pendingResults.push({
          requestId: req.id,
          worldId,
          kind: req.kind,
          ok,
          source: 'template',
          output: value,
          ...(ok ? {} : { error: 'invalid' }),
          memoriesWritten: [],
        });

        const faithById = {};
        const idByName = {};
        for (const p of req.persons) {
          idByName[p.name] = p.id;
          faithById[p.id] = sim.state.humans.find((h) => h.id === p.id)?.belief.faith ?? 0;
        }
        const rec = {
          kind: req.kind,
          tick: req.createdTick,
          ok,
          output: value,
          rawOutput,
          slots: view.slots,
          ground: groundValues(view.slots),
          creatorMessage: view.creatorMessage,
          creatorEntities: view.creatorEntities,
          personId: person?.id ?? null,
          personName: person?.name ?? null,
          faith: person ? (faithById[person.id] ?? 0) : 0,
          idByName,
          faithById,
          entityPeople: Array.isArray(req.payload.entityPeople) ? req.payload.entityPeople : [],
          entityLandmarks: Array.isArray(req.payload.entityLandmarks) ? req.payload.entityLandmarks : [],
          payloadEntities: Array.isArray(req.payload.entities) ? req.payload.entities : [],
        };
        records.push(rec);

        if (ok) {
          if (req.kind === 'CONVERSE_SCENE' && value?.lines) {
            for (const line of value.lines) {
              if (conversationSamples.length < 40) {
                conversationSamples.push({ tick: req.createdTick, speaker: line.speaker, text: line.text });
              }
            }
          } else if (req.kind === 'CONVERSE_TURN' && value?.says) {
            if (conversationSamples.length < 40) {
              conversationSamples.push({ tick: req.createdTick, speaker: person?.name ?? '?', text: value.says });
            }
          } else if (req.kind === 'REPLY' && value?.reply) {
            if (replySamples.length < 40) {
              replySamples.push({ tick: req.createdTick, person: person?.name ?? '?', text: value.reply });
            }
          } else if (req.kind === 'PLAN' && value?.prayer) {
            if (prayerSamples.length < 40) {
              prayerSamples.push({ tick: req.createdTick, humanId: person?.id ?? 0, text: value.prayer });
            }
          } else if (req.kind === 'MURMUR_PLAN' && Array.isArray(value?.whispers)) {
            for (const w of value.whispers) {
              if (w?.text && whisperSamples.length < 40) {
                whisperSamples.push({ tick: req.createdTick, text: w.text });
              }
            }
          }
        }
      }
    }
    processEvents(sim.step(1));
  }
  for (const result of pendingResults.splice(0)) {
    processEvents(sim.applyMindResult(result));
  }

  // ---- spoken lines metrics ----
  const normalize = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const totalSpoken = spoken.length;
  const perPerson = new Map();
  const globalCounts = new Map();
  for (const line of spoken) {
    const key = normalize(line.text);
    globalCounts.set(key, (globalCounts.get(key) ?? 0) + 1);
    let map = perPerson.get(line.speakerId);
    if (!map) {
      map = new Map();
      perPerson.set(line.speakerId, map);
    }
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  const repeats = repeatShares(collectDumpRecords(records));

  const bigrams = [];
  for (const line of spoken) {
    const tokens = line.text.toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? [];
    for (let i = 0; i + 1 < tokens.length; i++) bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  const distinct2 = bigrams.length ? new Set(bigrams).size / bigrams.length : 0;

  // ---- grounding ----
  let convTotal = 0;
  let convGrounded = 0;
  let replyTotal = 0;
  let replyGrounded = 0;
  for (const rec of records) {
    if (!rec.ok) continue;
    if (rec.kind === 'CONVERSE_SCENE' && rec.output?.lines) {
      for (const line of rec.output.lines) {
        convTotal += 1;
        if (isGrounded(line.text, rec.ground)) convGrounded += 1;
      }
    } else if (rec.kind === 'CONVERSE_TURN' && rec.output?.says) {
      convTotal += 1;
      if (isGrounded(rec.output.says, rec.ground)) convGrounded += 1;
    } else if (rec.kind === 'REPLY' && rec.output?.reply) {
      replyTotal += 1;
      if (isGrounded(rec.output.reply, rec.ground)) replyGrounded += 1;
    }
  }

  // ---- understanding ----
  const fixturePath = path.join(ROOT, 'packages/mind/eco/fixtures/creator-messages.yaml');
  const fixtures = parseYaml(readFileSync(fixturePath, 'utf8'));
  const misses = [];
  for (const f of fixtures) {
    const got = intentOf(f.text);
    if (got !== f.intent) misses.push({ expected: f.intent, got, text: f.text });
  }
  const intentAccuracy = fixtures.length ? (fixtures.length - misses.length) / fixtures.length : 0;

  const CONCRETE_WORDS = [
    'water', 'river', 'sky', 'stone', 'earth', 'ground', 'sun', 'moon', 'star', 'rain', 'wind',
    'tree', 'bird', 'child', 'children', 'food', 'grain', 'fire', 'mountain', 'sea', 'fruit',
    'voice', 'maker', 'gift', 'house', 'path', 'deer', 'goat', 'wolf', 'fish',
  ];
  const mainEntityOf = (message, people, landmarks) => {
    const lower = message.toLowerCase();
    let best = null;
    const consider = (text, key) => {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const plural = key === 'child' ? '(?:ren)?' : 's?';
      const m = new RegExp(`\\b${escaped}${plural}\\b`, 'i').exec(lower);
      if (!m) return;
      const cand = { text, index: m.index, len: m[0].length };
      if (!best || cand.index < best.index || (cand.index === best.index && cand.len > best.len)) best = cand;
    };
    for (const p of people ?? []) if (typeof p === 'string' && p) consider(p, p.toLowerCase());
    for (const l of landmarks ?? []) if (typeof l === 'string' && l) consider(l, l.toLowerCase());
    for (const k of CONCRETE_WORDS) consider(k, k);
    return best ? best.text : null;
  };
  let entityRepliesChecked = 0;
  let entityRepliesMentioned = 0;
  const entityMisses = [];
  for (const rec of records) {
    if (rec.kind !== 'REPLY' || !rec.ok || !rec.output?.reply) continue;
    const main = mainEntityOf(rec.creatorMessage, rec.entityPeople, rec.entityLandmarks);
    if (!main) continue;
    entityRepliesChecked += 1;
    if (rec.output.reply.toLowerCase().includes(main.toLowerCase())) {
      entityRepliesMentioned += 1;
    } else {
      entityMisses.push({ message: rec.creatorMessage, main, reply: rec.output.reply });
    }
  }

  // ---- consistency (Spearman: stance vs faith) ----
  function rank(values) {
    const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const ranks = new Array(values.length);
    let i = 0;
    while (i < order.length) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[order[k][1]] = avg;
      i = j + 1;
    }
    return ranks;
  }
  function spearman(xs, ys) {
    if (xs.length < 2 || ys.length !== xs.length) return null;
    const rx = rank(xs);
    const ry = rank(ys);
    const mx = rx.reduce((s, v) => s + v, 0) / rx.length;
    const my = ry.reduce((s, v) => s + v, 0) / ry.length;
    let num = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < rx.length; i++) {
      const a = rx[i] - mx;
      const b = ry[i] - my;
      num += a * b;
      dx += a * a;
      dy += b * b;
    }
    if (dx === 0 || dy === 0) return null;
    return num / Math.sqrt(dx * dy);
  }
  const stanceObs = [];
  for (const rec of records) {
    if (!rec.ok) continue;
    if (rec.kind === 'REPLY' && rec.output?.tags) {
      stanceObs.push({
        personId: rec.personId,
        source: 'REPLY',
        stance: rec.output.tags.stanceToCreator,
        faith: rec.faith,
      });
    } else if (rec.kind === 'CONVERSE_SCENE' && rec.output?.lines) {
      for (const line of rec.output.lines) {
        if (!line.mentionsCreator) continue;
        const pid = rec.idByName[line.speaker] ?? null;
        if (pid === null) continue;
        stanceObs.push({
          personId: pid,
          source: 'talk',
          stance: line.stance,
          faith: rec.faithById[pid] ?? 0,
        });
      }
    } else if (rec.kind === 'CONVERSE_TURN' && rec.output?.tags?.mentionsCreator) {
      stanceObs.push({
        personId: rec.personId,
        source: 'talk',
        stance: rec.output.tags.stanceToCreator,
        faith: rec.faith,
      });
    }
  }
  const consistencyObs = spearman(
    stanceObs.map((o) => o.faith),
    stanceObs.map((o) => o.stance),
  );
  const byPersonStance = new Map();
  for (const o of stanceObs) {
    if (o.personId === null) continue;
    const entry = byPersonStance.get(o.personId) ?? { sum: 0, n: 0, replies: 0 };
    entry.sum += o.stance;
    entry.n += 1;
    if (o.source === 'REPLY') entry.replies += 1;
    byPersonStance.set(o.personId, entry);
  }
  const perPersonConsistency = [];
  for (const [name, id] of Object.entries(founderIds)) {
    const h = sim.state.humans.find((x) => x.id === id);
    const entry = byPersonStance.get(id);
    perPersonConsistency.push({
      name,
      faith: round(h?.belief?.faith ?? 0, 2),
      mean_stance: entry && entry.n > 0 ? round(entry.sum / entry.n, 3) : null,
      observations: entry?.n ?? 0,
    });
  }
  const withStance = perPersonConsistency.filter((p) => p.mean_stance !== null);
  const consistencyPerPerson = spearman(
    withStance.map((p) => p.faith),
    withStance.map((p) => p.mean_stance),
  );

  const finalAlive = sim.state.humans.filter((h) => h.alive);
  const metrics = {
    // C-ECO-R4 §5: what a player notices is a line that comes back soon, or from the same person.
    repetition: {
      spoken_parts: repeats.uses,
      heard_within_3_days_pct: repeats.within3DaysPct,
      same_person_within_30_days_pct: repeats.ownWithin30DaysPct,
      pass: repeats.within3DaysPct <= 1 && repeats.ownWithin30DaysPct <= 1,
    },
    // C-ECO-R3 §8: variety and grounding are measured and reported, never pass/fail gates
    // (no `pass` field; `allPass` only checks gated metrics).
    variety: {
      reported: true,
      bigrams: bigrams.length,
      unique_bigrams: new Set(bigrams).size,
      distinct_2: round(distinct2, 3),
    },
    grounding: {
      reported: true,
      conversation_lines: convTotal,
      conversation_grounded_pct: pct(convGrounded, convTotal),
      reply_lines: replyTotal,
      reply_grounded_pct: pct(replyGrounded, replyTotal),
    },
    understanding: {
      fixtures: fixtures.length,
      intent_matches: fixtures.length - misses.length,
      intent_accuracy_pct: pct(fixtures.length - misses.length, fixtures.length),
      intent_misses: misses,
      entity_reported: true,
      entity_replies_checked: entityRepliesChecked,
      entity_replies_mentioned: entityRepliesMentioned,
      entity_mention_pct: pct(entityRepliesMentioned, entityRepliesChecked),
      entity_misses: entityMisses.slice(0, 5),
      // Gated: intent accuracy >= 85% (the locked held-out set is the other half).
      pass: intentAccuracy >= 0.85,
    },
    consistency: {
      spearman_observations: round(consistencyObs, 3),
      observations: stanceObs.length,
      spearman_per_person: round(consistencyPerPerson, 3),
      per_person: perPersonConsistency,
      pass: consistencyObs !== null && consistencyObs >= 0.5,
    },
  };

  const requestsByKind = {};
  for (const rec of records) requestsByKind[rec.kind] = (requestsByKind[rec.kind] ?? 0) + 1;
  const topRepeated = [...globalCounts.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([text, count]) => ({ text, count }));
  const nameById = new Map(sim.state.humans.map((h) => [h.id, h.name]));
  const topPerPersonRepeated = [];
  for (const [speakerId, map] of perPerson) {
    for (const [text, count] of map) {
      if (count > 1) {
        topPerPersonRepeated.push({ speaker: nameById.get(speakerId) ?? String(speakerId), text, count });
      }
    }
  }
  topPerPersonRepeated.sort((a, b) => b.count - a.count);
  // r2 P10.7, r3 P12.7, r5: one real Eco REACT for everything that can happen to somebody, in the simulation's own
  // sentences (mind/salience.ts), and further down one DECIDE reason per mapped decision and chronicles of everything the
  // simulation writes down, so that check-lines proves those lines too.
  const events = [
    ['Cedar is gone.'], ['A child, Fern, was born to us.'], ['You learned fishing.'], ['You bonded with Cedar.'],
    ['A thought came: Nobody is listening.'], ['The sky answered.'], ['Cedar was made well.'], ['What the voice said was true.'],
    ['You saw a strange shape in the sky.'], ['A prophecy was spoken.'], ['A prophecy came to its end.'], ['You heard Cedar speak of the voice.'],
    ['A rule of the voice was broken.'], ['You left your people to make a new home.'], ['A dwelling was burned in the night.'],
    ['An idol was carved among us.'], ['A temple of stone was raised among us.'], ['They are coming for you.'], ['You spoke against Cedar.'],
    ['The old stone moved in the night. It stands here now.', 'sign_seen'],
    ['An idea came to you in the night. It was not yours, and it would not leave.', 'herald_idea'],
    ['At dawn the old words were read aloud among us.', 'recitation'], ['A great ship was finished on dry land.', 'ship_built'],
    ['You checked the tablet and found the copy was wrong.', 'copy_error_found'], ['Cedar found the copy was wrong.', 'copy_error_found'],
    ['Cedar denounced you before the people.', 'messenger_denounced'], ['You denounced Cedar before the people.', 'messenger_denounced'],
    ['Reed denounced Cedar before the people.', 'messenger_denounced'], ['Cedar came as a missionary and preached to your people.', 'missionary_preached'],
    ['You went as a missionary and preached to another people.', 'missionary_preached'], ['You were taken to serve the temple.', 'taken_to_serve'],
    ['You took Cedar to serve the temple.', 'taken_to_serve'], ['Your people were made servants of another people.', 'made_servants'],
    ['A neighbouring people were made servants to the kingdom.', 'made_servants'],
    ['Your household was punished for hiding the hunted messenger.', 'household_punished'],
    ['You were pulled out of the mob and rescued.', 'rescued'], ['You pulled Cedar out of the mob.', 'rescued'],
  ];
  const r2People = sim.state.humans.filter((h) => h.alive);
  for (const [i, [eventText, eventClass]] of events.entries()) {
    const h = r2People[i % Math.max(1, r2People.length)];
    if (!h) continue;
    const req = createMindRequest(sim.state, 'REACT', [h], { eventText, ...(eventClass && { eventClass }), salience: 8 }, { priority: 2 });
    const view = extractFeatures(req, [], config.seed);
    const output = engine.complete(req, [], view);
    const checked = SCHEMAS.REACT.safeParse(output);
    records.push({
      kind: 'REACT',
      tick: req.createdTick,
      ok: checked.success,
      output: checked.success ? checked.data : null,
      rawOutput: output,
      personId: h.id,
    });
  }
  const r3Decisions = [
    { decision: 'accept_idea', options: ['act', 'ignore'], chance: { acceptChance: 0.5 } },
    { decision: 'denounce_messenger', options: ['denounce', 'listen', 'say_nothing'], chance: { denounceChance: 0.5 } },
    { decision: 'rescue_messenger', options: ['rescue', 'stay_back'], chance: { rescueChance: 0.5 } },
    { decision: 'send_missionary', options: ['send', 'let_them_be'], chance: { missionaryChance: 0.5 } },
    { decision: 'take_tribute', options: ['take', 'let_it_pass'], chance: { takeChance: 0.5 } },
    { decision: 'hide_messenger', options: ['hide', 'refuse'], chance: { hideChance: 0.5 } },
  ];
  for (let i = 0; i < r3Decisions.length; i++) {
    const h = r2People[i % Math.max(1, r2People.length)];
    if (!h) continue;
    const d = r3Decisions[i];
    const req = createMindRequest(
      sim.state,
      'DECIDE',
      [h],
      {
        decision: d.decision,
        questionText: 'A choice is before you.',
        options: d.options.map((id) => ({ id, label: id.replace(/_/g, ' ') })),
        ...d.chance,
      },
      { priority: 2 },
    );
    const view = extractFeatures(req, [], config.seed);
    const output = engine.complete(req, [], view);
    const checked = SCHEMAS.DECIDE.safeParse(output);
    records.push({
      kind: 'DECIDE',
      tick: req.createdTick,
      ok: checked.success,
      output: checked.success ? checked.data : null,
      rawOutput: output,
      personId: h.id,
    });
  }
  // r5: chronicles of seasons and ages in which each of these happened, once and several times.
  const ofASeason = [
    'Fern was born to Wren', 'Fern died of old age', 'Fern died of illness', 'Fern died of starvation', 'Fern died of dehydration', 'Fern died of exposure',
    'Fern died of injury', 'Fern died of violence', 'Fern died of drowning', 'Fern died', 'Fern and Cedar became partners', 'Fern and Cedar fought',
    ...['fire', 'shelter', 'cooking', 'stone tools', 'the spear', 'fishing', 'basketry', 'farming', 'huts', 'pottery', 'herding', 'carving', 'the raft', 'counting', 'medicine', 'astronomy', 'writing', 'weaving', 'masonry', 'tombs']
      .map((craft) => `Fern was the first of their people to learn ${craft}`),
    'A temple was built', 'A hut was built', 'An oven was built', 'Fern made an idol', 'Fern wrote an inscription', 'Fern led 14 people away to found a new people',
    'A wonder of rain was seen', 'A wonder of calm was seen', 'A wonder of heal was seen', 'A wonder of bless_harvest was seen', "Fern's prayer was answered: \"Let it rain on us\"",
    'Two commandments contradicted each other', 'Fern turned to Tesha', 'Fern prophesied: "Rain within 3 days"', 'A prophecy came true', 'A prophecy failed',
    'A land dispute ended by treaty', 'Fern spoke against Cedar', "Fern stood against Cedar's named day", 'Fern took it back at the temple', "Fern began a tally against the messenger's followers",
    'A door was marked in the night: Fern', 'A dwelling burned: Fern', 'The tally ended', 'Fern led the faithful out by night', 'The travelers arrived and made a new home', 'Fern kept a keepsake: a chip of the stele',
    'A haven was granted to Fern', 'The old stone moved in the night', 'Fern woke with an idea that came in the night', 'At dawn the old words were read aloud', 'Fern found the copy was wrong', 'Fern denounced Cedar before the people',
    'Fern was pulled out of the mob and rescued', 'A kingdom made a neighbouring people servants', 'Fern was taken to serve the temple', 'Fern was sent as a missionary', 'Households were punished for hiding the messenger',
    'A great ship was finished on dry land', 'A kingdom was founded under Fern', 'The king sent searchers after Fern', 'the Meadow folk and the Reed folk disputed their border',
  ].map((text) => ({ type: 'event', text }));
  for (const kind of ['promise.made', 'promise.kept', 'promise.broken']) ofASeason.push({ type: 'event', kind, text: 'Fern heard a promise: "I will send you rain"' });
  const ofAnAge = [
    ['drought', 'a drought held the land for 40 days'], ['famine', 'food ran short among the Meadow folk'], ['epidemic', 'a sickness passed through the Meadow folk'],
    ['split', 'the Reed folk parted from the Meadow folk'], ['merge', 'the remnant of the Reed folk joined the Meadow folk'], ['extinct', 'the Reed folk was seen no more'],
    ['idol', 'the Meadow folk carved its first idol'], ['cult', 'a new cult arose among the Meadow folk'], ['temple', 'the Meadow folk raised a temple'], ['prophet', 'a prophet spoke among the Meadow folk'],
    ['settlement', 'the Meadow folk founded a new settlement'], ['technology', 'the Meadow folk learned pottery'], ['technology', 'the Meadow folk learned the raft'], ['awareness', '3 of the Meadow folk came to see the pattern'],
    ['messenger_death', 'Fern, the messenger, died'], ['notable_death', 'Fern, a notable of the Meadow folk, died'],
  ].map(([type, text]) => ({ type, text }));
  const chronicles = [{ fromYear: 2, toYear: 2, tickFrom: 17_280, tickTo: 21_599, events: [] }, { fromYear: 2, toYear: 90, events: [] }];
  for (const times of [1, 3]) {
    for (let i = 0; i < ofASeason.length; i += 5) {
      const events = ofASeason.slice(i, i + 5).flatMap((ev, n) => ['Fern', 'Moss', 'Lark'].slice(0, times).map((name, k) => ({ ...ev, year: 2, tick: 17_300 + 60 * n + k, eventId: 10 * n + k, people: 'the Meadow folk', text: ev.text.replaceAll('Fern', name) })));
      chronicles.push({ fromYear: 2, toYear: 2, tickFrom: 17_280, tickTo: 21_599, events });
    }
    for (let i = 0; i < ofAnAge.length; i += 6) {
      const events = ofAnAge.slice(i, i + 6).flatMap((ev, n) => [5, 40, 71].slice(0, times).map((year) => ({ ...ev, year: year + n })));
      chronicles.push({ fromYear: 2, toYear: 90, events: events.sort((x, y) => x.year - y.year) });
    }
  }
  for (const payload of chronicles) {
    const req = createMindRequest(sim.state, 'CHRONICLE', [], { scope: 'world', peopleId: null, scopeText: 'The chronicle of the world', ...payload }, { priority: 5 });
    const output = engine.complete(req, [], extractFeatures(req, [], config.seed));
    const checked = SCHEMAS.CHRONICLE.safeParse(output);
    records.push({ kind: 'CHRONICLE', tick: req.createdTick, ok: checked.success, output: checked.success ? checked.data : null, rawOutput: output, personId: undefined });
  }
  const dumpRecords = collectDumpRecords(records);
  return {
    dumpRecords,
    world: {
      seed: 1,
      size: 'M',
      days: RUN_DAYS,
      founders: founderSpecs.length,
      alive_at_end: finalAlive.length,
      requests: records.length,
      requests_by_kind: requestsByKind,
      invalid_outputs: invalidOutputs,
      fallback_outputs: fallbackOutputs,
      spoken_lines: totalSpoken,
      top_repeated_lines: topRepeated,
      top_per_person_repeats: topPerPersonRepeated.slice(0, 15),
    },
    metrics,
    samples: {
      conversation: conversationSamples.slice(0, 10),
      replies: replySamples.slice(0, 10),
      prayers: prayerSamples.slice(0, 5),
      whispers: whisperSamples.slice(0, 5),
    },
  };
}

// One check-lines record per displayed Eco unit, using the raw engine result
// so the additive round-2 provenance (`parts`) is still present.
function collectDumpRecords(records) {
  const out = [];
  const push = (kind, text, parts, extra = {}) => {
    if (typeof text !== 'string' || !text) return;
    out.push({ kind, ...extra, text, parts: Array.isArray(parts) ? parts : [] });
  };
  for (const rec of records) {
    if (!rec.ok) continue;
    const raw = rec.rawOutput ?? rec.output;
    if (!raw || typeof raw !== 'object') continue;
    const base = { tick: rec.tick, speakerId: rec.personId };
    if (rec.kind === 'CONVERSE_SCENE' && Array.isArray(raw.lines)) {
      for (const line of raw.lines) {
        push('CONVERSE_SCENE', line.text, line.parts, { tick: rec.tick, speakerId: rec.idByName?.[line.speaker] ?? rec.personId });
      }
    } else if (rec.kind === 'CONVERSE_TURN' && raw.says) {
      push('CONVERSE_TURN', raw.says, raw.parts, base);
    } else if (rec.kind === 'REPLY' && raw.reply) {
      push('REPLY', raw.reply, raw.parts, base);
    } else if (rec.kind === 'PLAN') {
      if (raw.thought) push('PLAN', raw.thought, raw.thoughtParts, base);
      if (raw.prayer) push('PLAN', raw.prayer, raw.prayerParts, base);
    } else if (rec.kind === 'REACT') {
      if (raw.memory?.text) push('REACT', raw.memory.text, raw.memory.parts, base);
      if (Array.isArray(raw.says)) for (const s of raw.says) if (s?.text) push('REACT', s.text, s.parts, base);
      if (raw.thought) push('REACT', raw.thought, raw.thoughtParts, base);
    } else if (rec.kind === 'REFLECT' && Array.isArray(raw.insights)) {
      for (const insight of raw.insights) if (insight?.text) push('REFLECT', insight.text, insight.parts, base);
    } else if (rec.kind === 'DECIDE') {
      if (raw.reason) push('DECIDE', raw.reason, raw.reasonParts, base);
      if (raw.says) push('DECIDE', raw.says, raw.saysParts, base);
    } else if (rec.kind === 'MURMUR_PLAN' && Array.isArray(raw.whispers)) {
      for (const w of raw.whispers) if (w?.text) push('MURMUR_PLAN', w.text, w.parts, base);
    } else if (rec.kind === 'MURMUR_CHAT' && raw.reply) {
      push('MURMUR_CHAT', raw.reply, raw.parts, base);
    } else if (rec.kind === 'CHRONICLE' && raw.text) {
      push('CHRONICLE', raw.text, raw.textParts ?? raw.parts, base);
    } else if (rec.kind === 'BIOGRAPHY' && Array.isArray(raw.people)) {
      for (const p of raw.people) if (p?.lifeSummary) push('BIOGRAPHY', p.lifeSummary, p.parts, base);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. Real-browser pacing check (typingDelay on and off)
// ---------------------------------------------------------------------------
async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function measurePacing() {
  if (!existsSync(path.join(ROOT, 'packages/server/dist/main.js')) || !existsSync(path.join(ROOT, 'packages/client/dist/index.html'))) {
    throw new Error('build first with `npm run build`');
  }
  const dataDir = mkdtempSync(path.join(tmpdir(), 'qh-eco-pace-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'packages/server/dist/main.js'],
    {
      cwd: ROOT,
      env: { ...process.env, NODE_ENV: 'test', QH_TEST_DATA_DIR: dataDir, PORT: String(port) },
      stdio: ['ignore', 'ignore', 'ignore'],
    },
  );
  let browser;
  try {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (server.exitCode !== null) throw new Error(`pacing server exited (${server.exitCode})`);
      try {
        const res = await fetch(`${base}/api/health`);
        if (res.ok) break;
      } catch {
        /* wait */
      }
      await sleep(100);
    }
    const codePath = path.join(dataDir, 'setup-code.txt');
    let setupCode = '';
    for (let i = 0; i < 100 && !setupCode; i++) {
      if (existsSync(codePath)) setupCode = readFileSync(codePath, 'utf8').trim();
      if (!setupCode) await sleep(100);
    }
    if (!setupCode) throw new Error('no setup code for pacing server');
    let cookie = '';
    async function api(method, apiPath, body) {
      const headers = { origin: base };
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (cookie) headers.cookie = cookie;
      const res = await fetch(`${base}${apiPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      for (const sc of cookies) {
        const pair = sc.split(';')[0];
        if (pair.startsWith('qh_session=')) cookie = pair;
      }
      const text = await res.text();
      if (!res.ok) throw new Error(`${method} ${apiPath} -> ${res.status}: ${text.slice(0, 160)}`);
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }
    await api('POST', '/api/setup', {
      setupCode,
      passphrase: PASSPHRASE,
      ai: { preset: 'eco' },
    });
    await api('PUT', '/api/settings', { ai: { eco: { typingDelay: true } } });
    const world = await api('POST', '/api/worlds', {
      config: {
        name: 'Eco pacing',
        seed: 1,
        size: 'S',
        vows: { noWonders: false, addressMode: 'anyone' },
        murmur: { enabled: false },
      },
    });
    const map = await api('GET', `/api/worlds/${world.id}/map`);
    const [mx, my] = map.meadow;
    let humanId = null;
    for (const [dx, dy, sex, name] of [
      [0, 0, 'F', 'Ash'],
      [1, 0, 'M', 'Birch'],
      [-1, 0, 'M', 'Cedar'],
    ]) {
      try {
        const res = await api('POST', `/api/worlds/${world.id}/humans`, {
          name,
          sex,
          x: mx + dx,
          y: my + dy,
          surprise: true,
        });
        if (humanId === null) humanId = res.humanId;
        break;
      } catch {
        /* next tile */
      }
    }
    if (humanId === null) throw new Error('pacing world could not be seeded');
    await api('POST', `/api/worlds/${world.id}/control`, { speed: 3 });

    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    if (cookie) {
      const value = cookie.slice('qh_session='.length);
      await context.addCookies([{ name: 'qh_session', value, url: base, httpOnly: true, sameSite: 'Lax' }]);
    }
    const page = await context.newPage();
    async function sendAndMeasure(messageText, expectedMessageCount) {
      await page.getByTestId('voice-text').fill(messageText);
      const t0 = Date.now();
      await page.getByTestId('voice-send').click();
      const typingSeen = await page
        .getByTestId('voice-typing')
        .waitFor({ state: 'visible', timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      await page.waitForFunction(
        (count) => document.querySelectorAll('[data-testid="voice-message"]').length >= count,
        expectedMessageCount,
        { timeout: 15_000 },
      );
      const elapsed = Date.now() - t0;
      const messages = await page.getByTestId('voice-message').allInnerTexts();
      const replyText = messages[messages.length - 1] ?? '';
      return { elapsed_ms: elapsed, typing_seen: typingSeen, reply_text: replyText };
    }

    await page.goto(`${base}/worlds/${world.id}?human=${humanId}`);
    await page.getByTestId('world-canvas').waitFor({ timeout: 20_000 });
    await page.getByTestId('open-voice').click();
    await page.getByTestId('voice-drawer').waitFor();
    await page.waitForTimeout(300);

    const on = await sendAndMeasure('Do you know who made the river?', 2);
    const replyChars = on.reply_text.length;
    const expectedDelay = Math.max(1200, Math.min(3600, 1000 + replyChars * 25));
    // Wait for the typing indicator to clear so the next send starts clean.
    await page.getByTestId('voice-typing').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);

    await api('PUT', '/api/settings', { ai: { eco: { typingDelay: false } } });
    await page.reload();
    await page.getByTestId('world-canvas').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await page.getByTestId('open-voice').click();
    await page.getByTestId('voice-drawer').waitFor();
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="voice-message"]').length >= 2,
      undefined,
      { timeout: 10_000 },
    );
    await page.waitForTimeout(200);
    const beforeCount = await page.getByTestId('voice-message').count();
    const off = await sendAndMeasure('Who made the sun and the moon?', beforeCount + 2);

    const pacing = {
      typing_delay_on_ms: on.elapsed_ms,
      expected_delay_ms: expectedDelay,
      reply_chars: replyChars,
      typing_indicator_seen: on.typing_seen,
      typing_delay_off_ms: off.elapsed_ms,
      off_typing_indicator_seen: off.typing_seen,
      pass_on_in_range: on.elapsed_ms >= 1200 && on.elapsed_ms <= 4000,
      pass_typing_indicator: on.typing_seen,
      pass_off_quick: off.elapsed_ms < on.elapsed_ms && off.elapsed_ms < 1200,
      pass:
        on.elapsed_ms >= 1200 &&
        on.elapsed_ms <= 4000 &&
        on.typing_seen &&
        off.elapsed_ms < on.elapsed_ms &&
        off.elapsed_ms < 1200,
    };
    return pacing;
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise((resolve) => {
        const t = setTimeout(() => {
          server.kill('SIGKILL');
          resolve();
        }, 5000);
        server.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    rmSync(dataDir, { recursive: true, force: true });
  }
}

function markdownReport(result) {
  const m = result.metrics;
  const lines = [];
  lines.push('# Eco quality report (C-ECO metrics; C-ECO-R3 §8)');
  lines.push('');
  lines.push(`World: seed ${result.world.seed}, size ${result.world.size}, ${result.world.days} game days, ${result.world.founders} founders (${result.world.alive_at_end} alive at end), ${result.world.requests} mind requests, ${result.world.spoken_lines} spoken lines, invalid outputs ${result.world.invalid_outputs}, fallbacks ${result.world.fallback_outputs}.`);
  lines.push('');
  lines.push('## Metrics');
  lines.push('');
  lines.push('Variety and grounding are measured and reported, not pass/fail gates (C-ECO-R3 §8).');
  lines.push('');
  lines.push('| Metric | Value | Threshold | Result |');
  lines.push('| --- | --- | --- | --- |');
  lines.push(`| Repetition — heard again within 3 days | ${m.repetition.heard_within_3_days_pct}% of ${m.repetition.spoken_parts} lines | ≤ 1% | ${m.repetition.heard_within_3_days_pct <= 1 ? 'PASS' : 'FAIL'} |`);
  lines.push(`| Repetition — same person again within 30 days | ${m.repetition.same_person_within_30_days_pct}% | ≤ 1% | ${m.repetition.same_person_within_30_days_pct <= 1 ? 'PASS' : 'FAIL'} |`);
  lines.push(`| Variety — distinct-2 | ${m.variety.distinct_2} (${m.variety.unique_bigrams}/${m.variety.bigrams} bigrams) | reported (old target ≥ 0.6) | reported |`);
  lines.push(`| Grounding — conversation lines | ${m.grounding.conversation_grounded_pct}% (${m.grounding.conversation_lines} lines) | reported (old target ≥ 70%) | reported |`);
  lines.push(`| Grounding — REPLYs | ${m.grounding.reply_grounded_pct}% (${m.grounding.reply_lines} replies) | reported (old target ≥ 90%) | reported |`);
  lines.push(`| Understanding — intent fixtures | ${m.understanding.intent_accuracy_pct}% (${m.understanding.intent_matches}/${m.understanding.fixtures}) | ≥ 85% | ${m.understanding.pass ? 'PASS' : 'FAIL'} |`);
  lines.push(`| Understanding — main entity mentioned | ${m.understanding.entity_mention_pct}% (${m.understanding.entity_replies_mentioned}/${m.understanding.entity_replies_checked}) | reported (names-only echo, §4) | reported |`);
  lines.push(`| Consistency — Spearman (REPLY + talk) | ${m.consistency.spearman_observations} (${m.consistency.observations} observations) | ≥ 0.5 | ${m.consistency.pass ? 'PASS' : 'FAIL'} |`);
  if (m.pacing) {
    lines.push(`| Pacing — typingDelay on | ${m.pacing.typing_delay_on_ms} ms (reply ${m.pacing.reply_chars} chars; expected ~${m.pacing.expected_delay_ms} ms; typing indicator ${m.pacing.typing_indicator_seen}) | 1.2–4 s + indicator | ${m.pacing.pass_on_in_range && m.pacing.pass_typing_indicator ? 'PASS' : 'FAIL'} |`);
    lines.push(`| Pacing — typingDelay off | ${m.pacing.typing_delay_off_ms} ms | quick (no added delay) | ${m.pacing.pass_off_quick ? 'PASS' : 'FAIL'} |`);
  } else {
    lines.push('| Pacing | skipped | 1.2–4 s + indicator | SKIPPED |');
  }
  lines.push('');
  lines.push('## Understanding misses');
  lines.push('');
  if (m.understanding.intent_misses.length === 0) lines.push('- None.');
  else for (const miss of m.understanding.intent_misses) lines.push(`- expected ${miss.expected}, got ${miss.got}: ${miss.text}`);
  lines.push('');
  lines.push('## Consistency per person');
  lines.push('');
  lines.push('| Person | Faith | Mean stance | Observations |');
  lines.push('| --- | --- | --- | --- |');
  for (const p of m.consistency.per_person) {
    lines.push(`| ${p.name} | ${p.faith} | ${p.mean_stance ?? '—'} | ${p.observations} |`);
  }
  lines.push('');
  lines.push(`Overall: **${result.overall}**`);
  lines.push('');
  lines.push('## Sample lines');
  lines.push('');
  lines.push('### Conversation lines (10)');
  lines.push('');
  for (const s of result.samples.conversation) lines.push(`- ${s.speaker} (tick ${s.tick}): ${s.text}`);
  lines.push('');
  lines.push('### Replies (10)');
  lines.push('');
  for (const s of result.samples.replies) lines.push(`- ${s.person} (tick ${s.tick}): ${s.text}`);
  lines.push('');
  lines.push('### Prayers (5)');
  lines.push('');
  for (const s of result.samples.prayers) lines.push(`- (tick ${s.tick}): ${s.text}`);
  lines.push('');
  lines.push('### Whispers (5)');
  lines.push('');
  for (const s of result.samples.whispers) lines.push(`- (tick ${s.tick}): ${s.text}`);
  lines.push('');
  lines.push('blind check not run (no approval)');
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const world = runWorld();
  const dumpRecords = world.dumpRecords;
  delete world.dumpRecords;
  const pacing = skipPacing ? null : await measurePacing();
  if (pacing) world.metrics.pacing = pacing;
  const metrics = world.metrics;
  // Only gated metrics carry `pass`; reported-only metrics (variety, grounding,
  // entity mention) never decide overall (C-ECO-R3 §8).
  const allPass = Object.values(metrics).every((m) => m && (m.pass === undefined || m.pass === true));
  const result = {
    overall: allPass ? 'PASS' : 'FAIL',
    world: world.world,
    metrics,
    samples: world.samples,
  };
  if (dumpLinesPath) {
    const abs = path.resolve(ROOT, dumpLinesPath);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, `${dumpRecords.map((r) => JSON.stringify(r)).join('\n')}\n`);
  }
  if (markdownPath) {
    const abs = path.resolve(ROOT, markdownPath);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, markdownReport(result));
  }
  console.log(JSON.stringify(result, null, 2));
  // --dump-lines is the provenance gate used by `npm run eco:check`; reported
  // C-ECO numbers are printed and saved honestly in the report, and a reported
  // value never stops check-lines from running (C-ECO-R3 §8).
  if (!allPass && !dumpLinesPath) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`eco-quality: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
