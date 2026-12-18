import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('P9.2 quality.mjs --dump-lines', () => {
  test('writes provenance records for every required kind', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qh-quality-dump-'));
    const linesFile = path.join(dir, 'lines.jsonl');
    const mdFile = path.join(dir, 'quality.md');
    try {
      const res = spawnSync(
        process.execPath,
        ['scripts/eco/quality.mjs', '--dump-lines', linesFile, '--markdown', mdFile, '--skip-pacing'],
        { cwd: ROOT, encoding: 'utf8', timeout: 180_000 },
      );
      expect(existsSync(linesFile), `no dump written\n${res.stdout?.slice(-400)}\n${res.stderr?.slice(-400)}`).toBe(true);
      const records = readFileSync(linesFile, 'utf8')
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line) as { kind: string; text: string; parts?: unknown[] });
      const kinds = new Set(records.map((r) => r.kind));
      for (const kind of ['CONVERSE_SCENE', 'REPLY', 'PLAN', 'MURMUR_PLAN']) {
        expect(kinds.has(kind), `no ${kind} records in dump`).toBe(true);
      }
      for (const record of records) {
        expect(Array.isArray(record.parts) && record.parts.length > 0, `missing parts for ${record.kind}: ${record.text}`).toBe(true);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
