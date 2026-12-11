import type { Discovery, PersonContext, Role } from '@qh/contracts';
import { fill } from './fill.js';

/** The plain words P-PERSONA uses for discoveries ("making fire, building huts"). */
export const DISCOVERY_WORDS: Record<Discovery, string> = {
  FIRE: 'making fire',
  SHELTER: 'building shelters',
  COOKING: 'cooking food',
  STONE_TOOLS: 'working stone',
  SPEAR: 'making spears',
  FISHING: 'fishing',
  BASKETRY: 'weaving baskets',
  FARMING: 'growing grain',
  HUT: 'building huts',
  POTTERY: 'shaping clay pots',
  DOMESTICATION: 'keeping animals',
  CARVING: 'carving figures',
  RAFT: 'making rafts',
  COUNTING: 'counting marks',
  MEDICINE: 'healing with herbs',
  ASTRONOMY: 'reading the stars',
  WRITING: 'writing marks',
  WEAVING: 'weaving cloth',
  MASONRY: 'cutting stone',
  TOMBS: 'building tombs for the dead',
};

export const PERSONA_TEMPLATE = `You are {name}. {sexWord}, {ageYears} years old ({stage}), of {peopleName}.
Your temperament: {traitsText}.
Your life until now: {lifeSummary}
What you know how to do: {knowledgeText}. Your roles: {rolesText}.
Words your people share (concept=word): {sharedWordsText}`;

export function sexWord(sex: PersonContext['sex']): string {
  return sex === 'F' ? 'A woman' : 'A man';
}

export function knowledgeText(knowledge: readonly Discovery[]): string {
  if (knowledge.length === 0) return 'nothing taught yet';
  return knowledge.map((d) => DISCOVERY_WORDS[d]).join(', ');
}

export function rolesText(roles: readonly Role[]): string {
  return roles.length ? roles.join(', ') : 'none';
}

export function sharedWordsText(words: ReadonlyArray<{ concept: string; word: string }>): string {
  return words.length ? words.map((w) => `${w.concept}=${w.word}`).join(', ') : 'none yet';
}

/** P-PERSONA for one person. The person's name appears nowhere else but here. */
export function renderPersona(p: PersonContext): string {
  return fill(PERSONA_TEMPLATE, {
    name: p.name,
    sexWord: sexWord(p.sex),
    ageYears: Math.max(0, Math.floor(p.ageYears)),
    stage: p.stage,
    peopleName: p.peopleName,
    traitsText: p.traitsText,
    lifeSummary: p.lifeSummary.trim() || 'unknown',
    knowledgeText: knowledgeText(p.knowledge),
    rolesText: rolesText(p.roles),
    sharedWordsText: sharedWordsText(p.sharedWords),
  });
}
