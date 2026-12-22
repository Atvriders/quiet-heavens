import { clipText } from '@qh/contracts';
import type { Rng } from '@qh/contracts';
import {
  CHRONICLE_FRAMES,
  CHRONICLE_MAX_EVENTS,
  CHRONICLE_QUIET,
  fillChronicleFrame,
  chronicleFramesFor,
  type ChronicleEventInput,
  type ChronicleTemplatePayload,
} from '../templates/chronicle.js';
import type { BiographyTemplateOut, BiographyTemplatePayload } from '../templates/biography.js';
import type { EcoFragment, EcoPartRecord } from './types.js';

/**
 * P7.8 Eco chronicle and biography prose from the corpus (C-ECO).
 * Chronicle frames carry the event text verbatim, so every sentence is
 * traceable to one event of the list; connectives vary between sentences and
 * no frame repeats within an entry. Biographies mention the person's role,
 * lineage and the people's current version of the Creator story.
 */

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Corpus sentence frames for one event type (template frames as fallback). */
function ecoChronicleFrameItems(
  fragments: readonly EcoFragment[],
  type: string,
): Array<{ fragment: EcoFragment | null; text: string }> {
  const own = fragments
    .filter((f) => f.kind === 'CHRONICLE' && f.part === 'sentence' && String(f.when.event ?? '') === type)
    .map((fragment) => ({ fragment, text: fragment.text }));
  return own.length > 0 ? own : chronicleFramesFor(type).map((text) => ({ fragment: null, text }));
}

export function ecoChronicleFrames(fragments: readonly EcoFragment[], type: string): string[] {
  return ecoChronicleFrameItems(fragments, type).map((item) => item.text);
}

function ecoChronicleConnectiveItems(
  fragments: readonly EcoFragment[],
): Array<{ fragment: EcoFragment | null; text: string }> {
  return fragments
    .filter((f) => f.kind === 'CHRONICLE' && f.part === 'connective')
    .map((fragment) => ({ fragment, text: fragment.text }));
}

export function ecoChronicleConnectives(fragments: readonly EcoFragment[]): string[] {
  return ecoChronicleConnectiveItems(fragments).map((item) => item.text);
}

export function fillEcoChronicleFrame(frame: string, ev: ChronicleEventInput): string {
  return fillChronicleFrame(frame, ev);
}

/** True when a sentence is a connective + a corpus/template frame filled with one of the events. */
export function sentenceFromEcoEvents(
  sentence: string,
  events: readonly ChronicleEventInput[],
  fragments: readonly EcoFragment[],
): boolean {
  let body = sentence;
  for (const c of ecoChronicleConnectives(fragments)) {
    if (body.startsWith(`${c} `)) {
      body = lowerFirst(body.slice(c.length + 1));
      break;
    }
  }
  const plain = lowerFirst(body);
  for (const ev of events) {
    for (const frame of ecoChronicleFrames(fragments, ev.type)) {
      if (lowerFirst(fillChronicleFrame(frame, ev)) === plain) return true;
    }
  }
  return false;
}

export function ecoChronicle(
  payload: ChronicleTemplatePayload,
  rng: Rng,
  fragments: readonly EcoFragment[],
): { title: string; text: string; textParts: EcoPartRecord[] } {
  const fromYear = payload.fromYear ?? 1;
  const toYear = payload.toYear ?? fromYear;
  const title = `Years ${fromYear}–${toYear}`;
  const events = (payload.events ?? []).slice(0, CHRONICLE_MAX_EVENTS);
  if (events.length === 0) {
    const quiet = fragments.find((f) => f.kind === 'CHRONICLE' && f.part === 'sentence' && f.text === CHRONICLE_QUIET);
    return {
      title,
      text: CHRONICLE_QUIET,
      textParts: quiet ? [{ fragmentId: quiet.id, text: CHRONICLE_QUIET, slots: {} }] : [],
    };
  }
  const connectiveItems = ecoChronicleConnectiveItems(fragments);
  const usedFrames = new Set<string>();
  const usedConnectives = new Set<string>();
  const sentences: string[] = [];
  const sentenceParts: EcoPartRecord[][] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    let frameItems = ecoChronicleFrameItems(fragments, ev.type).filter((f) => !usedFrames.has(f.text));
    if (frameItems.length === 0) {
      const remaining = CHRONICLE_FRAMES.filter((f) => !usedFrames.has(f));
      frameItems = remaining.map((text) => ({ fragment: null, text }));
    }
    if (frameItems.length === 0) frameItems = ecoChronicleFrameItems(fragments, ev.type);
    const frameItem = frameItems[Math.floor(rng.next() * frameItems.length)]!;
    usedFrames.add(frameItem.text);
    const filled = fillChronicleFrame(frameItem.text, ev);
    const frameSlots: Record<string, string> = {};
    if (frameItem.text.includes('{year}')) frameSlots.year = String(ev.year);
    if (frameItem.text.includes('{text}')) frameSlots.text = ev.text.replace(/\.+$/, '');
    if (frameItem.text.includes('{people}')) frameSlots.people = ev.people ?? 'the people';
    const framePart = (shown: string): EcoPartRecord[] =>
      frameItem.fragment ? [{ fragmentId: frameItem.fragment.id, text: shown, slots: frameSlots }] : [];
    if (i === 0) {
      sentences.push(filled);
      sentenceParts.push(framePart(filled));
      continue;
    }
    let pool = connectiveItems.filter((c) => !usedConnectives.has(c.text));
    if (pool.length === 0) pool = connectiveItems;
    const connectiveItem = pool.length > 0 ? pool[Math.floor(rng.next() * pool.length)]! : null;
    const connective = connectiveItem?.text ?? '';
    if (connective) usedConnectives.add(connective);
    const shownFrame = connective ? lowerFirst(filled) : filled;
    sentences.push(connective ? `${connective} ${shownFrame}` : filled);
    const parts: EcoPartRecord[] = [];
    if (connective && connectiveItem?.fragment) {
      parts.push({ fragmentId: connectiveItem.fragment.id, text: connective, slots: {} });
    }
    parts.push(...framePart(shownFrame));
    sentenceParts.push(parts);
  }
  let kept = sentences.length;
  let text = sentences.join(' ');
  if (text.length > 1200) {
    let acc = '';
    kept = 0;
    for (const s of sentences) {
      const next = acc ? `${acc} ${s}` : s;
      if (next.length > 1200) break;
      acc = next;
      kept += 1;
    }
    text = kept > 0 ? acc : clipText(sentences[0]!, 1200);
  }
  const textParts = sentenceParts.slice(0, kept).flat();
  return { title, text, textParts };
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
