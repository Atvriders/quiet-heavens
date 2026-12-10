import { uncommentedLines } from './dockerfileGuard.js';

/** O-GUARDS workflowGuard: jobs, platforms, tags, sweep, no .env — on uncommented lines only. */
export function checkWorkflow(text: string): string[] {
  const problems: string[] = [];
  const lines = uncommentedLines(text);
  const joined = lines.join('\n');

  const jobs = ['verify:', 'image:', 'compose-smoke:'];
  for (const job of jobs) if (!lines.includes(job)) problems.push(`job ${job.slice(0, -1)} is missing`);
  // Order and needs chain.
  const idx = jobs.map((j) => lines.indexOf(j));
  if (idx.some((i) => i < 0) === false && !(idx[0]! < idx[1]! && idx[1]! < idx[2]!)) {
    problems.push('jobs must appear in the order verify → image → compose-smoke');
  }
  if (!joined.includes('needs: verify')) problems.push('the image job must need verify');
  if (!joined.includes('needs: image')) problems.push('the compose-smoke job must need image');
  if (!lines.some((l) => l === 'platforms: linux/amd64,linux/arm64')) problems.push('platforms must build linux/amd64 and linux/arm64');
  for (const tag of ['type=raw,value=latest', 'type=sha,format=long', 'type=semver,pattern={{version}}']) {
    if (!joined.includes(tag)) problems.push(`the tag rule ${tag} is missing`);
  }
  if (!lines.some((l) => l.includes('npm run sweep'))) problems.push('npm run sweep is missing from verify');
  for (const l of lines) {
    if (/(^|\/|['"\s])\.env(\s|$|['"])/.test(l)) problems.push(`a .env reference appears in the workflow: ${l}`);
    if (l.includes('env_file')) problems.push('env_file appears in the workflow');
  }
  return problems;
}
