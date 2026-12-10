import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = ['const x = Math.random();', 'Date.now();', 'performance.now();', "import fs from 'node:fs';"].join(
  '\n',
);

async function lint(text: string, filePath: string) {
  const eslint = new ESLint({ cwd: root, warnIgnored: false });
  const results = await eslint.lintText(text, { filePath });
  return results[0]!.messages.filter((m) => m.severity === 2);
}

describe('lint self-test', () => {
  it('sim determinism rule fires', async () => {
    const messages = await lint(fixture, 'packages/sim/src/fixture.ts');
    expect(messages.length).toBeGreaterThanOrEqual(4);
    const ruleIds = messages.map((m) => m.ruleId ?? '');
    expect(ruleIds.some((r) => r === 'no-restricted-properties')).toBe(true);
    expect(ruleIds.some((r) => r === 'no-restricted-globals' || r === 'no-restricted-imports')).toBe(true);
  });

  it('the same text outside packages/sim gives 0 determinism errors', async () => {
    const messages = await lint(fixture, 'packages/server/src/fixture.ts');
    const determinism = messages.filter((m) =>
      ['no-restricted-globals', 'no-restricted-properties', 'no-restricted-imports'].includes(m.ruleId ?? ''),
    );
    expect(determinism).toEqual([]);
  });
});
