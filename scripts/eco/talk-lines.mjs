// LOCKED FILE (Quiet Heavens round 7, written by Claude). What a line of packages/mind/eco/talk/lines/*.txt must be like.
// The desk for new lines, the repository's own test and the reviewer all use this one file, so they never disagree.
//
//   node scripts/eco/talk-lines.mjs            checks every line in the repository; fails when one breaks a rule
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const COMMON = ['people', 'season', 'village', 'called', 'partner', 'child'];
/** Whoever a line names can also be {he} {him} {his}: the engine knows whether it is a woman or a man. */
export const PRONOUNS = ['he', 'him', 'his'];
export const slotsFor = (cell) => {
  const own = [...cell.slots, ...cell.maybe];
  return [...own, ...(own.some((s) => s === 'who' || s === 'other') || /^person(?!\.none)/.test(cell.key) ? PRONOUNS : [])];
};
/** Names may be said twice in a line; everything else once. */
const NAMES = new Set(['who', 'other', 'called', 'partner', 'child', 'people', 'village', 'word', 'place', 'he', 'him', 'his', 'it', 'subject']);
export const MOST_WORDS = 24;
export const MOST_CHARS = 170;
/** These stand alone in an answer, so a line that needs more room may have it here. */
const LONG = /^(?:play\.(?:story|joke|riddle|song|poem)|ask\.story)\//;

const MODERN =
  /\b(?:money|cit(?:y|ies)|books?|machines?|science|phones?|computers?|engines?|schools?|nations?|army|soldiers?|swords?|iron|steel|coins?|wheels?|clocks?|minutes?|hours?|seconds|church|hospital|doctors?|police|president|governments?|democracy|christ|jesus|bible|quran|torah|amen|heavens?|hell|thou|thee|thy|lord|paper|glass|metal|horses?|dogs?|cats?|cows?|chickens?|hens?|pigs?|sheep|okay|ok|guys?|kids?|weekends?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|apples?|potato(?:es)?|tomato(?:es)?|coffee|tea|wine|beer|sugar|chocolate|buttons?|pockets?|mirrors?|windows?|stairs?|corridors?|pans?|forks?|hammers?|guns?|cars?|planes?|pencils?|pens?|ink|pounds?|miles?|metres?|meters?|percent|zero|numbers? \d|\d+)\b/i;
const SERIES =
  /\b(?:aden|iva|kael|teo|corvin|oren|ani|bel|yara|tova|sela|kesh|aro|morek|pell|oda|sorin|mira|tali)\b|garden people|stone people|forest clans|red tree|someone made the river|make it cost them|four days\. not three|we already believe|ship in a dry field|it wasn't your hands/i;
const KINGDOM = /\b(?:kings?|queens?|kingdoms?|thrones?|crowns?)\b/i;
/** Whom they have, only the facts can say; a line may only say it with a slot. */
const FAMILY = /\b(?:my|our) (?:own )?(?:(?:old|late|dead|poor|dear|little|big|older|younger|eldest|youngest) )?(?:mother|father|mum|dad|parents?|brothers?|sisters?|wife|husband|partner|sons?|daughters?|child|children|baby|grandmother|grandfather|grandmothers|grandfathers|aunts?|uncles?|cousins?|family)\b/i;
const SHE_HE = /\b(?:he|she|him|her|his|hers|himself|herself|he's|she's|he'd|she'd|he'll|she'll)\b/i;
/** Tales have people of their own, and so do jokes. */
const TALES = /^(?:play\.(?:story|joke|riddle|song|poem)|voice\.others|big\.|world\.|village\.gods)/;
const SLOT = /\{([a-z_]+)\}/g;

