import { TICKS_PER_DAY, TICKS_PER_YEAR, WATER_HISTORY, calendarAt, clipText, wonderOfNoun } from '@qh/contracts';
import type { Discovery, Rng } from '@qh/contracts';
import { CHRONICLE_QUIET, type ChronicleEventInput, type ChronicleTemplatePayload } from '../templates/chronicle.js';
import type { BiographyTemplateOut, BiographyTemplatePayload } from '../templates/biography.js';
import { capitalizeSentences, fillSlots, slotsIn } from './grammar.js';
import type { EcoFragment, EcoPartRecord } from './types.js';

/**
 * The Eco chronicle (C-ECO; r5). It reads the simulation's own sentences, keeps what mattered, tells things of one kind
 * together, and says each in one whole written sentence. Every name, number and word in it comes from the events.
 */

/** What people learned, as it fits after "learned to". */
const CRAFTS: Record<Discovery, string> = {
  FIRE: 'make fire', SHELTER: 'put up shelters', COOKING: 'cook', STONE_TOOLS: 'chip stone into tools', SPEAR: 'make spears', FISHING: 'fish',
  BASKETRY: 'weave baskets', FARMING: 'sow and harvest', HUT: 'build huts', POTTERY: 'shape clay', DOMESTICATION: 'keep animals', CARVING: 'carve',
  RAFT: 'build rafts', COUNTING: 'count', MEDICINE: 'heal with plants', ASTRONOMY: 'read the stars', WRITING: 'write', WEAVING: 'weave cloth',
  MASONRY: 'build in stone', TOMBS: 'build tombs',
};
/** The words the simulation has for them, in the first year of a people and in an age. */
const CRAFT_WORDS: Record<string, Discovery> = { 'the spear': 'SPEAR', huts: 'HUT', herding: 'DOMESTICATION', 'the raft': 'RAFT' };
const craftOf = (word: string): Discovery | undefined => {
  const key = CRAFT_WORDS[word] ?? word.toUpperCase().replaceAll(' ', '_');
  return key in CRAFTS ? (key as Discovery) : undefined;
};
/** Not worth a line in a chronicle: a grave belongs to the death, a tablet to what is written on it. */
const PLAIN_WORKS = new Set(['grave', 'pile', 'cairn', 'tablet', 'stele', 'ship']);

/** r6: a sentence of the contract as a pattern, without its full stop. */
const asWritten = (sentence: string): RegExp => new RegExp(`^${sentence.replace(/\.$/, '').replace('{name}', '(?<name>.+)').replace('{count}', '(?<count>\\d+)')}$`);

