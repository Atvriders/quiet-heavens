/** O-GUARDS noEnvFilesGuard: no tracked .env files, and .gitignore must keep them out. */
export function checkNoEnvFiles(trackedPaths: string[], gitignore: string): string[] {
  const problems: string[] = [];
  for (const p of trackedPaths) {
    if (/(^|\/)\.env(\..*)?$/.test(p)) problems.push(`tracked env file: ${p}`);
  }
  if (!gitignore.split('\n').some((l) => l.trim() === '.env*')) problems.push('.gitignore must contain .env*');
  return problems;
}
