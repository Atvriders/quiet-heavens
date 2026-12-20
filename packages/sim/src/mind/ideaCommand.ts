import type { ActionKind } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human, TargetRef } from '../humans/model.js';

/**
 * C-HERALD: read a Herald idea as a command, the same plain way a Creator
 * command names an action. Returns the action (and a landmark target when one
 * is named) or null when the idea names no action a person can do.
 */
const RULES: Array<[ActionKind, RegExp]> = [
  ['MAKE_FIRE', /\b(make|light|kindle|start|build)\b[^.]*\bfire\b/],
  ['TEND_FIRE', /\b(tend|feed|stoke|keep)\b[^.]*\bfire\b/],
  ['GATHER_WOOD', /\b(gather|collect|fetch|cut|chop|bring|get)\b[^.]*\b(wood|timber|logs?|branches?)\b/],
  ['GATHER_STONE', /\b(gather|collect|fetch|bring|get|quarry)\b[^.]*\b(stone|stones|rock|rocks?)\b/],
  ['GATHER_REEDS', /\b(gather|collect|fetch|cut|bring|get)\b[^.]*\b(reeds?|rushes)\b/],
  ['GATHER_CLAY', /\b(gather|collect|fetch|dig|bring|get)\b[^.]*\b(clay|mud)\b/],
  ['SIT_BY_WATER', /\bsit\b[^.]*\b(water|river|lake|spring)\b/],
  ['OBSERVE_SKY', /\b(observe|watch|study)\b[^.]*\b(sky|stars?|moon|sun)\b/],
  ['THROW_STONE', /\bthrow\b[^.]*\bstone\b/],
  ['JOIN_MOB', /\bjoin\b[^.]*\bmob\b/],
  ['MARK_DOOR', /\bmark\b[^.]*\bdoor\b/],
  ['TELL_STORY', /\btell\b[^.]*\b(story|tale)\b/],
  ['BUILD', /\b(build|raise|construct|put up|erect)\b[^.]*\b(hut|shelter|house|granary|pen|shrine|temple|tomb|idol|stele|ship|boat|raft|tablet|well)\b/],
  ['BUILD', /\b(build|raise|construct|put up|erect)\b/],
  ['REPAIR', /\b(repair|fix|mend|patch)\b/],
  ['HARVEST', /\b(harvest|reap)\b/],
  ['PLANT', /\b(plant|sow|seed)\b/],
  ['TEND', /\b(tend|weed|water)\b[^.]*\b(crops?|field|farm|garden|plants?)\b/],
  ['HUNT', /\b(hunt|track|stalk)\b/],
  ['FISH', /\b(fish|net)\b/],
  ['FORAGE', /\b(forage|gather|collect)\b/],
  ['COOK', /\b(cook|roast|boil|bake)\b/],
  ['CARVE', /\b(carve|chisel)\b/],
  ['CHECK_COPY', /\b(check|compare)\b[^.]*\b(copy|tablet)\b/],
  ['COPY', /\b(copy|write down)\b/],
  ['WRITE', /\b(write|inscribe)\b/],
  ['READ', /\b(read)\b/],
  ['DIG', /\b(dig|excavate)\b/],
  ['PREACH', /\b(preach|proclaim)\b/],
  ['PROPHESY', /\b(prophesy|foretell)\b/],
  ['WORSHIP', /\bworship\b/],
  ['PRAY', /\b(pray|prayer|kneel)\b/],
  ['OFFER', /\b(offer|sacrifice)\b/],
  ['TEACH', /\b(teach|train)\b/],
  ['TALK', /\b(talk|speak|greet|meet)\b/],
  ['EXPLORE', /\b(explore|scout|search)\b/],
  ['INSPECT', /\b(inspect|examine|look closely)\b/],
  ['BREAK', /\b(break|smash|shatter)\b/],
  ['MOVE', /\b(go|walk|travel|move|return|head|journey)\b/],
  ['FLEE', /\b(flee|run away|escape)\b/],
  ['MIGRATE', /\b(migrate|depart)\b/],
  ['CLIMB', /\bclimb\b/],
  ['CROSS', /\b(cross|ford)\b/],
  ['ARGUE', /\b(argue|quarrel)\b/],
  ['FIGHT', /\b(fight|strike)\b/],
  ['DEFEND', /\bdefend|protect\b/],
  ['INCITE', /\bincite|rouse\b/],
  ['BURN', /\bburn\b/],
  ['PLAY', /\bplay\b/],
  ['CARE', /\bcare\b/],
  ['COURT', /\b(court|woo)\b/],
  ['BOND', /\b(bond|marry)\b/],
  ['MOURN', /\bmourn\b/],
  ['BURY', /\bbury\b/],
  ['HERD', /\bherd\b/],
  ['EAT', /\b(eat|taste)\b/],
  ['DRINK', /\bdrink\b/],
  ['SLEEP', /\b(sleep|lie down)\b/],
  ['REST', /\b(rest)\b/],
  ['SIT', /\bsit\b/],
  ['WARM', /\bwarm\b/],
  ['CRAFT', /\b(craft|weave|pottery|make)\b/],
];

function landmarkTarget(
  state: WorldState,
  lower: string,
): TargetRef | null {
  for (const l of state.map?.landmarks ?? []) {
    const words = l.displayName
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w !== 'the' && w.length > 3);
    if (words.some((w) => lower.includes(w))) return { kind: 'landmark', id: l.id };
    if (l.id.split('_').some((w) => w.length > 3 && lower.includes(w))) {
      return { kind: 'landmark', id: l.id };
    }
  }
  return null;
}

export function parseIdeaCommand(
  state: WorldState,
  _h: Human,
  text: string,
): { action: ActionKind; target: TargetRef | null } | null {
  const lower = ` ${text
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
  if (lower.trim().length === 0) return null;
  for (const [action, re] of RULES) {
    if (re.test(lower)) return { action, target: landmarkTarget(state, lower) };
  }
  return null;
}
