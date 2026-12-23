import type { StructureView } from '@qh/contracts';
import { phrase } from './words.js';

interface Stock {
  item: string;
  qty: number;
}
/** Older servers only report the building's progress and condition. */
interface Work {
  stage?: 'site' | 'building' | 'built' | 'damaged';
  required?: Stock[];
  delivered?: Stock[];
  workDone?: number;
  workTotal?: number;
}
export type Site = StructureView & Work;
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
