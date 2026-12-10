import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface BuildInfo {
  version: string;
  gitSha: string;
}

let cached: BuildInfo | null = null;

/** Reads dist/build-info.json written by the server build; falls back to the root package.json. */
export function buildInfo(): BuildInfo {
  if (cached) return cached;
  try {
    const raw = readFileSync(fileURLToPath(new URL('./build-info.json', import.meta.url)), 'utf8');
    const parsed = JSON.parse(raw) as Partial<BuildInfo>;
    cached = { version: parsed.version ?? '0.0.0', gitSha: parsed.gitSha ?? 'unknown' };
    return cached;
  } catch {
    try {
      const root = JSON.parse(readFileSync(fileURLToPath(new URL('../../../package.json', import.meta.url)), 'utf8')) as {
        version?: string;
      };
      cached = { version: root.version ?? '0.0.0', gitSha: 'unknown' };
    } catch {
      cached = { version: '0.0.0', gitSha: 'unknown' };
    }
    return cached;
  }
}

export function resetBuildInfoCache(): void {
  cached = null;
}
