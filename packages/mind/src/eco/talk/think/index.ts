import type { Facet } from '@qh/contracts';
import type { Thought, Understood } from '../types.js';
import { say, type Answerer, type Knowing } from './core.js';
import { DAY, SELF, WORK } from './own.js';
import { EVENT, PERSON, VILLAGE } from './others.js';
import { BIG, PLAY, VOICE, WORLD } from './world.js';
import { ACT, ASK, CLAIM, TURN, YOU } from './speech.js';
import { DEAL } from './deal.js';
import { ADVICE_TURN } from './advice.js';
import { MISHEARD } from './misheard.js';

/** Who answers what: by the whole name of the matter first ("self.mood"), then by its first part ("world"). */
export const ANSWERERS: Readonly<Record<string, Answerer>> = { ...SELF, ...DAY, ...WORK, ...PERSON, ...VILLAGE, ...EVENT, ...WORLD, ...VOICE, ...BIG, ...PLAY, ...ACT, ...YOU, ...CLAIM, ...ASK, ...DEAL, ...ADVICE_TURN, ...TURN, ...MISHEARD };
const answererOf = (matter: string): Answerer | null => ANSWERERS[matter] ?? ANSWERERS[matter.split('.')[0]!] ?? null;

/** When a matter has nothing for the side that was asked for, a side that still answers the question. */
const NEXT_BEST: Partial<Record<Facet, readonly Facet[]>> = { is: ['feel', 'what'], much: ['what'], more: ['what'], how: ['what'], who: [], where: [], when: [], feel: ['is', 'what'], why: [], next: [], if: ['next', 'feel', 'is'], what: ['is', 'feel'] };

/** ... and where another matter knows more about it: "Where would you go?" is about what lies behind the sea. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  'self.gone/where': 'world.horizon/what', 'self.dream/next': 'self.wish/next', 'self.mood/is': 'self.mood/why', 'self.happy/how': 'self.happy/why',
  'self.happy/feel': 'self.happy/is', 'self.wish/how': 'self.wish/next', 'self.fear/how': 'self.fear/next', 'self.fear/feel': 'self.fear/why', 'self.future/next': 'self.future/what', 'self.age/how': 'self.age/feel', 'big.death/where': 'big.death/what',
  'village.life/where': 'village.begin/where', 'village.food/how': 'work.forage/how', 'village.houses/feel': 'self.home/feel', 'self.childhood/where': 'self.begin/what', 'self.childhood/when': 'self.age/when', 'voice.power/how': 'voice.power/what',
};

/** What the voice says or asks for is nothing to have a view about: "Hello" is greeted back, whatever side of it was meant. */
const SPOKEN = new Set(['act', 'you', 'claim', 'ask', 'turn']);

export const cellOf = (t: Pick<Thought, 'matter' | 'facet' | 'state'>): string => `${t.matter}/${t.facet}/${t.state}`;

/** Every honest answer for which there are written lines, the best first. Never empty as long as `any` and `lost` have lines. */
export function think(u: Understood, k: Knowing): Thought[] {
  const m = k.data.matters.get(u.matter);
  const own = answererOf(u.matter);
  const out: Thought[] = [];
  if (m && !m.todo) {
    const spoken = SPOKEN.has(u.matter.split('.')[0]!);
    for (const facet of [u.facet, ...(NEXT_BEST[u.facet] ?? []), ...(spoken ? ['what' as const] : [])]) {
      const at = { ...u, facet };
      out.push(...(own ? own(at, k) : []), say(at));
    }
    const [matter, facet] = ELSEWHERE[`${u.matter}/${u.facet}`]?.split('/') ?? [];
    if (matter && facet) { const at = { ...u, matter, facet: facet as Facet }; out.push(...(answererOf(matter)?.(at, k) ?? []), say(at)); }
    if (!spoken && !['lost', 'any'].includes(u.matter)) out.push({ matter: 'any', facet: u.facet, state: 'any', slots: { subject: m.title }, who: u.who });
  }
  const again = k.talk.state?.matter === 'lost' ? [{ matter: 'lost', facet: 'what', state: 'again', slots: {} } as Thought] : [];
  const seen = new Set<string>();
  return [...out, ...again, { matter: 'lost', facet: 'what', state: 'any', slots: {} } as Thought].filter((t) => {
    const key = cellOf(t);
    if (seen.has(key)) return false;
    const has = [k.data.cells.get(key) ?? null, k.data.shared(key)].some((cell) => cell !== null && k.data.count(cell.key) > 0 && cell.slots.every((s) => t.slots[s]));
    if (has) seen.add(key);
    return has;
  });
}
export type { Knowing } from './core.js';
