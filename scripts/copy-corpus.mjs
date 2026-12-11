// Copies the committed Eco corpus YAML into packages/mind/dist so the image ships it.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const from = join(root, 'packages', 'mind', 'eco', 'corpus');
const to = join(root, 'packages', 'mind', 'dist', 'eco', 'corpus');
if (!existsSync(from)) {
  console.error(`missing corpus dir: ${from}`);
  process.exit(1);
}
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log(`copied eco corpus -> ${to}`);
