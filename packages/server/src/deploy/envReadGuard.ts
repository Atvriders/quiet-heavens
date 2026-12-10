/** O-GUARDS envReadGuard: only PORT, DATA_DIR, NODE_ENV, QH_TEST_* (tests) and QH_GIT_SHA (build script). */
const ALLOWED_EXACT = new Set(['PORT', 'DATA_DIR', 'NODE_ENV']);
const ALLOWED_PREFIX = ['QH_TEST_'];

export function checkEnvReads(files: Array<{ path: string; text: string }>): string[] {
  const problems: string[] = [];
  for (const file of files) {
    const re = /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(file.text)) !== null) {
      const name = m[1]!;
      if (ALLOWED_EXACT.has(name)) continue;
      if (ALLOWED_PREFIX.some((p) => name.startsWith(p))) continue;
      if (name === 'QH_GIT_SHA' && file.path.startsWith('scripts/')) continue;
      problems.push(`${file.path}: reads process.env.${name}`);
    }
  }
  return problems;
}
