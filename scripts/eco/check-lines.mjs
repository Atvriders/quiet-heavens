// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21; earlier versions: rounds 2 and 3). Copy it into the repo byte-for-byte.
// Changing it needs a CONTRACT_CHANGE_REQUESTS.md entry first (START_HERE §1 rule 4); never edit it to get green.
//
// Why it exists: in v1.0.0 the Eco engine replaced every conversation line with word chains built from word lists
// ("Dune: tough bead along golden hammer before merry shuttle behind grass.") so the C-ECO variety number passed,
// and every REPLY opener in the corpus had a clause glued on after its full stop ("…maker., and I stand as I am.").
// This checker makes that impossible to repeat quietly:
//
//   1. Provenance: every displayed Eco sentence must be a WHOLE written corpus fragment, changed by the engine's real
//      steps only: one #rule# choice from grammar.yaml, {slot} fills, capitalised sentence starts and the voice rules
//      (see undoVoice). Text that no fragment can produce fails, and so does any shortened line: rounds 2 and 3 allowed
//      "terse" people to stop after their first clause, which turned "Turn from the gods I can touch, after you left me
//      talking to the air?" into "Turn from the gods I can touch." (R3-1).
//   2. Hygiene on what players read: no clause glued after a sentence end (".," ".;"), no sentence starting in
//      lowercase, no run-on "us You", no doubled spaces, no space before punctuation, no "the the".
//   3. Corpus hygiene: the same checks on every corpus text, at least 2 written words per spoken fragment, at most
//      two #rule# per fragment and never two in a row, no nested rules, unique ids.
//   4. Round 3 (the corpus itself): in the kinds Claude rewrote by hand (conversation, replies, prayers, the Murmur), no
//      sentence in more than 2 fragments (C6), no 4-word ending in more than 4 (C7), no reply that claims a personal
//      event without a `situation` condition (C8), and only hand-written fragments of rounds 3 to 6 (C9). Round 2 shipped
//      1,428 scene fragments built from 682 sentences and 12 stock tails used 29 times each; C6/C7 make that fail.
//   5. Round 4 (repeats, C-ECO-R4 §5): over a dump of 500 or more spoken lines, at most 1% were already said by anyone in
//      the last 3 days (F1), and at most 1% by the same person in the last 30 days (F2). In v1.2.0 it was 16% and 9%.
//
//   6. Round 7 (C-MATTERS): what is said to the voice stands in packages/mind/eco/talk/lines. The provenance of 1 and the
//      hygiene of 2 hold for these lines as well. What the lines themselves must be like is the work of talk-lines.mjs.
//
// CLI:   node scripts/eco/check-lines.mjs --corpus packages/mind/eco/corpus [--lines <dump.jsonl>] [--require K1,K2]
// Dump:  one JSON object per displayed unit, written by `node scripts/eco/quality.mjs --dump-lines <file>`:
//        {"kind":"CONVERSE_SCENE","speakerId":3,"tick":6,"text":"<what the player reads>",
//         "parts":[{"fragmentId":"scene.converse_scene.opener.1","text":"<this fragment's displayed text>",
//                   "slots":{"other":"Dune"}}]}
//        `slots` holds the value used for every {slot} in that fragment (P5 fails a missing one).
//        `text` must equal the parts' texts joined with single spaces (the composer may only join whole fragments).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

