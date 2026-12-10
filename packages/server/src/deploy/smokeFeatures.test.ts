import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FEATURES } from '../features.js';
import { missingFeatures, parseSmokeFeatures } from './smokeFeatures.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

describe('smoke features', () => {
  it('every server feature is listed for the smoke', () => {
    const listed = parseSmokeFeatures(readFileSync(`${root}ci/smoke-features.txt`, 'utf8'));
    expect(missingFeatures(FEATURES, listed)).toEqual([]);
  });

  it('planted offender: a feature the file does not list is reported', () => {
    const listed = parseSmokeFeatures('setup\n');
    expect(missingFeatures(['setup', 'worlds'], listed)).toEqual(['worlds']);
  });

  it('parsing ignores blanks and comments', () => {
    expect(parseSmokeFeatures('# comment\nsetup\n\nworlds\n')).toEqual(['setup', 'worlds']);
  });
});
