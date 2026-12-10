import { parse } from 'yaml';

/** O-GUARDS composeGuard: the compose file can only deploy the way the ops contract says. */
export function checkCompose(text: string): string[] {
  const problems: string[] = [];
  // Raw text, comments included: a commented-out key still counts as present.
  if (/\benv_file\b/.test(text)) problems.push('env_file appears in the compose file');
  if (text.includes('environment')) problems.push('an environment block or word appears in the compose file');
  if (/\$\{/.test(text)) problems.push('compose interpolation ${...} appears in the compose file');

  let doc: any;
  try {
    doc = parse(text);
  } catch (err) {
    return [...problems, `compose file does not parse: ${(err as Error).message}`];
  }
  const services = doc?.services ?? {};
  const names = Object.keys(services);
  if (names.length !== 1 || names[0] !== 'quiet-heavens') {
    problems.push(`exactly one service named quiet-heavens is required (found: ${names.join(', ') || 'none'})`);
  }
  const svc = services['quiet-heavens'] ?? {};
  if (svc.image !== 'ghcr.io/atvriders/quiet-heavens:latest') problems.push('image must be ghcr.io/atvriders/quiet-heavens:latest');
  if (svc.pull_policy !== 'always') problems.push('pull_policy must be always');
  if (svc.init !== true) problems.push('init must be true');
  if (svc.restart !== 'unless-stopped') problems.push('restart must be unless-stopped');
  if (svc.environment !== undefined) problems.push('service.environment must not exist');
  if (svc.env_file !== undefined) problems.push('service.env_file must not exist');
  const ports = svc.ports ?? [];
  if (ports.length !== 1 || String(ports[0]) !== '3060:3060') problems.push(`ports must be ["3060:3060"] (found ${JSON.stringify(ports)})`);
  const vols = svc.volumes ?? [];
  if (vols.length !== 1 || String(vols[0]) !== 'quiet-heavens-data:/data') {
    problems.push(`volumes must be ["quiet-heavens-data:/data"] (found ${JSON.stringify(vols)})`);
  }
  const declared = doc?.volumes?.['quiet-heavens-data'];
  if (!declared || declared.name !== 'quiet-heavens-data') {
    problems.push('the volume quiet-heavens-data must be declared with name: quiet-heavens-data');
  }
  return problems;
}
