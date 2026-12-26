import type { Rng } from '@qh/contracts';

/** One event as the chronicle prompt/template sees it. */
export interface ChronicleEventInput {
  type: string;
  year: number;
  text: string;
  /** ext: r3 — the people named by {people} in a chronicle frame */
  people?: string;
  /** r5: the number and the kind of the history record this is */
  eventId?: number;
  kind?: string;
  tick?: number;
}

/** P-CHRONICLE / P-BIOGRAPHY payload subset the templates read. */
export interface ChronicleTemplatePayload {
  scopeText?: string;
  fromYear?: number;
  toYear?: number;
  tickFrom?: number;
  tickTo?: number;
  eventsText?: string;
  events?: ChronicleEventInput[];
}

/**
 * P-TEMPLATES CHRONICLE: one sentence per event, from per-type templates,
 * joined; title "Years {from}–{to}". Every frame keeps the event text verbatim
 * between fixed words, so every sentence of a template entry can be traced
 * back to one event of the list.
 */
export const CHRONICLE_FRAMES: readonly string[] = [
  'In Year {year}, {text}.',
  'Year {year}: {text}.',
  'It was in Year {year} that {text}.',
  'Then, in Year {year}, {text}.',
  'Later, in Year {year}, {text}.',
  'In the course of Year {year}, {text}.',
];

/** Per-type openers (still one sentence each, still verbatim {text}). */
export const CHRONICLE_TYPE_FRAMES: Record<string, readonly string[]> = {
  drought: ['In Year {year} the sky gave no rain: {text}.', 'Year {year} was a dry year: {text}.'],
  famine: ['Hunger came in Year {year}: {text}.', 'In Year {year} there was little to eat: {text}.'],
  epidemic: ['Sickness visited in Year {year}: {text}.', 'In Year {year} the people fell ill: {text}.'],
  split: ['A parting came in Year {year}: {text}.', 'In Year {year} the people divided: {text}.'],
  technology: ['In Year {year} something new was learned: {text}.', 'Year {year} brought a new craft: {text}.'],
  idol: ['In Year {year} hands made a god: {text}.', 'An idol was made in Year {year}: {text}.'],
  contest: ['A named day was disputed in Year {year}: {text}.', 'In Year {year} a claim was challenged: {text}.'],
  persecution: ['A hard season came in Year {year}: {text}.', 'In Year {year} the doors were marked: {text}.'],
  recant: ['In Year {year} someone took back their words: {text}.', 'Year {year} heard a recanting: {text}.'],
  exodus: ['A people set out in Year {year}: {text}.', 'In Year {year} the faithful left by night: {text}.'],
  relic: ['A keepsake was remembered in Year {year}: {text}.', 'In Year {year} a small thing was kept: {text}.'],
  haven: ['A haven was given in Year {year}: {text}.', 'In Year {year} the dead found rest: {text}.'],
};

/** What a temple entry's text is when its years saw no recorded event. */
export const CHRONICLE_QUIET = 'No event of note was written down in these years.';
/** Hard cap on events per entry (keeps the body within the 1200-char schema). */
export const CHRONICLE_MAX_EVENTS = 9;

/** Common sentence starters that need lowercase inside a clause. */
const H8_COMMON_START =
  /^(?:A|An|The|It|There|This|That|We|They|He|She|My|Our|Your|Their|His|Her|Its|Keep|Go|Come|Let|Make|Take|Give|Bring|Leave|Stay|Sit|Look|Listen|Wait|Walk)\b/;

/** Fills one frame with one event. `{text}` is the event description, verbatim
 * without its final period. When the frame puts punctuation or “that” before
 * `{text}`, a common capitalized starter is lowercased (check-lines H8); names
 * and other words are untouched. */
export function fillChronicleFrame(frame: string, ev: ChronicleEventInput): string {
  const raw = ev.text.replace(/\.+$/, '');
  const at = frame.indexOf('{text}');
  const before = at >= 0 ? frame.slice(0, at) : '';
  const text = /(?:[,;:]|\bthat)\s*$/i.test(before) && H8_COMMON_START.test(raw)
    ? `${raw.charAt(0).toLowerCase()}${raw.slice(1)}`
    : raw;
  return frame
    .replaceAll('{year}', String(ev.year))
    .replaceAll('{text}', text)
    .replaceAll('{people}', ev.people ?? 'the people');
}

/** Every frame a sentence of a template chronicle can come from (for traceability checks). */
export function chronicleFramesFor(type: string): readonly string[] {
  return [...(CHRONICLE_TYPE_FRAMES[type] ?? []), ...CHRONICLE_FRAMES];
}

/**
 * P-TEMPLATES CHRONICLE: deterministic template output { title, text }.
 * An entry with no events says so plainly; otherwise one sentence per event.
 */
export function templateChronicle(
  payload: ChronicleTemplatePayload,
  rng?: Rng,
): { title: string; text: string } {
  const fromYear = payload.fromYear ?? 1;
  const toYear = payload.toYear ?? fromYear;
  const title = `Years ${fromYear}–${toYear}`;
  const events = (payload.events ?? []).slice(0, CHRONICLE_MAX_EVENTS);
  if (events.length === 0) return { title, text: CHRONICLE_QUIET };
  const out: string[] = [];
  let last = '';
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    const frames = chronicleFramesFor(ev.type);
    const offset = rng ? Math.floor(rng.next() * frames.length) : 0;
    let frame = frames[(i + offset) % frames.length]!;
    if (frames.length > 1 && frame === last) frame = frames[(i + offset + 1) % frames.length]!;
    last = frame;
    out.push(fillChronicleFrame(frame, ev));
  }
  return { title, text: out.join(' ') };
}

/** True when a sentence of a template entry is exactly a frame filled with one of the events. */
export function sentenceFromEvents(sentence: string, events: readonly ChronicleEventInput[]): boolean {
  for (const ev of events) {
    for (const frame of chronicleFramesFor(ev.type)) {
      if (fillChronicleFrame(frame, ev) === sentence) return true;
    }
  }
  return false;
}
