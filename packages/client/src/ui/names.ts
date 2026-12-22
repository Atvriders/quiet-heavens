import { useEffect, useState } from 'react';
import type { HumanView } from '@qh/contracts';
import { api } from '../api/http.js';

const lookups = new Map<string, Promise<HumanView | undefined>>();
function once(key: string) {
  let request = lookups.get(key);
  if (!request) {
    request = api.get<HumanView>(key).catch(() => {
      lookups.delete(key);
      return undefined;
    });
    lookups.set(key, request);
  }
  return request;
}
/** Dead relatives leave the live list. Read missing people in small batches
 * and share each lookup across family cards, stories and prayers. */
export function useRoster(world: string, ids: (number | null)[], live?: readonly HumanView[]) {
  const [saved, setSaved] = useState<{ world: string; people: Map<number, HumanView> }>();
  const wanted = [...new Set(ids.filter((id): id is number => id != null && !live?.some((p) => p.id === id)))]
    .sort((a, b) => a - b)
    .join(',');
  const hasList = !!live;
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    async function read() {
      const path = '/worlds/' + world + '/humans';
      const all = hasList ? [] : await api.get<HumanView[]>(path).catch(() => []);
      const people = new Map(all.map((p) => [p.id, p]));
      if (!cancelled) setSaved({ world, people: new Map(people) });
      const missing = wanted
        .split(',')
        .map(Number)
        .filter((id) => !people.has(id));
      for (let i = 0; !cancelled && i < missing.length; i += 5) {
        const batch = await Promise.all(missing.slice(i, i + 5).map((id) => once(path + '/' + id)));
        for (const p of batch) if (p) people.set(p.id, p);
        if (!cancelled) setSaved({ world, people: new Map(people) });
      }
    }
    void read();
    return () => {
      cancelled = true;
    };
  }, [world, wanted, hasList]);
  return (id: number) =>
    live?.find((p) => p.id === id) ?? (saved?.world === world ? saved.people.get(id) : undefined);
}
export function useNames(world: string, ids: (number | null)[]) {
  const person = useRoster(world, ids);
  return (id: number) => person(id)?.name ?? 'someone';
}
