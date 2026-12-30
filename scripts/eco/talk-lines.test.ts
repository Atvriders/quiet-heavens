// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-MATTERS: the written side of the conversations.
import { describe, expect, it } from 'vitest';
import { loadTalk, splitCell } from '../../packages/mind/src/eco/talk/data.js';
import { SET_QUESTIONS } from '../../packages/mind/src/eco/talk/talk.js';
import { Known, faultsOf, norm } from './talk-lines.mjs';

const talk = loadTalk();
const cells = [...talk.cells.values()];
/** Is there a cell for that side of it, or one that all of its kind share: "Where is the sea?" is answered by world.any? */
const answered = (matter: string, facet: string): boolean =>
  [matter, `${matter.split('.')[0]}.any`].some((id) => [...(talk.matters.get(id)?.cells.values() ?? [])].some((c) => c.facet === facet));

describe('packages/mind/eco/talk', () => {
  it('has only lines that a villager could say, and none of them twice', () => {
    const known = new Known();
    const bad: string[] = [];
    for (const cell of cells) {
      for (const line of talk.lines(cell.key)) {
        const same = known.same(cell.key, line.text, 0.9) as { why: string; text: string } | null;
        for (const fault of [...faultsOf(cell, line), ...(same ? [`${same.why}: ${same.text}`] : [])]) bad.push(`${cell.key}: ${line.text}\n    ${fault}`);
        known.add(cell.key, line);
      }
    }
    expect(bad.length, bad.slice(0, 20).join('\n')).toBe(0);
    // a third of a millisecond for each line, and there will be very many
  }, 900_000);

  it('has something to say for nearly every case', () => {
    const empty = cells.filter((c) => talk.count(c.key) === 0 && !talk.matters.get(c.matter)?.todo).map((c) => c.key);
    expect(empty.length / cells.length, empty.slice(0, 20).join('\n')).toBeLessThan(0.01);
  });

  it('knows no way to ask for something that is not there, and none twice', () => {
    const bad: string[] = [];
    const seen = new Map<string, string>();
    for (const way of talk.ways) {
      const m = talk.matters.get(way.matter);
      if (!m) bad.push(`${way.cell}: there is no such matter`);
      else if (!(way.cell in SET_QUESTIONS) && !answered(way.matter, way.facet)) bad.push(`${way.cell}: ${way.matter} has no lines for that side`);
      const plain = norm(way.text.replaceAll('<x>', 'somebody').replaceAll('<place>', 'someplace'));
      const other = seen.get(plain);
      if (other !== undefined) bad.push(`${way.cell}: "${way.text}" is there already, under ${other}`);
      seen.set(plain, way.cell);
    }
    expect(bad, bad.slice(0, 30).join('\n')).toEqual([]);
  });

  it('keeps the lines of a cell where they belong', () => {
    for (const cell of cells) expect(splitCell(cell.key)).toEqual({ matter: cell.matter, facet: cell.facet, state: cell.state });
  });
});
