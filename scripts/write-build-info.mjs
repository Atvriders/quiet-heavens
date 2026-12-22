// Writes packages/server/dist/build-info.json after tsc (design/04-ops.md, build info).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const out = join(root, 'packages', 'server', 'dist', 'build-info.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  JSON.stringify({ version: rootPkg.version, gitSha: process.env.QH_GIT_SHA ?? 'unknown' }, null, 2) + '\n',
);
