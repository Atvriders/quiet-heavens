import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkDockerfile } from './dockerfileGuard.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, 'utf8');

describe('dockerfileGuard', () => {
  it('passes on the real file', () => {
    expect(checkDockerfile(read('Dockerfile'))).toEqual([]);
  });

  it('fails when USER node is commented out', () => {
    const text = read('Dockerfile').replace('\nUSER node', '\n# USER node');
    expect(checkDockerfile(text).join()).toContain('USER node');
  });

  it('fails when ENV API_KEY=x is added', () => {
    const text = read('Dockerfile').replace('ENV NODE_ENV=production', 'ENV API_KEY=x\nENV NODE_ENV=production');
    expect(checkDockerfile(text).join()).toContain('secret');
  });

  it('fails when HEALTHCHECK is removed', () => {
    const text = read('Dockerfile')
      .split('\n')
      .filter((l) => !l.startsWith('HEALTHCHECK') && !l.includes('127.0.0.1:3060/api/health'))
      .join('\n');
    expect(checkDockerfile(text).join()).toContain('HEALTHCHECK');
  });

  it('fails when the native-module check is removed', () => {
    const text = read('Dockerfile').replace(/find node_modules -name '\*\.node' \| grep -q \./, 'true');
    expect(checkDockerfile(text).join()).toContain('native-module');
  });

  it('fails when the CMD is changed', () => {
    const text = read('Dockerfile').replace('packages/server/dist/main.js"]', 'packages/server/dist/index.js"]');
    expect(checkDockerfile(text).join()).toContain('CMD');
  });

  it('fails when VOLUME is commented out', () => {
    const text = read('Dockerfile').replace('\nVOLUME ["/data"]', '\n# VOLUME ["/data"]');
    expect(checkDockerfile(text).join()).toContain('VOLUME');
  });
});
