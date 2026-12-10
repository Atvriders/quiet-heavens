import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWorkflow } from './workflowGuard.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, 'utf8');

describe('workflowGuard', () => {
  it('passes on the real file', () => {
    expect(checkWorkflow(read('.github/workflows/ci.yml'))).toEqual([]);
  });

  it('fails when the compose-smoke job is removed', () => {
    const text = read('.github/workflows/ci.yml').replace(/ {2}compose-smoke:[\s\S]*$/, '');
    expect(checkWorkflow(text).join()).toContain('compose-smoke');
  });

  it('fails when only amd64 is built', () => {
    const text = read('.github/workflows/ci.yml').replace('linux/amd64,linux/arm64', 'linux/amd64');
    expect(checkWorkflow(text).join()).toContain('platforms');
  });

  it('fails when npm run sweep is removed', () => {
    const text = read('.github/workflows/ci.yml').replace('      - run: npm run sweep\n', '');
    expect(checkWorkflow(text).join()).toContain('sweep');
  });

  it('fails when npm run sweep is only commented out', () => {
    const text = read('.github/workflows/ci.yml').replace('      - run: npm run sweep', '      # - run: npm run sweep');
    expect(checkWorkflow(text).join()).toContain('sweep');
  });

  it('fails when the image job does not need verify', () => {
    const text = read('.github/workflows/ci.yml').replace('    needs: verify\n', '');
    expect(checkWorkflow(text).join()).toContain('need verify');
  });

  it('fails when a env_file reference appears', () => {
    const text = read('.github/workflows/ci.yml') + '\n# env_file: .env\n';
    // commented lines are ignored by the guard, so make it a real step instead
    const real = read('.github/workflows/ci.yml').replace('      - run: npm ci', '      - run: echo env_file');
    expect(checkWorkflow(real).join()).toContain('env_file');
    expect(checkWorkflow(text).length).toBe(0);
  });
});