/** voice.ts TICS and TIC_STARTS, copied (C-ECO-R4 §4): "<Tic>, " may open a plain statement that starts with one of these words. */
export const TICS = ['well', 'so', 'still', 'you see', 'look', 'listen', 'mind you'];
export const TIC_STARTS = new Set(
  ("i i'm i've i'll i'd we we're we've we'll you you're you've you'll he she they they're it it's this that that's these " +
    "those there there's the a an my our your his her their some someone somebody something nobody nothing no every everyone " +
    'everything most if when even').split(' '),
);
/** Kinds whose fragments are spoken or read as sentences (C2 needs >= 2 written words). */
export const SENTENCE_KINDS = new Set([
  'CONVERSE_SCENE', 'CONVERSE_TURN', 'REPLY', 'PLAN', 'REACT', 'REFLECT', 'MURMUR_PLAN', 'MURMUR_CHAT',
  'CHRONICLE', 'BIOGRAPHY', 'DECIDE',
]);
const SHORT_PARTS = new Set(['connective']); // chronicle connectives ("Then,") are joined words, not sentences
const SLOT = /\{([a-z_]+(?::[A-Z_]+)?)\}/g;
const RULE = /#([a-z0-9_]+)#/g;
const MAX_RULE_OPTIONS = 60;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function loadCorpus(dir) {
  const fragments = new Map();
  const problems = [];
  let grammar = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
    const doc = YAML.parse(readFileSync(path.join(dir, file), 'utf8'));
    if (file === 'grammar.yaml') {
      grammar = doc ?? {};
      continue;
    }
    const list = Array.isArray(doc) ? doc : (doc?.fragments ?? []);
    for (const f of list) {
      if (!f || typeof f.id !== 'string' || typeof f.text !== 'string') continue;
      if (fragments.has(f.id)) problems.push({ rule: 'C4 duplicate id', id: f.id, file });
      fragments.set(f.id, { ...f, file });
    }
  }
  return { fragments, grammar, problems, talk: loadTalk(path.join(dir, '../talk/lines')) };
}

/** eco/talk/lines/<matter>.txt: "## facet/state", then one line a row, with its tags before a bar and an answer behind "=>".
 * A line's id is made of its cell and its words, in the same way as in packages/mind/src/eco/talk/data.ts. */
export function loadTalk(dir) {
  const talk = new Map();
  for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.txt')).sort() : []) {
    let cell = null;
    for (const row of readFileSync(path.join(dir, file), 'utf8').split('\n').map((r) => r.trim())) {
      if (row.startsWith('## ')) {
        const [facet, state = 'any'] = row.slice(3).trim().split('/');
        cell = `${file.slice(0, -4)}/${facet}/${state}`;
      } else if (cell && row && !row.startsWith('#')) {
        const text = row.slice(row.indexOf('|') + 1).split('=>')[0].trim();
        let h = 2166136261;
        for (const c of `${cell}|${text}`) h = Math.imul(h ^ c.codePointAt(0), 16777619);
        talk.set(`t:${cell}:${(h >>> 0).toString(36)}`, { id: `t:${cell}:${(h >>> 0).toString(36)}`, kind: 'REPLY', part: 'talk', text, file });
      }
    }
  }
  return talk;
}

/** Sentence-level hygiene on text a player reads. Returns rule names that fail. */
export function hygiene(text) {
  const bad = [];
  if (!text || !text.trim()) bad.push('H0 empty');
  if (/[.!?…][,;:]/.test(text)) bad.push('H1 clause glued after a sentence end');
  if (/[.!?]\s+[a-z]/.test(text)) bad.push('H2 sentence starts in lowercase');
  if (/[a-z,]\s+You\b/.test(text)) bad.push('H3 run-on: a new sentence starts mid-sentence');
  if (/\S\s{2,}\S/.test(text)) bad.push('H4 doubled space');
  if (/\s[,.;:!?](?!\S)/.test(text.replace(/ …/g, ''))) bad.push('H5 space before punctuation');
  if (/\b(the|a|an|of|to|and|in|on|at|by)\s+\1\b/i.test(text)) bad.push('H6 doubled word ("the the")');
  if (/[.!?]\s*…|…\s*[!.]|[.!?][!.]/.test(text)) bad.push('H7 stacked end punctuation (". …", "…!", ".!")');
  if (/[,;:]\s+(The|A|An|It|There|This|That|We|They|He|She|My|Our|Your|Their|His|Her|Its|Keep|Go|Come|Let|Make|Take|Give|Bring|Leave|Stay|Sit|Look|Listen|Wait|Walk)\b/.test(text)
      || /\b[a-z]+\s+(The|A|An|It|There|This|That|We|They|He|She|My|Our|Your|Their|His|Her|Its)\b(?!\s+[A-Z])/.test(text)) {
    bad.push('H8 capital in mid-sentence ("Maybe, Keep…", "I recall The day…")');
  }
  return bad;
}

function literalWords(text) {
  return text.replace(SLOT, ' ').replace(RULE, ' ').split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length;
}

