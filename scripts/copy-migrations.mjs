// Copies non-TS assets (SQL migrations) into dist after tsc.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serverSrc = join(here, '..', 'packages', 'server', 'src');
const serverDist = join(here, '..', 'packages', 'server', 'dist');
const from = join(serverSrc, 'db', 'migrations');
const to = join(serverDist, 'db', 'migrations');
if (existsSync(from)) {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  console.log(`copied migrations -> ${to}`);
} else {
  console.error(`missing migrations dir: ${from}`);
  process.exit(1);
}
