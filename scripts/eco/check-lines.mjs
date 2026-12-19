// LOCKED FILE (Quiet Heavens round 3, written by Claude 2026-12-19; round 2 version 2026-12-18). Copy it into the repo byte-for-byte.
// Changing it needs a CONTRACT_CHANGE_REQUESTS.md entry first (START_HERE §1 rule 4); never edit it to get green.
//
// Why it exists: in v1.0.0 the Eco engine replaced every conversation line with word chains built from word lists
// ("Dune: tough bead along golden hammer before merry shuttle behind grass.") so the C-ECO variety number passed,
// and every REPLY opener in the corpus had a clause glued on after its full stop ("…maker., and I stand as I am.").
// This checker makes that impossible to repeat quietly:
//
//   1. Provenance: every displayed Eco sentence must come from a written corpus fragment through the engine's real
//      steps only: one #rule# choice from grammar.yaml, {slot} fills, capitalised sentence starts, the round-2
//      voice rules (see undoVoice) and clipWords. Text that no fragment can produce fails.
//   2. Hygiene on what players read: no clause glued after a sentence end (".," ".;"), no sentence starting in
//      lowercase, no run-on "us You", no doubled spaces, no space before punctuation, no "the the".
//   3. Corpus hygiene: the same checks on every corpus text, at least 2 written words per spoken fragment, at most
//      two #rule# per fragment and never two in a row, no nested rules, unique ids.
//   4. Round 3 (the corpus itself): in the kinds Claude rewrote by hand (conversation, replies, prayers, the Murmur), no
//      sentence in more than 2 fragments (C6), no 4-word ending in more than 4 (C7), no reply that claims a personal
//      event without a `situation` condition (C8), and only round-3 written fragments (C9). Round 2 shipped 1,428 scene
//      fragments built from 682 sentences and 12 stock tails used 29 times each; C6/C7 make that fail.
//
// CLI:   node scripts/eco/check-lines.mjs --corpus packages/mind/eco/corpus [--lines <dump.jsonl>] [--require K1,K2]
// Dump:  one JSON object per displayed unit, written by `node scripts/eco/quality.mjs --dump-lines <file>`:
//        {"kind":"CONVERSE_SCENE","speakerId":3,"tick":6,"text":"<what the player reads>",
//         "parts":[{"fragmentId":"scene.converse_scene.opener.1","text":"<this fragment's displayed text>",
//                   "slots":{"other":"Dune"}}]}
//        `slots` holds the value used for every {slot} in that fragment (P5 fails a missing one).
//        `text` must equal the parts' texts joined with single spaces (the composer may only join fragments),
//        or a word-prefix of that join when the whole unit was clipped.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

/** voice.ts TICS, copied: a tic may be inserted after the first word. */
export const TICS = ['well', 'so', 'still', 'you see', 'I think', 'truly', 'maybe'];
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
  return { fragments, grammar, problems };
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