export function checkCorpus(corpus) {
  const out = [...corpus.problems];
  for (const [name, options] of Object.entries(corpus.grammar)) {
    if (!Array.isArray(options)) continue;
    if (options.length > MAX_RULE_OPTIONS) out.push({ rule: `G2 rule has more than ${MAX_RULE_OPTIONS} options`, id: `#${name}#` });
    for (const o of options) {
      if (/#[a-z0-9_]+#/.test(String(o))) out.push({ rule: 'G1 nested rule', id: `#${name}#`, text: String(o) });
      for (const h of hygiene(String(o))) if (!h.startsWith('H2')) out.push({ rule: h, id: `#${name}#`, text: String(o) });
    }
  }
  for (const f of corpus.fragments.values()) {
    const t = f.text;
    if (/[.!?][,;]/.test(t)) out.push({ rule: 'C1 clause glued after a sentence end', id: f.id, text: t });
    const frame = /\{text\}/.test(t); // e.g. chronicle "In Year {year}, {text}." wraps another composed sentence
    const sentence = SENTENCE_KINDS.has(f.kind) && !SHORT_PARTS.has(f.part) && !frame;
    if (sentence && literalWords(t) < 2) out.push({ rule: 'C2 fewer than 2 written words', id: f.id, text: t });
    const rules = [...t.matchAll(RULE)];
    if (rules.length > 2) out.push({ rule: 'C3 more than two #rule# in one fragment', id: f.id, text: t });
    if (/#[a-z0-9_]+#[\s,;:]*#[a-z0-9_]+#/.test(t)) out.push({ rule: 'C3 two #rule# in a row', id: f.id, text: t });
    for (const r of rules) if (!corpus.grammar[r[1]]) out.push({ rule: 'C5 unknown #rule#', id: f.id, text: t });
  }
  out.push(...checkRound3(corpus));
  return out;
}

/** Kinds and parts rewritten by hand in rounds 3 to 5; C6–C9 apply to these. */
export const ROUND3_REWRITTEN = new Set([
  'CONVERSE_SCENE/opener', 'CONVERSE_SCENE/beat', 'CONVERSE_SCENE/response', 'CONVERSE_SCENE/closer', 'CONVERSE_TURN/line',
  'REPLY/surprise', 'REPLY/answer', 'REPLY/aside', 'REPLY/core', 'REPLY/opener', 'REPLY/followup', 'REPLY/echo', 'REPLY/situation',
  'PLAN/prayer', 'MURMUR_PLAN/whisper', 'MURMUR_CHAT/line',
  // round 5: the last kinds that still had the glued lines of round 1
  'PLAN/thought', 'REFLECT/insight', 'REFLECT/conception', 'REFLECT/doubt', 'REACT/memory', 'REACT/line', 'REACT/thought', 'CONVERSE_SCENE/memory',
]);
const PERSONAL_CLAIM = /\b(my|our) (door|house|home|hut|roof)\b[^.!?]*\b(marked|burn(ed|t|ing)?)\b|\b(marked|burned) (my|our) (door|house|home|hut|roof)\b|\bexiles?\b|\bin exile\b|\bthe tally\b|\bwhen the stones flew\b|\b(I|we) fled\b|\bhunt(s|ed|ing)? (for )?me\b|\bas (a|their) servants?\b|\bwe serve them\b|\bthis haven\b/i;
const sentenceKey = (s) => s.toLowerCase().replace(/\{[a-z_:A-Z]+\}/g, '{}').replace(/#[a-z0-9_]+#/g, '#').replace(/[^a-z{}#' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Corpus rules over the hand-written kinds (C6–C9). */
export function checkRound3(corpus) {
  const out = [];
  const bySentence = new Map();
  const byEnding = new Map();
  for (const f of corpus.fragments.values()) {
    if (!ROUND3_REWRITTEN.has(`${f.kind}/${f.part}`)) continue;
    if (!['r3', 'r4', 'r5', 'r6'].includes(f.added)) out.push({ rule: 'C9 not a hand-written fragment of rounds 3 to 6', id: f.id, text: f.text });
    if (f.kind === 'REPLY' && PERSONAL_CLAIM.test(f.text) && !(f.when && f.when.situation)) {
      out.push({ rule: 'C8 reply claims a personal event without a situation condition', id: f.id, text: f.text });
    }
    for (const sent of f.text.split(/(?<=[.!?…])\s+/)) {
      const k = sentenceKey(sent);
      if (k.split(' ').length < 3) continue;
      if (!bySentence.has(k)) bySentence.set(k, []);
      bySentence.get(k).push(f.id);
    }
    const w = sentenceKey(f.text).split(' ');
    if (w.length >= 6) {
      const e = w.slice(-4).join(' ');
      if (!byEnding.has(e)) byEnding.set(e, []);
      byEnding.get(e).push(f.id);
    }
  }
  for (const [k, ids] of bySentence) if (ids.length > 2) out.push({ rule: 'C6 sentence in more than 2 fragments', id: ids.slice(0, 5).join(','), text: k, count: ids.length });
  for (const [k, ids] of byEnding) if (ids.length > 4) out.push({ rule: 'C7 4-word ending in more than 4 fragments', id: ids.slice(0, 5).join(','), text: k, count: ids.length });
  return out;
}

/** Regex source for fragment text: literals escaped, {slot} -> its recorded value (or any text when the dump did not
 * record it), #rule# -> (?:opt|opt). */
function pieceRegex(text, grammar, slots, depth = 0) {
  let src = '';
  let last = 0;
  for (const m of text.matchAll(/\{([a-z_]+(?::[A-Z_]+)?)\}|#([a-z0-9_]+)#/g)) {
    src += esc(text.slice(last, m.index));
    if (m[1]) {
      const v = slots?.[m[1]];
      src += typeof v !== 'string' || !v.trim() ? '(.+?)' : esc(v.trim());
    } else {
      const opts = (grammar[m[2]] ?? []).map(String);
      src += !opts.length || depth >= 4 ? esc(m[0]) : `(?:${opts.map((o) => pieceRegex(o, grammar, slots, depth + 1)).join('|')})`;
    }
    last = m.index + m[0].length;
  }
  return src + esc(text.slice(last));
}

const compiled = new Map();
/** The whole fragment, rendered. There is no rule for part of one: a line is shown whole or not at all. */
function fragmentRegex(fragment, grammar, slots) {
  const key = `${fragment.id}\u0000${JSON.stringify(slots ?? {})}`;
  let re = compiled.get(key);
  if (!re) {
    // Case-insensitive: the engine capitalises sentence starts, which may fall on a #rule# option or a slot value.
    re = new RegExp(`^${fragment.text.trim().split(/\s+/).map((u) => pieceRegex(u, grammar, slots)).join('\\s+')}$`, 'si');
    compiled.set(key, re);
  }
  return re;
}

/** voice.ts, undone: candidates for the text before the voice rules.
 *    tic       "Well, " / "Mind you, " / … before a statement whose first word is in TIC_STARTS
 *    anxious   a final "." becomes "…" (or "…" is added when there is no final mark)
 *    sociable  a final "." becomes "!" */
function undoVoice(text) {
  const t = text.trim();
  const base = new Set([t]);
  for (const tic of TICS) {
    const pre = `${tic[0].toUpperCase()}${tic.slice(1)}, `;
    if (!t.startsWith(pre)) continue;
    const rest = t.slice(pre.length);
    if (TIC_STARTS.has(rest.split(/\s+/)[0].toLowerCase().replace('\u2019', "'"))) base.add(rest);
  }
  for (const b of [...base]) {
    if (/[…!]$/.test(b)) base.add(`${b.slice(0, -1)}.`);
    if (b.endsWith('…')) base.add(b.slice(0, -1).trimEnd());
  }
  return [...base];
}

/** The fragment's first two written words, lowercased: a text without them is rejected before any regex is built. Only the
 * first run of letters counts ("Empty-handed" -> "empty"): earlier versions dropped the hyphen and rejected the line. */
function leadWords(fragment) {
  return fragment.text.replace(SLOT, ' ').replace(RULE, ' ').split(/\s+/)
    .map((w) => (/[A-Za-z']+/.exec(w)?.[0] ?? '').toLowerCase()).filter(Boolean).slice(0, 2);
}

/** Is `text` this whole fragment, after grammar, slots and voice? */
export function derives(text, fragment, grammar, slots) {
  const lower = text.toLowerCase();
  if (!leadWords(fragment).every((w) => lower.includes(w))) return false;
  const whole = fragmentRegex(fragment, grammar, slots);
  return undoVoice(text).some((c) => whole.test(c));
}

/** Kinds people say aloud, for F1 and F2. */
const SPOKEN_KINDS = new Set(['CONVERSE_SCENE', 'CONVERSE_TURN', 'REPLY']);
/** C-ECO-R4 §5: how much of what people say was heard again too soon. Shares of all spoken fragment uses, in percent. */
export function repeatShares(records) {
  const anyone = new Map();
  const own = new Map();
  let uses = 0;
  let within3Days = 0;
  let ownWithin30Days = 0;
  for (const r of records.filter((x) => SPOKEN_KINDS.has(x.kind)).sort((a, b) => a.tick - b.tick)) {
    for (const p of r.parts ?? []) {
      const mine = `${r.speakerId}:${p.fragmentId}`;
      uses += 1;
      if (r.tick - (anyone.get(p.fragmentId) ?? -Infinity) <= 3 * 144) within3Days += 1;
      if (r.tick - (own.get(mine) ?? -Infinity) <= 30 * 144) ownWithin30Days += 1;
      anyone.set(p.fragmentId, r.tick);
      own.set(mine, r.tick);
    }
  }
  const pct = (n) => (uses ? Math.round((n / uses) * 1000) / 10 : 0);
  return { uses, within3DaysPct: pct(within3Days), ownWithin30DaysPct: pct(ownWithin30Days) };
}

export function checkRecords(records, corpus) {
  const out = [];
  const perKind = {};
  for (const [i, r] of records.entries()) {
    perKind[r.kind] = (perKind[r.kind] ?? 0) + 1;
    const where = { record: i, kind: r.kind, text: r.text };
    for (const h of hygiene(r.text ?? '')) out.push({ rule: h, ...where });
    if (!Array.isArray(r.parts) || r.parts.length === 0) {
      out.push({ rule: 'P1 no provenance (parts missing)', ...where });
      continue;
    }
    const joined = r.parts.map((p) => String(p.text ?? '').trim()).join(' ');
    const shown = String(r.text ?? '').trim();
    if (shown !== joined) {
      out.push({ rule: 'P2 text is not the whole parts joined by single spaces', ...where, joined });
    }
    for (const p of r.parts) {
      const f = corpus.fragments.get(p.fragmentId) ?? corpus.talk?.get(p.fragmentId);
      if (!f) {
        out.push({ rule: 'P3 unknown fragmentId', ...where, fragmentId: p.fragmentId });
        continue;
      }
      const used = [...f.text.matchAll(SLOT)].map((m) => m[1]);
      const missing = used.filter((n) => typeof p.slots?.[n] !== 'string');
      if (missing.length) out.push({ rule: 'P5 slot values not recorded', ...where, fragmentId: p.fragmentId, missing });
      else if (!derives(String(p.text ?? ''), f, corpus.grammar, p.slots)) {
        out.push({ rule: 'P4 part is not its whole fragment', ...where, fragmentId: p.fragmentId, part: p.text, fragment: f.text });
      }
    }
  }
  const repeats = repeatShares(records);
  if (repeats.uses >= 500) {
    if (repeats.within3DaysPct > 1) out.push({ rule: 'F1 more than 1% of spoken lines were already said in the last 3 days', ...repeats });
    if (repeats.ownWithin30DaysPct > 1) out.push({ rule: 'F2 more than 1% of spoken lines were already said by the same person in the last 30 days', ...repeats });
  }
  return { violations: out, perKind, repeats };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const corpusDir = arg('corpus') ?? 'packages/mind/eco/corpus';
  const corpus = loadCorpus(corpusDir);
  const corpusViolations = checkCorpus(corpus);
  let recordViolations = [];
  let perKind = {};
  let repeats;
  const linesFile = arg('lines');
  if (linesFile) {
    const records = readFileSync(linesFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    ({ violations: recordViolations, perKind, repeats } = checkRecords(records, corpus));
    for (const k of (arg('require') ?? '').split(',').filter(Boolean)) {
      if (!perKind[k]) recordViolations.push({ rule: `R1 no records of required kind ${k}` });
    }
  }
  const all = [...corpusViolations, ...recordViolations];
  const byRule = {};
  for (const v of all) byRule[v.rule] = (byRule[v.rule] ?? 0) + 1;
  console.log(JSON.stringify({ fragments: corpus.fragments.size, records: perKind, repeats, violations: all.length, byRule }, null, 2));
  for (const v of all.slice(0, 25)) console.log('VIOLATION', JSON.stringify(v));
  console.log(all.length === 0 ? 'CHECK-LINES OK' : `CHECK-LINES FAILED: ${all.length} violation(s)`);
  process.exit(all.length === 0 ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
