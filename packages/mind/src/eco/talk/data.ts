import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ACTION_KINDS, FACETS, type ActionKind, type Facet } from '@qh/contracts';
import { slotsIn } from '../grammar.js';
import { needsOf } from '../known.js';
import type { Cell, Line, Matter, TalkData, Way } from './types.js';

/**
 * C-MATTERS: the written side of a conversation. matters.txt says what can be talked about, ways/*.txt how players ask,
 * lines/*.txt what people answer. The lines of a cell are only read when somebody needs them, so there can be a great many.
 */

const FACET = new Set<string>(FACETS);
/** Who says a line, or in what mood; a line without any of these is for everybody. */
export const LINE_TAGS = [
  'child', 'old', 'shy', 'proud', 'funny', 'warm', 'cold', 'faithful', 'doubting', 'glad', 'sad', 'afraid', 'angry', 'first', 'chief',
] as const;
const TAGS = new Set<string>(LINE_TAGS);

export const splitCell = (key: string): { matter: string; facet: Facet; state: string } => {
  const [matter = '', facet = 'what', state = 'any'] = key.split('/');
  return { matter, facet: (FACET.has(facet) ? facet : 'what') as Facet, state };
};

/** A short name for a written line that stays the same as long as its words do. */
export function lineId(cell: string, text: string): string {
  let h = 2166136261;
  for (const c of `${cell}|${text}`) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return `t:${cell}:${(h >>> 0).toString(36)}`;
}

/** "old sad| I would sooner sleep." */
export function readLine(cell: string, row: string): Line | null {
  const raw = row.trim();
  if (!raw || raw.startsWith('#')) return null;
  const bar = raw.indexOf('|');
  const head = bar < 0 ? [] : raw.slice(0, bar).trim().split(/\s+/).filter(Boolean);
  // "I run all day and never leave my bed. What am I? => a river, a stream"
  const [text = '', answer = null] = (bar < 0 ? raw : raw.slice(bar + 1)).split('=>').map((part) => part.trim());
  if (!text) return null;
  for (const t of head) if (!TAGS.has(t)) throw new Error(`${cell}: "${t}" is no tag (${raw.slice(0, 60)})`);
  return { id: lineId(cell, text), text, tags: head, answer, slots: slotsIn(text), words: text.split(/\s+/).length, needs: needsOf(text) };
}

interface Shape {
  cells: Map<string, Omit<Cell, 'key' | 'matter'>>;
}

function readCell(row: string, at: string): Omit<Cell, 'key' | 'matter'> {
  const m = /^([a-z]+)(?:\/([a-z_]+))?\s+(\d+)\s*((?:\{[a-z_]+[!?]?\}\s*)*)(?:\|\s*(.*))?$/.exec(row);
  if (!m || !FACET.has(m[1]!)) throw new Error(`matters.txt, ${at}: cannot read "${row}"`);
  const slots = [...(m[4] ?? '').matchAll(/\{([a-z_]+)([!?]?)\}/g)].map(([, name = '', mark = '']) => ({ name, mark }));
  const those = (fits: (mark: string) => boolean): string[] => slots.filter((s) => fits(s.mark)).map((s) => s.name);
  return {
    facet: m[1] as Facet, state: m[2] ?? 'any', wanted: Number(m[3]), note: m[5]?.trim() ?? '',
    slots: those((mark) => mark !== '?'), must: those((mark) => mark === '!'), maybe: those((mark) => mark === '?'),
  };
}

/** "FISH skill:FISHING aim:person" */
function readAct([kind = '', ...more]: readonly string[], at: string): NonNullable<Matter['act']> {
  const value = (name: string): string | null => more.find((m) => m.startsWith(`${name}:`))?.slice(name.length + 1) ?? null;
  const aim = value('aim');
  if (!(ACTION_KINDS as readonly string[]).includes(kind) || (aim !== null && aim !== 'person' && aim !== 'place')) throw new Error(`matters.txt, ${at}: cannot read the act "${kind} ${more.join(' ')}"`);
  return { kind: kind as ActionKind, skill: value('skill'), aim };
}

/** C-ATTITUDE: how it feels to hear it from the voice. */
const TONES: Readonly<Record<string, number>> = { warm: 0.5, kind: 0.2, cool: -0.25, cruel: -0.9 };