export const sentencesOf = (t) => t.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
export const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\{[a-z_]+\}/g, '{}').replace(/[^a-z{}' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set("a an the and or but so to of in on at by for with from as is are was were be been am do does did not no it its this that these those i you we they me us them my your our their {} if then than there here have has had will would can could just what who how when where it's i'm i'd i've i'll don't that's didn't doesn't isn't wasn't you're they're we're too very one".split(' '));
/** how many words are written in it, the slots not counted */
const wordsIn = (n) => n.split(' ').filter((w) => w && w !== '{}').length;
export const content = (s) => new Set(norm(s).split(' ').filter((w) => w && !STOP.has(w)));

/** Everything that is wrong with a line by itself, in words; empty when it is good. */
export function faultsOf(cell, line) {
  const bad = [];
  const t = line.text;
  const own = t.replace(SLOT, ' ').split(/\s+/).filter((x) => /[A-Za-z]/.test(x));
  if (own.length < 1 && !line.slots.some((s) => ['when', 'where', 'who', 'thing', 'names', 'dream'].includes(s))) bad.push('no words of its own');
  const long = LONG.test(cell.key);
  const most = long ? 34 : MOST_WORDS;
  if (line.words > most) bad.push(`${line.words} words, the most is ${most}`);
  if (t.length > (long ? 190 : MOST_CHARS)) bad.push(`${t.length} characters, the most is ${long ? 190 : MOST_CHARS}`);
  if (sentencesOf(t).length > 3) bad.push('more than three sentences');
  // What the voice said last, and a dream, bring their own full stop.
  if (!/(?:[.!?…]|\{(?:last|dream)\})$/.test(t)) bad.push('no . ! ? or … at the end');
  if (/["“”«»]/.test(t)) bad.push('no quotation marks');
  if (/[;:—–]|\s-\s|\.\.\./.test(t)) bad.push('people do not speak in semicolons, colons or dashes; write … as one sign');
  if (/\(|\)|\[|\]|\*|_(?![a-z]*\})|#|\|/.test(t)) bad.push('only words and . , ! ? … belong into a line');
  if (/\s{2,}|\s[.,!?…]/.test(t)) bad.push('a space too many');
  if (/^[a-z]/.test(t)) bad.push('begins with a small letter');
  const slots = line.slots;
  const there = slotsFor(cell);
  for (const s of new Set(slots)) if (!there.includes(s) && !COMMON.includes(s)) bad.push(`{${s}} is not known here; ${there.length ? `there is ${there.map((x) => `{${x}}`).join(' ')}` : 'this cell has no words of its own'}, and always {people} {season}`);
  for (const s of new Set(slots)) { const n = slots.filter((x) => x === s).length; if (n > (NAMES.has(s) ? 2 : 1)) bad.push(`{${s}} ${n} times`); }
  for (const s of cell.must) if (!slots.includes(s)) bad.push(`says nothing without {${s}}`);
  if (/\{names\} (?:is|was|has|does|isn't|wasn't|hasn't|doesn't|knows|likes|says|goes|always \w+s)\b|\{names\}'s\b/.test(t)) bad.push('{names} can be several people: "Bay and Ash was" is wrong');
  if (/\{(?:who|other|names|it|thing|place|subject)\}\{/.test(t)) bad.push('two slots without a word between them');
  const plain = t.replace(SLOT, ' ');
  const word = (re) => re.exec(plain)?.[0]?.trim();
  if (MODERN.test(plain)) bad.push(`nobody on the island knows "${word(MODERN)}"`);
  if (SERIES.test(plain)) bad.push(`"${word(SERIES)}" belongs to the series`);
  if (KINGDOM.test(plain) && !line.tags.includes('chief') && !/^village\.leader|^play\./.test(cell.key)) bad.push('there may be no king');
  if (FAMILY.test(plain)) bad.push(`"${word(FAMILY)}": only the facts know whom they have; use a slot`);
  if (SHE_HE.test(plain) && !TALES.test(cell.key)) bad.push(there.includes('he') ? 'write {he} {him} {his}, because it can be a woman or a man' : `"${word(SHE_HE)}": who is that? Say it without`);
  return bad;
}

/** A word that is in more lines than this says nothing about two of them being alike. */
const EVERYDAY = 600;
/** What is there already, to compare a new line with. */
export class Known {
  constructor() { this.text = new Map(); this.sentence = new Map(); this.word = new Map(); this.list = []; this.start = new Map(); }
  add(key, line) {
    const n = norm(line.text);
    // "Four days ago." answers many questions; only within one cell it is the same line.
    this.text.set(wordsIn(n) < 5 ? `${key}|${n}` : n, key);
    for (const s of sentencesOf(line.text)) { const k = norm(s); if (wordsIn(k) >= 4) this.sentence.set(k, (this.sentence.get(k) ?? 0) + 1); }
    const own = content(line.text);
    const i = this.list.push({ own, key, text: line.text }) - 1;
    for (const w of own) { const l = this.word.get(w); if (l) l.push(i); else this.word.set(w, [i]); }
    const start = `${key}|${n.split(' ').slice(0, 3).join(' ')}`;
    this.start.set(start, (this.start.get(start) ?? 0) + 1);
  }
  /** A line that is there already, or one that is nearly the same. */
  same(key, text, most = 0.7) {
    const n = norm(text);
    const id = wordsIn(n) < 5 ? `${key}|${n}` : n;
    if (this.text.has(id)) return { why: 'is there already', text: n, key: this.text.get(id) };
    // Small sentences come back now and then, longer ones do not.
    for (const s of sentencesOf(text)) { const k = norm(s); const w = wordsIn(k); if (w >= 4 && (this.sentence.get(k) ?? 0) >= (w === 4 ? 6 : w === 5 ? 3 : 1)) return { why: 'uses a sentence that is there already', text: s, key: '' }; }
    const own = content(text);
    if (own.size < 4) return null;
    // Two lines that are nearly the same share a word that is not in every third line; only those are compared.
    const seen = new Set();
    for (const w of own) {
      const at = this.word.get(w);
      if (!at || at.length > EVERYDAY) continue;
      for (const i of at) {
        if (seen.has(i)) continue;
        seen.add(i);
        const other = this.list[i].own;
        if (Math.min(own.size, other.size) < most * Math.max(own.size, other.size)) continue;
        let c = 0;
        for (const x of own) if (other.has(x)) c++;
        if (c >= 4 && c / (own.size + other.size - c) >= most) return { why: 'is nearly the same as', text: this.list[i].text, key: this.list[i].key };
      }
    }
    return null;
  }
  starts(key, text) { return this.start.get(`${key}|${norm(text).split(' ').slice(0, 3).join(' ')}`) ?? 0; }
}

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function openTalk(repo = root) {
  const at = path.join(repo, 'packages/mind/dist/eco/talk/data.js');
  if (!existsSync(at)) throw new Error('Build first: npm run build -w @qh/contracts && npm run build -w @qh/sim && npm run build -w @qh/mind');
  const { loadTalkFrom, readLine } = await import(pathToFileURL(at).href);
  return { talk: loadTalkFrom(path.join(repo, 'packages/mind/eco/talk')), readLine };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { talk } = await openTalk();
  const known = new Known();
  let wrong = 0;
  let count = 0;
  for (const cell of talk.cells.values()) {
    for (const line of talk.lines(cell.key)) {
      count++;
      const same = known.same(cell.key, line.text, 0.9);
      for (const f of [...faultsOf(cell, line), ...(same ? [`${same.why}: ${same.text}`] : [])]) { wrong++; if (wrong <= 60) console.log(`${cell.key}: ${line.text}\n    ${f}`); }
      known.add(cell.key, line);
    }
  }
  console.log(`${count} lines, ${wrong} faults`);
  process.exit(wrong ? 1 : 0);
}
