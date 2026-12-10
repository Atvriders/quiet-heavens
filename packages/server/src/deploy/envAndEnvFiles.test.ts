import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkEnvReads } from './envReadGuard.js';
import { checkNoEnvFiles } from './noEnvFilesGuard.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, 'utf8');

function productionSources(): Array<{ path: string; text: string }> {
  const files = execFileSync('git', ['ls-files', 'packages'], { cwd: root }).toString('utf8').split('\n').filter(Boolean);
  return files
    .filter((p) => /\/src\/.*\.ts$/.test(p) && !p.endsWith('.test.ts'))
    .map((p) => ({ path: p, text: read(p) }));
}

describe('envReadGuard', () => {
  it('passes on every production source file', () => {
    expect(checkEnvReads(productionSources())).toEqual([]);
  });

  it('fails on a planted offender: process.env.ANTHROPIC_API_KEY in a server file', () => {
    const problems = checkEnvReads([
      { path: 'packages/server/src/leak.ts', text: 'export const key = process.env.ANTHROPIC_API_KEY;' },
    ]);
    expect(problems.length).toBe(1);
    expect(problems[0]).toContain('ANTHROPIC_API_KEY');
  });

  it('allows PORT, DATA_DIR, NODE_ENV and QH_TEST_*', () => {
    expect(
      checkEnvReads([
        {
          path: 'packages/server/src/ok.ts',
          text: 'process.env.PORT; process.env.DATA_DIR; process.env.NODE_ENV; process.env.QH_TEST_DATA_DIR;',
        },
      ]),
    ).toEqual([]);
  });

  it('allows QH_GIT_SHA only in scripts/', () => {
    expect(checkEnvReads([{ path: 'scripts/x.mjs', text: 'process.env.QH_GIT_SHA' }])).toEqual([]);
    expect(checkEnvReads([{ path: 'packages/server/src/x.ts', text: 'process.env.QH_GIT_SHA' }]).length).toBe(1);
  });
});

describe('noEnvFilesGuard', () => {
  it('passes on the real repository', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: root }).toString('utf8').split('\n').filter(Boolean);
    expect(checkNoEnvFiles(tracked, read('.gitignore'))).toEqual([]);
  });

  it('fails on a tracked .env.example', () => {
    const problems = checkNoEnvFiles(['.env.example', 'README.md'], read('.gitignore'));
    expect(problems.length).toBe(1);
    expect(problems[0]).toContain('.env.example');
  });

  it('fails when .gitignore stops ignoring .env files', () => {
    const problems = checkNoEnvFiles([], read('.gitignore').replace('.env*\n', ''));
    expect(problems.join()).toContain('.env*');
  });
});