export function readMatters(text: string): Map<string, Matter> {
  const shapes = new Map<string, Shape>();
  const out = new Map<string, Matter>();
  let shape: Shape | null = null;
  let matter: Matter | null = null;
  const put = (id: string, m: Matter, c: Omit<Cell, 'key' | 'matter'>): void => void m.cells.set(`${c.facet}/${c.state}`, { ...c, matter: id, key: `${id}/${c.facet}/${c.state}` });
  for (const full of text.split('\n')) {
    const row = full.replace(/\s+#.*$/, '').trim();
    if (!row || row.startsWith('#')) continue;
    if (row.startsWith('@')) {
      matter = null;
      shapes.set(row.slice(1).trim(), (shape = { cells: new Map() }));
      continue;
    }
    const head = /^= ([a-z_]+(?:\.[a-z_]+)*)\s*:\s*(.+)$/.exec(row);
    if (head) {
      shape = null;
      matter = { id: head[1]!, title: head[2]!, taste: 'even', words: [], weak: [], cells: new Map(), todo: null, act: null, tone: 0 };
      if (out.has(matter.id)) throw new Error(`matters.txt: ${matter.id} is there twice`);
      out.set(matter.id, matter);
      continue;
    }
    if (shape) {
      const c = readCell(row, 'a shape');
      shape.cells.set(`${c.facet}/${c.state}`, c);
      continue;
    }
    if (!matter) throw new Error(`matters.txt: "${row}" belongs to nothing`);
    const [key, ...rest] = row.split(/\s+/);
    if (key === 'shape') {
      for (const name of rest) {
        const s = shapes.get(name);
        if (!s) throw new Error(`matters.txt: ${matter.id} has an unknown shape ${name}`);
        for (const c of s.cells.values()) put(matter.id, matter, c);
      }
    } else if (key === 'words') matter.words.push(...rest);
    else if (key === 'weak') matter.weak.push(...rest);
    else if (key === 'taste') matter.taste = rest[0] as Matter['taste'];
    else if (key === 'tone') {
      if (!(rest[0]! in TONES)) throw new Error(`matters.txt, ${matter.id}: unknown tone "${rest[0]}"`);
      matter.tone = TONES[rest[0]!]!;
    } else if (key === 'todo') matter.todo = rest.join(' ') || 'open';
    else if (key === 'act') matter.act = readAct(rest, matter.id);
    else if (key === 'without') for (const c of rest) for (const k of [...matter.cells.keys()]) { if (k === c || k.startsWith(`${c}/`)) matter.cells.delete(k); }
    else put(matter.id, matter, readCell(row, matter.id));
  }
  return out;
}

/** "## self.name/who" and the ways to ask it below. */
export function readWays(text: string, file = 'ways'): Way[] {
  const out: Way[] = [];
  let at: ReturnType<typeof splitCell> | null = null;
  for (const full of text.split('\n')) {
    const row = full.trim();
    if (!row) continue;
    if (row.startsWith('## ')) at = splitCell(row.slice(3).trim());
    else if (!row.startsWith('#')) {
      if (!at) throw new Error(`${file}: "${row}" stands before any "## matter/facet"`);
      out.push({ cell: `${at.matter}/${at.facet}`, matter: at.matter, facet: at.facet, text: row });
    }
  }
  return out;
}

/** Where each cell's lines are, without reading them. */
export function indexLines(text: string, matter: string, into: Map<string, string>): void {
  const parts = text.split(/^## /m);
  for (const part of parts.slice(1)) {
    const end = part.indexOf('\n');
    const { facet, state } = splitCell(`${matter}/${part.slice(0, end < 0 ? undefined : end).trim()}`);
    const key = `${matter}/${facet}/${state}`;
    const body = end < 0 ? '' : part.slice(end + 1);
    into.set(key, into.has(key) ? `${into.get(key)}\n${body}` : body);
  }
}

export function talkDir(): string {
  for (const at of ['../../../eco/talk/', './']) {
    const dir = fileURLToPath(new URL(at, import.meta.url));
    if (existsSync(`${dir}matters.txt`)) return dir;
  }
  throw new Error('eco/talk not found (run npm run build: scripts/copy-corpus.mjs copies packages/mind/eco/talk)');
}

/** So many cells stay ready with all their lines; the others are read again when they are needed. */
const KEPT = 600;

export function loadTalkFrom(dir: string): TalkData {
  const text = (name: string): string => (existsSync(`${dir}/${name}`) ? readFileSync(`${dir}/${name}`, 'utf8') : '');
  const files = (sub: string): string[] => (existsSync(`${dir}/${sub}`) ? readdirSync(`${dir}/${sub}`).filter((f) => f.endsWith('.txt')).sort() : []);
  const matters = readMatters(text('matters.txt'));
  const cells = new Map<string, Cell>();
  for (const m of matters.values()) for (const c of m.cells.values()) cells.set(c.key, c);
  const ways = files('ways').flatMap((f) => readWays(text(`ways/${f}`), f));
  const same = new Map<string, string>();
  for (const row of text('same.txt').split('\n')) {
    const m = /^([a-z']+):\s*(.+)$/.exec(row.trim());
    if (m) for (const w of m[2]!.split(/\s+/)) same.set(w, m[1]!);
  }
  const wordsIn = (name: string): Set<string> => new Set(text(name).split('\n').filter((r) => !r.startsWith('#')).flatMap((r) => r.trim().split(/\s+/)).filter(Boolean));
  const strange = wordsIn('strange.txt');
  const known = wordsIn('known.txt');
  const raw = new Map<string, string>();
  const unread = new Set(files('lines'));
  /** The lines of a matter are only read when somebody first asks for one of them: there can be a great many. */
  const body = (cell: string): string | undefined => {
    const matter = cell.slice(0, cell.indexOf('/'));
    if (unread.delete(`${matter}.txt`)) indexLines(text(`lines/${matter}.txt`), matter, raw);
    return raw.get(cell);
  };
  /** The cells used last are kept ready. */
  const ready = new Map<string, readonly Line[]>();
  const lines = (cell: string): readonly Line[] => {
    const list = ready.get(cell) ?? body(cell)?.split('\n').flatMap((row) => readLine(cell, row) ?? []) ?? [];
    ready.delete(cell);
    ready.set(cell, list);
    if (ready.size > KEPT) ready.delete(ready.keys().next().value!);
    return list;
  };
  const counted = new Map<string, number>();
  const count = (cell: string): number => {
    let n = counted.get(cell);
    if (n === undefined) counted.set(cell, (n = body(cell)?.split('\n').filter((r) => r.trim() && !r.trim().startsWith('#')).length ?? 0));
    return n;
  };
  const shared = (cell: string): Cell | null => {
    const at = cell.indexOf('/');
    const own = cell.slice(0, at);
    const all = `${own.split('.')[0]}.any`;
    return own === all || !own.includes('.') ? null : cells.get(`${all}${cell.slice(at)}`) ?? null;
  };
  return { matters, cells, ways, same, strange, known, lines, count, shared };
}

let cached: TalkData | null = null;
export function loadTalk(): TalkData {
  return (cached ??= loadTalkFrom(talkDir()));
}