/** [what happened, how much it matters, the simulation's sentence for it]; the named groups are the words a line may use. */
const HAPPENINGS: ReadonlyArray<readonly [what: string, weight: number, sentence: RegExp]> = [
  ['birth', 5, /^(?<name>.+) was born(?: to (?<other>.+))?$/],
  ['death', 6, /^(?<name>.+) died(?: of (?<cause>.+))?$/],
  ['first', 8, /^(?<name>.+) was the first of their people to learn (?<craft>.+)$/],
  ['bond', 4, /^(?<name>.+) and (?<other>.+) became partners$/],
  ['fight', 4, /^(?<name>.+) and (?<other>.+) fought$/],
  ['temple_built', 9, /^(?:(?<name>.+) built a |A )temple(?: was built)?$/],
  ['built', 5, /^(?:(?<name>.+) built an? |An? (?=.+ was built$))(?<thing>.+?)(?: was built)?$/],
  ['idol_made', 7, /^(?<name>.+) made an? (?:idol|figure)$/],
  ['inscription', 6, /^(?<name>.+) (?:wrote an inscription|made a stele)$/],
  ['founded', 10, /^(?<name>.+) led (?<count>\d+) people away to found a new people$/],
  ['miracle', 9, /^A wonder of (?<wonder>.+) was seen$/],
  ['prayer', 6, /^(?<name>.+)'s prayer was answered: "(?<words>.+)"$/],
  ['promise_made', 4, /^(?<name>.+) heard a promise: "(?<words>.+)"$/],
  ['conflict', 5, /^Two commandments contradicted each other$/],
  ['converted', 4, /^(?<name>.+) turned to (?<other>.+)$/],
  ['prophecy', 7, /^(?<name>.+) prophesied: "(?<words>.+)"$/],
  ['prophecy_true', 8, /^A prophecy came true$/],
  ['prophecy_false', 7, /^A prophecy failed$/],
  ['dispute', 6, /^(?<people>.+) and (?<other>.+) disputed their border$/],
  ['treaty', 8, /^A land dispute ended by treaty$/],
  ['mob', 8, /^(?<name>.+) spoke against (?<other>.+)$/],
  ['contest', 6, /^(?<name>.+) stood against (?<other>.+)'s named day$/],
  ['recant', 6, /^(?<name>.+) took it back at the temple$/],
  ['persecution', 9, /^(?<name>.+) began a tally against the messenger's followers$/],
  ['marked', 8, /^A door was marked in the night: (?<name>.+)$/],
  ['burned', 9, /^A dwelling burned: (?<name>.+)$/],
  ['persecution_over', 7, /^The tally ended$/],
  ['exodus', 10, /^(?<name>.+) led the faithful out by night$/],
  ['exodus_over', 9, /^The travelers arrived and made a new home$/],
  ['relic', 4, /^(?<name>.+) kept a keepsake: (?<thing>.+)$/],
  ['haven', 6, /^A haven was granted to (?<name>.+)$/],
  ['sign_seen', 9, /^The old stone moved in the night$/],
  ['herald_idea', 6, /^(?<name>.+) woke with an idea that came in the night$/],
  ['recitation', 5, /^At dawn the old words were read aloud/],
  ['copy_error_found', 7, /^(?<name>.+) found the copy was wrong$/],
  ['messenger_denounced', 8, /^(?<name>.+) denounced (?<other>.+) before the people$/],
  ['rescued', 8, /^(?<name>.+) was pulled out of the mob and rescued$/],
  ['made_servants', 10, /^A kingdom made a neighbouring people servants$/],
  ['taken_to_serve', 7, /^(?<name>.+) was taken to serve the temple$/],
  ['missionary_preached', 7, /^(?<name>.+) was sent as a missionary/],
  ['household_punished', 9, /^Households were punished for hiding/],
  ['ship_built', 10, /^A great ship was finished on dry land$/],
  ['kingdom', 10, /^A kingdom was founded under (?<name>.+)$/],
  ['hunt', 8, /^The king sent searchers after (?<name>.+)$/],
  // r6
  ['given', 6, /^(?<name>.+) was given (?<wonder>.+)$/],
  ['flood', 12, asWritten(WATER_HISTORY.came)],
  ['flood_over', 12, asWritten(WATER_HISTORY.gone)],
  ['flood_spared', 11, asWritten(WATER_HISTORY.spared)],
  ['house_built', 9, asWritten(WATER_HISTORY.house)],
  ['ship_landed', 10, asWritten(WATER_HISTORY.landed)],
  ['door_shut', 9, asWritten(WATER_HISTORY.door)],
  // ages: what the years brought to a whole people
  ['drought', 6, /^a drought held the land for (?<count>\d+) days$/],
  ['famine', 8, /^food ran short among (?<people>.+)$/],
  ['epidemic', 8, /^a sickness passed through (?<people>.+)$/],
  ['split', 10, /^(?<people>.+) parted from (?<other>.+?)(?: and (?<count>\d+) people went with it)?$/],
  ['merge', 9, /^the remnant of (?<people>.+) joined (?<other>.+)$/],
  ['extinct', 10, /^(?<people>.+) was seen no more$/],
  ['idol', 7, /^(?<people>.+) carved its first idol$/],
  ['cult', 5, /^a new cult arose among (?<people>.+)$/],
  ['temple', 9, /^(?<people>.+) raised a temple$/],
  ['prophet', 5, /^a prophet spoke among (?<people>.+)$/],
  ['settlement', 5, /^(?<people>.+) founded a new settlement$/],
  ['technology', 7, /^(?<people>.+) learned (?<craft>.+)$/],
  ['awareness', 6, /^(?<count>\d+) of (?<people>.+) came to see the pattern$/],
  ['messenger_death', 8, /^(?<name>.+), the messenger, died$/],
  ['notable_death', 6, /^(?<name>.+), a notable of (?<people>.+), died$/],
];
/** What happens to a whole people in an age. The others are things that somebody did in a season. */
const OF_AN_AGE = new Set(['drought', 'famine', 'epidemic', 'split', 'merge', 'extinct', 'idol', 'cult', 'temple', 'prophet', 'settlement', 'technology', 'awareness', 'messenger_death', 'notable_death']);
/** What the chronicle can tell of; each needs lines (validateCorpus). */
/** r6: these are open until each has its first line. */
export const NEW_CHRONICLE_WHATS: readonly string[] = ['given', 'flood', 'flood_over', 'flood_spared', 'house_built', 'ship_landed', 'door_shut'];
export const CHRONICLE_WHATS: readonly string[] = [...HAPPENINGS.map(([what]) => what).filter((what) => !NEW_CHRONICLE_WHATS.includes(what)), 'promise_kept', 'promise_broken', 'quiet'];

interface Moment {
  what: string;
  weight: number;
  year: number;
  at: number;
  words: Record<string, string>;
  /** more exact conditions a line may have: craft=fire, cause=old_age, wonder=rain */
  exact: Record<string, string>;
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const inWords = (n: number): string => NUMBERS[n] ?? String(n);
const list = (items: readonly string[]): string => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)!}`);
const listOfNames = (names: readonly string[]): string => (names.length <= 4 ? list(names) : `${names.slice(0, 3).join(', ')} and ${inWords(names.length - 3)} others`);
/** Not all: nobody wants to read ten things in a row. */
const listOfSome = (items: readonly string[]): string => (items.length <= 6 ? list(items) : `${items.slice(0, 5).join(', ')} and more besides`);
/** "Roka" is what a people calls itself; in a sentence it is "the Roka". */
const thePeople = (name: string): string => (/^(?:the|a|an) /i.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : `the ${name}`);
const several = (thing: string, n: number): string => (n === 1 ? `${/^[aeiou]/i.test(thing) ? 'an' : 'a'} ${thing}` : `${inWords(n)} ${/[^aeiou]y$/.test(thing) ? `${thing.slice(0, -1)}ies` : /ch$/.test(thing) ? `${thing}es` : `${thing}s`}`);

/** What one event says; null when it is not for a chronicle. */
export function readHappening(ev: ChronicleEventInput): Moment | null {
  const text = ev.text.replace(/\.+$/, '');
  for (const [is, weight, sentence] of HAPPENINGS) {
    if (OF_AN_AGE.has(is) !== OF_AN_AGE.has(ev.type)) continue;
    const found = sentence.exec(text);
    if (!found) continue;
    const { cause, wonder, craft: learned, ...words } = Object.fromEntries(Object.entries({ ...found.groups }).filter((e): e is [string, string] => e[1] !== undefined));
    const thing = words.thing?.replaceAll('_', ' ').replace('lean to', 'lean-to');
    if (is === 'built' && (!thing || PLAIN_WORKS.has(thing))) return null;
    const craft = learned === undefined ? undefined : craftOf(learned);
    if (words.people) words.people = thePeople(words.people);
    if (words.other && ['dispute', 'split', 'merge'].includes(is)) words.other = thePeople(words.other);
    const what = is === 'promise_made' && ev.kind?.startsWith('promise.') ? ev.kind.replace('.', '_') : is;
    return {
      what, weight: is === 'promise_made' && what !== is ? 8 : weight, year: ev.year, at: ev.tick ?? ev.year * TICKS_PER_YEAR,
      words: { people: ev.people ? thePeople(ev.people) : 'the people', ...words, ...(thing && { thing }), ...(craft && { craft: CRAFTS[craft] }), ...(words.count && { count: inWords(Number(words.count)) }), year: String(ev.year) },
      exact: { ...(cause && { cause: cause.replaceAll(' ', '_') }), ...(wonder && { wonder: wonderOfNoun(wonder) ?? wonder.replaceAll(' ', '_') }), ...(craft && { craft: craft.toLowerCase() }) },
    };
  }
  return null;
}

function groupsOf<T>(items: readonly T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
}

/** What several happenings of one kind come to, in words. */
function together(moments: readonly Moment[]): Record<string, string> {
  const of = (word: string): string[] => [...new Set(moments.flatMap((m) => m.words[word] ?? []))];
  const things = groupsOf(moments.flatMap((m) => m.words.thing ?? []), (thing) => thing);
  const people = of('people');
  return {
    count: inWords(moments.length),
    ...(of('name').length > 1 && { names: listOfNames(of('name')) }),
    ...(of('craft').length > 1 && { crafts: listOfSome(of('craft')) }),
    ...(things.length > 0 && { things: listOfSome(things.map((all) => several(all[0]!, all.length))) }),
    ...(people.length === 1 && { people: people[0]! }),
    from: String(Math.min(...moments.map((m) => m.year))),
    to: String(Math.max(...moments.map((m) => m.year))),
  };
}

const SEASON_TICKS = 30 * TICKS_PER_DAY;
const MOST_SENTENCES = { season: 7, age: 9 };

export function ecoChronicle(
  payload: ChronicleTemplatePayload,
  rng: Rng,
  fragments: readonly EcoFragment[],
): { title: string; text: string; textParts: EcoPartRecord[] } {
  const fromYear = payload.fromYear ?? 1;
  const toYear = payload.toYear ?? fromYear;
  const { tickFrom, tickTo } = payload;
  const season = tickFrom !== undefined && tickTo !== undefined && tickTo - tickFrom <= SEASON_TICKS ? calendarAt(tickFrom).season : null;
  const title = season ? `${season.charAt(0).toUpperCase()}${season.slice(1)} of Year ${fromYear}` : fromYear === toYear ? `Year ${fromYear}` : `Years ${fromYear}–${toYear}`;
  const events = payload.events ?? [];
  // The public log and the history both have a birth; the history says more.
  const kept = new Set(events.filter((ev) => ev.eventId !== undefined).map((ev) => readHappening(ev)?.what));
  const moments = events.flatMap((ev) => {
    const moment = readHappening(ev);
    return moment && (ev.eventId !== undefined || !kept.has(moment.what)) ? [moment] : [];
  });

  const sentences = fragments.filter((f) => f.kind === 'CHRONICLE' && f.part === 'sentence');
  const used = new Set<string>();
  let opening = '';
  const openingOf = (f: EcoFragment): string => f.text.split(' ', 2).join(' ');
  /** One whole written sentence about this, or null when nothing was written for it. */
  const tell = (what: string, words: Record<string, string>, is: Record<string, string>): EcoPartRecord | null => {
    const fit = sentences.filter((f) => {
      const { event, ...when } = f.when;
      return event === what && Boolean(when.many) === Boolean(is.many) && Boolean(when.again) === Boolean(is.again)
        && Object.entries(when).every(([k, v]) => is[k] === v) && slotsIn(f.text).every((slot) => words[slot]);
    });
    const exact = Math.max(0, ...fit.map((f) => Object.keys(f.when).length));
    const best = fit.filter((f) => Object.keys(f.when).length === exact);
    const fresh = best.filter((f) => !used.has(f.id));
    // No line twice, and not "In Year 3 …" twice in a row.
    const varied = fresh.filter((f) => openingOf(f) !== opening);
    const pool = varied.length > 0 ? varied : fresh;
    if (pool.length === 0) return null;
    const line = pool[Math.floor(rng.next() * pool.length)]!;
    const slots = Object.fromEntries(slotsIn(line.text).map((slot) => [slot, words[slot]!]));
    used.add(line.id);
    opening = openingOf(line);
    return { fragmentId: line.id, text: capitalizeSentences(fillSlots(line.text, slots) ?? line.text), slots };
  };

  // Two births of a season share a sentence, as do three sicknesses of an age, or more than three things learned for the first time.
  const groups = groupsOf(moments, (m) => (OF_AN_AGE.has(m.what) ? `${m.what} ${m.words.people ?? ''}` : m.what)).flatMap((all) => {
    const { what } = all[0]!;
    const ofAnAge = OF_AN_AGE.has(what);
    const years = groupsOf(all, (m) => String(m.year));
    const atOnce = what === 'first' ? 4 : ofAnAge ? 3 : 2;
    if ((ofAnAge ? years : all).length >= atOnce && sentences.some((f) => f.when.event === what && f.when.many)) return [all];
    // What a people learned in one and the same year of an age is one thing.
    const single = ofAnAge ? years.map(([m, ...same]) => (same.length > 0 && m!.words.craft ? { ...m!, words: { ...m!.words, craft: list([m!, ...same].map((one) => one.words.craft!)) }, exact: {} } : m!)) : all;
    return single.slice(0, atOnce).map((m) => [m]);
  });
  const most = MOST_SENTENCES[season ? 'season' : 'age'];
  const weight = (group: readonly Moment[]): number => group[0]!.weight + Math.min(3, group.length - 1) / 2;
  const told = groups
    .sort((a, b) => weight(b) - weight(a)).slice(0, most)
    .sort((a, b) => a[0]!.at - b[0]!.at);

  const textParts: EcoPartRecord[] = [];
  let length = 0;
  let people = '';
  for (const group of told) {
    const [first] = group;
    const words = group.length > 1 ? together(group) : first!.what === 'built' ? { ...first!.words, thing: several(first!.words.thing!, 1) } : first!.words;
    const is = { ...(group.length > 1 ? { many: 'yes' } : first!.exact) };
    // Whoever was named in the sentence before is "they" in this one.
    const again = words.people !== undefined && words.people === people ? tell(first!.what, words, { ...is, again: 'yes' }) : null;
    const said = again ?? tell(first!.what, words, is);
    if (!said || length + said.text.length + 1 > 1200) continue;
    if (OF_AN_AGE.has(first!.what)) people = said.slots.people ?? (again ? people : '');
    length += said.text.length + 1;
    textParts.push(said);
  }
  if (textParts.length === 0) {
    const quiet = tell('quiet', { ...(season && { season }), year: String(fromYear) }, season ? { of: 'season' } : {});
    return { title, text: quiet?.text ?? CHRONICLE_QUIET, textParts: quiet ? [quiet] : [] };
  }
  return { title, text: textParts.map((part) => part.text).join(' '), textParts };
}

function fillBio(text: string, slots: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, name: string) => slots[name] ?? m);
}

function pickBio(
  fragments: readonly EcoFragment[],
  part: string,
  kind: string | null,
  rng: Rng,
): string | null {
  const candidates = fragments.filter(
    (f) =>
      f.kind === 'BIOGRAPHY' &&
      f.part === part &&
      (kind === null || String(f.when.kind ?? '') === kind),
  );
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng.next() * candidates.length)]!.text;
}

export function ecoBiography(
  payload: BiographyTemplatePayload,
  rng: Rng,
  fragments: readonly EcoFragment[],
): BiographyTemplateOut {
  const people = (payload.persons ?? []).slice(0, 6);
  const peopleName = payload.peopleName ?? 'the people';
  const version = (payload.peopleCreatorVersion ?? '').trim();
  const out: BiographyTemplateOut = { people: [] };
  for (const p of people) {
    const name = p.name;
    const role = (p.role ?? '').trim();
    const lineage = (p.lineage ?? '').trim();
    const faith = (p.faithBand ?? '').trim();
    const slots: Record<string, string> = {
      name,
      people: peopleName,
      role,
      lineage,
      faith,
      version: clipText(version, 140),
      age: p.ageYears !== undefined ? String(p.ageYears) : '',
    };
    const clauses: string[] = [];
    const opener = pickBio(fragments, 'opener', null, rng);
    clauses.push(opener ? fillBio(opener, slots) : `${name} lived among ${peopleName}.`);
    if (role && role !== 'no office') {
      const r = pickBio(fragments, 'line', 'role', rng);
      if (r) clauses.push(fillBio(r, slots));
    }
    if (lineage && lineage !== 'no recorded line') {
      const l = pickBio(fragments, 'line', 'lineage', rng);
      if (l) clauses.push(fillBio(l, slots));
    }
    if (version) {
      const v = pickBio(fragments, 'line', 'version', rng);
      if (v) clauses.push(fillBio(v, slots));
    }
    if (faith) {
      const f = pickBio(fragments, 'line', 'faith', rng);
      if (f) clauses.push(fillBio(f, slots));
    }
    let lifeSummary = clauses.join(' ');
    lifeSummary = clipText(lifeSummary, 400);

    const birth = pickBio(fragments, 'memory', 'birth', rng);
    const maker = version
      ? pickBio(fragments, 'memory', 'maker', rng)
      : pickBio(fragments, 'memory', 'nomaker', rng);
    const memories = [
      {
        text: (birth ? fillBio(birth, slots) : `I was born among ${peopleName}.`).slice(0, 280),
        importance: 3,
      },
      {
        text: (
          maker
            ? fillBio(maker, { ...slots, version: clipText(version, 160) })
            : version
              ? `The words of the Maker we keep: "${clipText(version, 160)}"`
              : `We keep no words of the Maker in ${peopleName}.`
        ).slice(0, 280),
        importance: 6,
      },
    ];
    const conc = version
      ? pickBio(fragments, 'conception', 'maker', rng)
      : pickBio(fragments, 'conception', 'nomaker', rng);
    const conception = (
      conc
        ? fillBio(conc, slots)
        : version
          ? `The Maker spoke, and we remember: "${clipText(version, 140)}"`
          : 'I have not heard the voice.'
    ).slice(0, 200);
    out.people.push({ key: p.key, lifeSummary, memories, conception });
  }
  return out;
}
