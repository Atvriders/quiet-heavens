/** O-GUARDS dockerfileGuard: evaluated on uncommented lines only. */
export function uncommentedLines(text: string): string[] {
  return text
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('#'))
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

export function checkDockerfile(text: string): string[] {
  const problems: string[] = [];
  const lines = uncommentedLines(text);
  const joined = lines.join('\n');

  if (!lines.includes('USER node')) problems.push('USER node is missing (or commented out)');
  if (!lines.some((l) => l.startsWith('HEALTHCHECK'))) problems.push('HEALTHCHECK is missing (or commented out)');
  if (!lines.some((l) => l.replace(/\s+/g, '') === 'VOLUME["/data"]')) problems.push('VOLUME ["/data"] is missing (or commented out)');
  if (!lines.some((l) => l === 'EXPOSE 3060')) problems.push('EXPOSE 3060 is missing (or commented out)');
  const cmd = 'CMD ["node", "--disable-warning=ExperimentalWarning", "packages/server/dist/main.js"]';
  if (!lines.includes(cmd)) problems.push('the exact CMD line is missing (or commented out)');
  if (!joined.includes("find node_modules -name '*.node'")) problems.push('the native-module check is missing (or commented out)');
  const envLines = lines.filter((l) => l.startsWith('ENV '));
  for (const l of envLines) {
    if (/KEY|SECRET|TOKEN|PASS/.test(l)) problems.push(`an ENV line looks like a secret: ${l}`);
  }
  return problems;
}
