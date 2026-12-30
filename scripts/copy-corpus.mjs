// Copies the committed Eco corpus YAML into packages/mind/dist so the image ships it.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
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
// C-ECO-R3 §1 "Building": cpSync never removes stale files, so clear the
// destination first (a deleted corpus file must not still ship).
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log(`copied eco corpus -> ${to}`);
cpSync(join(root, 'packages', 'mind', 'eco', 'nlu'), join(root, 'packages', 'mind', 'dist', 'eco', 'nlu'), { recursive: true });
// r7 C-MATTERS: the texts lie beside the compiled code of eco/talk, so only they are cleared.
const talk = join(root, 'packages', 'mind', 'dist', 'eco', 'talk');
for (const sub of ['ways', 'lines']) rmSync(join(talk, sub), { recursive: true, force: true });
cpSync(join(root, 'packages', 'mind', 'eco', 'talk'), talk, { recursive: true });
