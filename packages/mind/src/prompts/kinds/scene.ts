import { fill, joinLines } from '../fill.js';

/** P-CONVERSE-SCENE (03-prompts.md): no persona block; every context in user. */
export const SCENE_TEMPLATE = `These people are together now: {namesList}. They talk briefly, the way they really would given who they are, what they need, and what they know. 2 to 8 lines. Each line is spoken by one of them.
They can only use words their people share; when they lack a word they point, mime, or coin one.
For each person, say what they will remember and how they feel about the others afterwards.
Answer in JSON: {SCHEMA_HINT}`;

export function sceneBlock(hint: string, names: readonly string[]): string {
  return fill(SCENE_TEMPLATE, { namesList: names.join(', '), SCHEMA_HINT: hint });
}

export function sceneSystemBlock(personas: readonly string[]): string {
  return joinLines(['Persons in this scene:', ...personas.map((p, i) => (i === 0 ? p : `---\n${p}`))]);
}
