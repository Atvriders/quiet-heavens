import { DOOR_RULE_LABELS, type RefugeView } from '@qh/contracts';
import type { StructureView } from '@qh/contracts';
import { phrase } from './words.js';

export type Site = StructureView;
type Work = Pick<Site, 'required' | 'delivered'>;
export function harvestReading(crop?: Pick<NonNullable<Site['crop']>, 'stage' | 'growth' | 'tended'>) {
  if (!crop) return null;
  if (crop.stage === 'bare') return 'Not planted';
  const stage = crop.stage === 'ripe' ? 'Ready to harvest' : crop.stage === 'planted' ? 'Planted' : 'Growing';
  return (
    stage +
    ' · ' +
    Math.floor(crop.growth) +
    '% · Tended ' +
    crop.tended +
    (crop.tended === 1 ? ' time' : ' times')
  );
}
export function materialLines(site: Work) {
  const tally = new Map(site.delivered?.map((s) => [s.item, s.qty]));
  return (site.required ?? []).flatMap((row) => {
    const delivered = tally.get(row.item);
    return delivered === undefined ? [] : [{ label: phrase(row.item), required: row.qty, delivered }];
  });
}
export function statusOf(site: Pick<Site, 'stage' | 'progress' | 'condition'>) {
  if (site.stage === 'site') return 'New site';
  if (site.progress < 100) return 'Under construction';
  return site.stage === 'damaged' || site.condition < 50 ? 'Damaged' : 'Complete';
}
export function refugeLines(refuge: RefugeView, owner?: string) {
  const { inside, capacity, turnedAway: n, rule } = refuge;
  return [
    refuge.ownerId == null ? 'Nobody owns the door.' : 'The door belongs to ' + (owner ?? 'someone') + '.',
    DOOR_RULE_LABELS[rule] + '.',
    inside.length + ' of ' + capacity + ' places taken.',
    n + (n === 1 ? ' was' : ' were') + ' sent away.',
  ];
}
