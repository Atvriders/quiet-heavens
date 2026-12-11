import { fill } from '../fill.js';
import type { CompilePayload } from '../payloads.js';

/** P-COMPILE (03-prompts.md); system block 1 is STABLE_COMPILER. */
export const COMPILE_TEMPLATE = `Commandment: "{text}"
Landmarks: {landmarkList}   Action kinds: {actionKinds}   Roles: {roles}
Answer in JSON: {SCHEMA_HINT}`;

/** The action kinds STABLE_COMPILER lists beyond the simulation's own. */
export const COMPILE_EXTRA_ACTIONS = ['EAT_FROM', 'HARM', 'KILL', 'WORSHIP_OTHER', 'LIE', 'WORK'] as const;

export function landmarkList(landmarks: CompilePayload['landmarks'] | undefined): string {
  if (!landmarks || landmarks.length === 0) return 'none yet';
  return landmarks.map((l) => `${l.id} (${l.name})`).join('; ');
}

export function compileBlock(
  hint: string,
  p: Partial<CompilePayload>,
  actionKinds: readonly string[],
  roles: readonly string[],
): string {
  return fill(COMPILE_TEMPLATE, {
    text: p.text,
    landmarkList: landmarkList(p.landmarks),
    actionKinds: [...actionKinds, ...COMPILE_EXTRA_ACTIONS].join(', '),
    roles: roles.length ? roles.join(', ') : 'none',
    SCHEMA_HINT: hint,
  });
}
