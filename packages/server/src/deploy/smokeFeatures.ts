export function parseSmokeFeatures(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
}

/** Features the server reports that the smoke file does not list (each is an untested capability). */
export function missingFeatures(serverFeatures: string[], listed: string[]): string[] {
  return serverFeatures.filter((f) => !listed.includes(f));
}
