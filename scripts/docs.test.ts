import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import YAML from 'yaml';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

const COMPOSE_SERVICES = Object.keys(
  (YAML.parse(read('docker-compose.yml')) as { services?: Record<string, unknown> }).services ?? {},
);
const CLI_SOURCE = read('packages/server/src/cli.ts');
const CLI_COMMANDS = new Set(
  [...CLI_SOURCE.matchAll(/\bcase\s+'([a-z][a-z0-9-]*)'\s*:/g)].map((m) => m[1]).filter(Boolean),
);
// The server build emits packages/server/dist/cli.js from packages/server/src/cli.ts.
const CLI_DIST_REL = 'packages/server/dist/cli.js';

const COMPOSE_COMMANDS = new Set([
  'up',
  'down',
  'pull',
  'push',
  'logs',
  'exec',
  'run',
  'ps',
  'restart',
  'stop',
  'start',
  'build',
  'config',
  'create',
  'rm',
  'images',
  'top',
  'version',
  'cp',
]);

function splitShellTail(text: string): string[] {
  return text
    .split(/&&|\|\||[|;]|#|`/)[0]!
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function validateComposeCommand(rest: string): void {
  const tokens = splitShellTail(rest);
  if (tokens.length === 0) throw new Error('docker compose has no subcommand');
  let i = 0;
  // Skip compose-level options and their values.
  while (i < tokens.length && tokens[i]!.startsWith('-')) {
    const opt = tokens[i]!;
    i++;
    if (['-f', '--file', '-p', '--project-name', '--project-directory', '--env-file'].includes(opt)) {
      i++;
    } else if (opt === '--profile') {
      i++;
    }
  }
  const sub = tokens[i];
  if (!sub || !COMPOSE_COMMANDS.has(sub)) {
    throw new Error(`unknown docker compose subcommand: ${sub ?? '(missing)'}`);
  }
  i++;
  const operands: string[] = [];
  for (; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.startsWith('-')) {
      if (['-f', '--file', '-p', '--project-name', '--project-directory', '--env-file'].includes(t)) i++;
      continue;
    }
    operands.push(t);
  }
  if (sub === 'logs' || sub === 'exec' || sub === 'run') {
    const service = operands[0];
    if (!service) throw new Error(`docker compose ${sub} requires a service name`);
    if (!COMPOSE_SERVICES.includes(service)) {
      throw new Error(`docker compose ${sub} names unknown service: ${service}`);
    }
  } else if (operands.length > 0) {
    // Any explicit service operand must be a real compose service.
    const service = operands[0]!;
    if (!COMPOSE_SERVICES.includes(service)) {
      throw new Error(`docker compose ${sub} names unknown service: ${service}`);
    }
  }
}

function validateCliCommand(rest: string): void {
  const tokens = splitShellTail(rest);
  if (tokens.length === 0) throw new Error('cli command is missing a subcommand');
  const sub = tokens[0]!;
  if (!CLI_COMMANDS.has(sub)) throw new Error(`unknown cli subcommand: ${sub}`);
  if (sub === 'export-world' && tokens.length < 3) {
    throw new Error('cli export-world requires <id> <file>');
  }
  if ((sub === 'reset-access' || sub === 'list-worlds') && tokens.length > 1) {
    throw new Error(`cli ${sub} takes no arguments`);
  }
}

function checkDocsCommands(text: string, label: string): { compose: number; cli: number } {
  let compose = 0;
  let cli = 0;
  for (const match of text.matchAll(/\bdocker\s+compose\b([^\n`]*)/g)) {
    compose++;
    try {
      validateComposeCommand(match[1] ?? '');
    } catch (err) {
      throw new Error(`${label}: ${String((err as Error).message)} in: docker compose${match[1] ?? ''}`);
    }
  }
  for (const match of text.matchAll(/node\s+packages\/server\/dist\/cli\.js([^\n`]*)/g)) {
    cli++;
    try {
      validateCliCommand(match[1] ?? '');
    } catch (err) {
      throw new Error(`${label}: ${String((err as Error).message)} in: node ${CLI_DIST_REL}${match[1] ?? ''}`);
    }
  }
  return { compose, cli };
}

function hasPngMetadataChunk(png: Buffer): string[] {
  const bad: string[] = [];
  let pos = 8;
  while (pos + 8 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString('ascii', pos + 4, pos + 8);
    if (['eXIf', 'tEXt', 'iTXt', 'zTXt'].includes(type)) bad.push(type);
    pos += 12 + len;
    if (pos > png.length) break;
  }
  return bad;
}

describe('release documentation', () => {
  test('README commands match reality', () => {
    expect(COMPOSE_SERVICES).toContain('quiet-heavens');
    expect(existsSync(path.join(ROOT, 'packages/server/src/cli.ts'))).toBe(true);
    expect(existsSync(path.join(ROOT, 'scripts/dev/screenshots.mjs'))).toBe(true);
    expect(CLI_COMMANDS.size).toBeGreaterThanOrEqual(3);
    for (const cmd of ['reset-access', 'list-worlds', 'export-world']) {
      expect(CLI_COMMANDS.has(cmd)).toBe(true);
    }

    const readme = read('README.md');
    const operations = read('docs/OPERATIONS.md');
    const r = checkDocsCommands(readme, 'README.md');
    const o = checkDocsCommands(operations, 'docs/OPERATIONS.md');
    expect(r.compose).toBeGreaterThan(0);
    expect(r.cli).toBe(0);
    expect(o.compose).toBeGreaterThan(0);
    expect(o.cli).toBeGreaterThan(0);

    // The guard must actually reject unknown services and CLI subcommands.
    expect(() => validateComposeCommand(' logs quiet-heaven')).toThrow(/unknown service/);
    expect(() => validateComposeCommand(' frobnicate')).toThrow(/unknown docker compose subcommand/);
    expect(() => validateCliCommand(' explode')).toThrow(/unknown cli subcommand/);
    expect(() => validateCliCommand(' export-world only-id')).toThrow(/requires/);

    // Screenshots referenced by the docs exist and carry no EXIF/text metadata.
    const imgDir = path.join(ROOT, 'docs/img');
    expect(existsSync(imgDir)).toBe(true);
    const images = readdirSync(imgDir).filter((f) => f.endsWith('.png'));
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      const png = readFileSync(path.join(imgDir, image));
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(hasPngMetadataChunk(png), image).toEqual([]);
    }
  });
});
