import type { HumanDetail } from '@qh/contracts';
export function kinRows(person: Pick<HumanDetail, 'id' | 'parents' | 'partnerId' | 'children'>) {
  const { id, parents, partnerId, children } = person;
  const seen = new Set([id]);
  const relatives = (ids: (number | null)[]) =>
    ids.filter((n): n is number => {
      if (n === null || seen.has(n)) return false;
      seen.add(n);
      return true;
    });
  return [relatives(parents), [id, ...relatives([partnerId])], relatives(children)];
}
