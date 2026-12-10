import { accessSync, constants, mkdirSync, statSync } from 'node:fs';

/** Ensure DATA_DIR exists and is a writable directory; throws with a message naming DATA_DIR. */
export function ensureDataDir(dataDir: string): void {
  try {
    mkdirSync(dataDir, { recursive: true });
  } catch (err) {
    throw new Error(`DATA_DIR cannot be created (${dataDir}): ${(err as Error).message}`);
  }
  const st = statSync(dataDir);
  if (!st.isDirectory()) throw new Error(`DATA_DIR is not a directory: ${dataDir}`);
  try {
    accessSync(dataDir, constants.W_OK | constants.R_OK | constants.X_OK);
  } catch {
    throw new Error(`DATA_DIR is not writable: ${dataDir}`);
  }
}