/** Kinds and parts Claude rewrote by hand in round 3; C6–C9 apply to these. */
export const ROUND3_REWRITTEN = new Set([
  'CONVERSE_SCENE/opener', 'CONVERSE_SCENE/beat', 'CONVERSE_SCENE/response', 'CONVERSE_SCENE/closer', 'CONVERSE_TURN/line',
  'REPLY/core', 'REPLY/opener', 'REPLY/followup', 'REPLY/echo', 'REPLY/situation',
  'PLAN/prayer', 'MURMUR_PLAN/whisper', 'MURMUR_CHAT/line',
]);
const PERSONAL_CLAIM = /\b(my|our) (door|house|home|hut|roof)\b[^.!?]*\b(marked|burn(ed|t|ing)?)\b|\b(marked|burned) (my|our) (door|house|home|hut|roof)\b|\bexiles?\b|\bin exile\b|\bthe tally\b|\bwhen the stones flew\b|\b(I|we) fled\b|\bhunt(s|ed|ing)? (for )?me\b|\bas (a|their) servants?\b|\bwe serve them\b|\bthis haven\b/i;
const sentenceKey = (s) => s.toLowerCase().replace(/\{[a-z_:A-Z]+\}/g, '{}').replace(/#[a-z0-9_]+#/g, '#').replace(/[^a-z{}#' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Round-3 corpus rules over the hand-rewritten kinds (C6–C9). */
export function checkRound3(corpus) {
  const out = [];
  const bySentence = new Map();
  const byEnding = new Map();
  for (const f of corpus.fragments.values()) {
    if (!ROUND3_REWRITTEN.has(`${f.kind}/${f.part}`)) continue;
    if (f.added !== 'r3') out.push({ rule: 'C9 not a round-3 written fragment (old generated lines must be removed)', id: f.id, text: f.text });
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

/** Every word-prefix of a phrase, with and without the last word's trailing punctuation. */
function wordPrefixes(phrase) {
  const w = phrase.trim().split(/\s+/);
  const out = new Set();
  for (let i = 1; i <= w.length; i++) {
    const p = w.slice(0, i).join(' ');
    out.add(p);
    out.add(p.replace(/[.,;:!?…"')]+$/, ''));
  }
  return [...out].filter(Boolean).sort((a, b) => b.length - a.length);
}

/** Regex source for a piece of fragment text: literals escaped, {slot} -> its recorded value (or any text when the
 * dump did not record it), #rule# -> (?:opt|opt). With `cutTail`, a slot or rule at the end of the piece may be
 * clipped to a word-prefix of its value (clipWords and the first-clause cut stop mid-phrase). */
function pieceRegex(text, grammar, slots, depth = 0, cutTail = false) {
  let src = '';
  let last = 0;
  const re = /\{([a-z_]+(?::[A-Z_]+)?)\}|#([a-z0-9_]+)#/g;
  for (const m of text.matchAll(re)) {
    src += esc(text.slice(last, m.index));
    const atEnd = !text.slice(m.index + m[0].length).replace(/[.,;:!?…"')]+$/, '').length;
    const cutHere = cutTail && atEnd;
    if (m[1]) {
      const v = slots?.[m[1]];
      if (typeof v !== 'string' || !v.trim()) src += '(.+?)';
      else if (cutHere) src += `(?:${wordPrefixes(v).map(esc).join('|')})`;
      else src += esc(v.trim());
    } else {
      const opts = (grammar[m[2]] ?? []).map(String);
      if (!opts.length || depth >= 4) src += esc(m[0]);
      else if (cutHere) src += `(?:${opts.flatMap(wordPrefixes).map(esc).join('|')})`;
      else src += `(?:${opts.map((o) => pieceRegex(o, grammar, slots, depth + 1)).join('|')})`;
    }
    last = m.index + m[0].length;
  }
  return src + esc(text.slice(last));
}

const compiled = new Map();
/** {full, prefixes}: the full rendering, and every word-prefix of it (clip / first-clause cut) that keeps at least
 * two written words of the fragment, so a bare {slot} can never stand in for a whole line. */
function fragmentRegexes(fragment, grammar, slots) {
  const key = `${fragment.id}\u0000${JSON.stringify(slots ?? {})}`;
  const hit = compiled.get(key);
  if (hit) return hit;
  const raw = fragment.text.trim().split(/\s+/);
  const units = raw.map((u) => {
    const full = pieceRegex(u, grammar, slots);
    const bare = u.replace(/[.,;:!?…"')]+$/, '');
    return {
      full,
      cut: bare && bare !== u ? pieceRegex(bare, grammar, slots, 0, true) : pieceRegex(u, grammar, slots, 0, true),
      written: /[A-Za-z]/.test(u.replace(/\{[a-z_]+(?::[A-Z_]+)?\}/g, '').replace(/#[a-z0-9_]+#/g, '')) ? 1 : 0,
    };
  });
  const prefixes = [];
  let written = 0;
  for (let k = 0; k < units.length; k++) {
    written += units[k].written;
    if (written < Math.min(2, units.reduce((n, u) => n + u.written, 0))) continue;
    const head = units.slice(0, k).map((u) => u.full);
    const tail = `(?:${units[k].full}|${units[k].cut})`;
    prefixes.push(new RegExp(`^${[...head, tail].join('\\s+')}$`, 'si'));
  }
  // Case-insensitive: the engine capitalises sentence starts, which may fall on a #rule# option or a slot value.
  const out = { full: new RegExp(`^${units.map((u) => u.full).join('\\s+')}$`, 'si'), prefixes };
  compiled.set(key, out);
  return out;
}

/** Round-2 voice.ts rules (P9.4), undone: candidates for the text before voice and clipping.
 *    tic       "Well, " / "So, " / … prefixed (the old first letter lowercased only for a function word)
 *    anxious   a final "." becomes "…" (or "…" is added when there is no final mark)
 *    sociable  a final "." becomes "!"
 *    terse     the first clause is kept and ends with "."
 *    clipped   a line cut by clipWords ends with "…" */
function undoVoice(text) {
  const t = text.trim();
  const base = new Set([t]);
  for (const tic of TICS) {
    const pre = `${tic[0].toUpperCase()}${tic.slice(1)}, `;
    if (t.startsWith(pre) && t.length > pre.length) base.add(t.slice(pre.length));
  }
  for (const b of [...base]) {
    const core = b.replace(/[.!…]$/, '').trimEnd(); // "…", "!" and the terse "." all replace or follow a full stop
    base.add(core);
    base.add(`${core}.`);
  }
  return [...base];
}

/** Can `text` be produced from this fragment by grammar + slots + voice + clipping? */
/** The fragment's first two written words, lowercased: any derivation (full, or a prefix keeping >= 2 written
 * words) contains them, so a text without them is rejected before any regex is built. */
function leadWords(fragment) {
  return fragment.text.replace(SLOT, ' ').replace(RULE, ' ').split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z']/g, '').toLowerCase()).filter(Boolean).slice(0, 2);
}

export function derives(text, fragment, grammar, slots) {
  const lower = text.toLowerCase();
  if (!leadWords(fragment).every((w) => lower.includes(w))) return false;
  const { full, prefixes } = fragmentRegexes(fragment, grammar, slots);
  for (const c of undoVoice(text)) {
    if (full.test(c)) return true;
    if (c.split(/\s+/).length >= 3 && prefixes.some((re) => re.test(c))) return true;
  }
  return false;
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
    if (shown !== joined && !(joined.startsWith(`${shown} `) && shown.split(/\s+/).length >= 3)) {
      out.push({ rule: 'P2 text is not the parts joined by single spaces', ...where, joined });
    }
    for (const p of r.parts) {
      const f = corpus.fragments.get(p.fragmentId);
      if (!f) {
        out.push({ rule: 'P3 unknown fragmentId', ...where, fragmentId: p.fragmentId });
        continue;
      }
      const used = [...f.text.matchAll(SLOT)].map((m) => m[1]);
      const missing = used.filter((n) => typeof p.slots?.[n] !== 'string');
      if (missing.length) out.push({ rule: 'P5 slot values not recorded', ...where, fragmentId: p.fragmentId, missing });
      else if (!derives(String(p.text ?? ''), f, corpus.grammar, p.slots)) {
        out.push({ rule: 'P4 part does not come from its fragment', ...where, fragmentId: p.fragmentId, part: p.text, fragment: f.text });
      }
    }
  }
  return { violations: out, perKind };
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
  const linesFile = arg('lines');
  if (linesFile) {
    const records = readFileSync(linesFile, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    ({ violations: recordViolations, perKind } = checkRecords(records, corpus));
    for (const k of (arg('require') ?? '').split(',').filter(Boolean)) {
      if (!perKind[k]) recordViolations.push({ rule: `R1 no records of required kind ${k}` });
    }
  }
  const all = [...corpusViolations, ...recordViolations];
  const byRule = {};
  for (const v of all) byRule[v.rule] = (byRule[v.rule] ?? 0) + 1;
  console.log(JSON.stringify({ fragments: corpus.fragments.size, records: perKind, violations: all.length, byRule }, null, 2));
  for (const v of all.slice(0, 25)) console.log('VIOLATION', JSON.stringify(v));
  console.log(all.length === 0 ? 'CHECK-LINES OK' : `CHECK-LINES FAILED: ${all.length} violation(s)`);
  process.exit(all.length === 0 ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
