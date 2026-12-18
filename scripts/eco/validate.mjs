// Validates the committed Eco corpus. Needs a build first (npm run build).
import { loadCorpus } from '../../packages/mind/dist/eco/corpus.js';
import { validateCorpus } from '../../packages/mind/dist/eco/validateCorpus.js';

const corpus = loadCorpus();
const result = validateCorpus(corpus.fragments, corpus.grammar, { phase: 'full' });
console.log(JSON.stringify(result.counts));
if (!result.ok) {
  for (const problem of result.problems) console.error(problem);
  process.exit(1);
}
console.log(`eco corpus ok: ${corpus.fragments.length} fragments, ${Object.keys(corpus.grammar).length} grammar rules`);
