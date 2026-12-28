import { TICKS_PER_DAY, WATER_DEATHS, type BurnedStructureView, type DeathCause } from '@qh/contracts';
import { calendarAt, type FloodPhase, type FloodView, type WarnedView } from '@qh/contracts';
function until(tick: number, now: number) {
  const days = calendarAt(tick).dayIndex - calendarAt(now).dayIndex;
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days';
}
export const coming = (tick: number, now: number) => 'The great water comes ' + until(tick, now) + '.';
export function phaseText(phase: Exclude<FloodPhase, 'waiting'>, tick: number, now: number) {
  return (
    { rising: 'Rising · highest ', high: 'High · falls ', falling: 'Falling · gone ' }[phase] +
    until(tick, now)
  );
}
export function knowledge(warned: number, total: number) {
  return warned === 0
    ? 'Nobody knows.'
    : warned + ' of ' + total + (total === 1 ? ' person' : ' people') + (warned === 1 ? ' knows.' : ' know.');
}
export type Where = keyof FloodView['counts'];
const labels = { aboard: 'aboard', inside: 'inside', high: 'on high ground', home: 'at home', lost: 'lost' };
export const countText = (counts: FloodView['counts']) =>
  (Object.keys(labels) as Where[])
    .filter((key) => counts[key] || key === 'lost')
    .map((key) => [key, counts[key] + ' ' + labels[key]] as const);
/** `risen`: the water has come. What they had decided is past, and not always what they then did. */
export function warning(w: WarnedView, from?: string, risen = false) {
  const origin = {
    voice: 'you',
    dream: 'a dream',
    idea: 'an idea',
    person: from || 'another person',
    sight: '',
  };
  const source =
    w.by === 'sight' ? 'Has seen the great water' : 'Knows of the great water from ' + origin[w.by];
  const belief = w.sure < 0.35 ? 'doubts it' : w.sure < 0.7 ? 'thinks it may be true' : 'is sure of it';
  const decision = w.choice
    ? {
        build_ship: ['helps to build the ship', 'had decided to help with the ship'],
        build_house: ['helps to build the high house', 'had decided to help with the high house'],
        carry_up: ['carries food up', 'had decided to carry food up'],
        stay: ['stays and does nothing', 'had decided to stay'],
      }[w.choice][risen ? 1 : 0]
    : 'has not decided';
  return source + ', ' + belief + ' and ' + decision + '.';
}
export function safety(kind: string | undefined, shielded = false) {
  return [
    kind === 'ship' ? 'Aboard the great ship.' : kind === 'high_house' ? 'Inside the high house.' : '',
    shielded ? 'Nothing can harm them for now.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}


export function damageLabel(site: Pick<BurnedStructureView, 'kind' | 'by' | 'tick'>, now: number) {
  if (site.by === 'water' || now - site.tick >= 10 * TICKS_PER_DAY) return null;
  return (site.by === 'quake' ? 'Fallen ' : 'Burned ') + site.kind.replace(/_/g, ' ');
}

/** Deaths have no position in the feed. Keep only places actually seen during this flood. */
export class FloodLosses {
  places: Array<{ x: number; y: number }> = [];
  private riseTick: number | undefined;

  sync(flood: Pick<FloodView, 'riseTick'> | null) {
    if (this.riseTick !== flood?.riseTick) this.places = [];
    this.riseTick = flood?.riseTick;
  }

  record(
    death: { tick: number; cause: DeathCause; humanId: number },
    people: Array<{ id: number; x: number; y: number }>,
  ) {
    if (this.riseTick === undefined || death.tick < this.riseTick || !WATER_DEATHS.includes(death.cause)) return;
    const person = people.find((h) => h.id === death.humanId);
    if (person) this.places.push({ x: person.x, y: person.y });
  }
}
