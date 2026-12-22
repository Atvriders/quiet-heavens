// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-22). Copy it into the repo byte-for-byte.
// Up to v1.2.0 the public design documents were two rounds behind the code: comments named rules that nobody could look up.
// The version number is written in nine files. These checks keep both together, for this release and the next ones.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
const RULE = /\bC-[A-Z][A-Z0-9]+(?:-R[0-9]+)?\b/g;

/** Every source file below a folder, without what is installed or built. */
function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return ['node_modules', 'dist'].includes(entry.name) ? [] : sources(file);
    return /\.(ts|tsx|mts|mjs|css)$/.test(entry.name) ? [file] : [];
  });
}

interface Manifest {
  version: string;
  dependencies?: Record<string, string>;
}
const ownVersions = (m: Manifest): string[] => [m.version, ...Object.entries(m.dependencies ?? {}).filter(([name]) => name.startsWith('@qh/')).map(([, v]) => v)];

describe('the public documents keep up with the code', () => {
  test('every rule that the code names is in docs/design/02-contracts.md', () => {
    const headings = read('docs/design/02-contracts.md').match(/^## .*$/gm) ?? [];
    const rules = new Set(headings.flatMap((heading) => heading.match(RULE) ?? []));
    expect(rules.size).toBeGreaterThan(40);
    const missing = new Map<string, string>();
    for (const file of ['packages', 'scripts', 'e2e'].flatMap(sources)) {
      for (const name of read(file).match(RULE) ?? []) if (!rules.has(name) && !missing.has(name)) missing.set(name, file);
    }
    expect([...missing].map(([name, file]) => `${name} (${file})`)).toEqual([]);
  });

  test('one version number everywhere, and a changelog entry for it', () => {
    const { version } = JSON.parse(read('package.json')) as Manifest;
    const folders = readdirSync(path.join(ROOT, 'packages')).map((name) => `packages/${name}`);
    const lock = JSON.parse(read('package-lock.json')) as Manifest & { packages: Record<string, Manifest> };
    const found = {
      packages: folders.flatMap((dir) => ownVersions(JSON.parse(read(`${dir}/package.json`)) as Manifest)),
      lockfile: [lock.version, ...['', ...folders].flatMap((dir) => ownVersions(lock.packages[dir]!))],
      changelog: read('CHANGELOG.md').match(/^## (\S+)/m)?.[1],
      readme: read('README.md').match(/^## What's new in (\d+\.\d+)/m)?.[1],
    };
    expect(found.packages.filter((v) => v !== version)).toEqual([]);
    expect(found.lockfile.filter((v) => v !== version)).toEqual([]);
    expect(found.changelog).toBe(version);
    expect(found.readme).toBe(version.split('.').slice(0, 2).join('.'));
  });
});
