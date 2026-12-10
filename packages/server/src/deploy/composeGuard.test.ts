import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkCompose } from './composeGuard.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, 'utf8');

describe('composeGuard', () => {
  it('passes on the real file', () => {
    expect(checkCompose(read('docker-compose.yml'))).toEqual([]);
  });

  it('fails when env_file: .env is added', () => {
    const text = read('docker-compose.yml').replace('    init: true', '    init: true\n    env_file: .env');
    expect(checkCompose(text).length).toBeGreaterThan(0);
  });

  it('fails when an environment block is added', () => {
    const text = read('docker-compose.yml').replace('    init: true', '    init: true\n    environment:\n      A: b');
    expect(checkCompose(text).join()).toContain('environment');
  });

  it('fails when the image uses ${TAG}', () => {
    const text = read('docker-compose.yml').replace('quiet-heavens:latest', 'quiet-heavens:${TAG}');
    expect(checkCompose(text).length).toBeGreaterThan(0);
  });

  it('fails when the env_file line is only commented out', () => {
    const text = read('docker-compose.yml').replace('    init: true', '    init: true\n    # env_file: .env');
    expect(checkCompose(text).length).toBeGreaterThan(0);
  });

  it('fails when the port mapping changes', () => {
    const text = read('docker-compose.yml').replace('"3060:3060"', '"3061:3061"');
    expect(checkCompose(text).join()).toContain('ports');
  });

  it('fails when a second service appears', () => {
    const text = read('docker-compose.yml').replace(
      'volumes:\n  quiet-heavens-data:',
      '  extra:\n    image: busybox\n\nvolumes:\n  quiet-heavens-data:',
    );
    expect(checkCompose(text).join()).toContain('exactly one service');
  });

  it('fails when the volume is not pinned by name', () => {
    const text = read('docker-compose.yml').replace('    name: quiet-heavens-data\n', '');
    expect(checkCompose(text).join()).toContain('quiet-heavens-data');
  });
});
