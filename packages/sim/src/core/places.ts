/** A phrase for a place relative to a known home, with north at the top of the map. */
export function fromHome(x: number, y: number, homeX: number, homeY: number, home = 'home'): string {
  const dx = x - homeX;
  const dy = y - homeY;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) return 'near ' + home;
  const compass = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
  return compass[(Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8] + ' of ' + home;
}

/** Migrate only the two old generated memories, leaving user messages alone. */
export function legacyPlaceMemory(text: string, homeX: number, homeY: number): string {
  const old = /^You explored the country around (\d+),(\d+)\.$/.exec(text);
  if (old) return 'You explored the country ' + fromHome(Number(old[1]), Number(old[2]), homeX, homeY) + '.';
  const move = /^You left (\d+),(\d+) and made a new home at (\d+),(\d+)\.$/.exec(text);
  if (move) return 'You settled ' + fromHome(Number(move[3]), Number(move[4]), Number(move[1]), Number(move[2]), 'your old home') + '.';
  return text;
}
