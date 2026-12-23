import type { FamilyMemberView, HumanDetail } from '@qh/contracts';
type Family = Pick<HumanDetail, 'id' | 'parents' | 'partnerId' | 'children'> & {
  family?: Pick<FamilyMemberView, 'id' | 'relation'>[];
};
export function kinRows(person: Family) {
  const { id, parents, partnerId, children, family = [] } = person;
  const seen = new Set([id]);
  const by = (role: FamilyMemberView['relation']) =>
    family.filter((m) => m.relation === role).map((m) => m.id);
  const unique = (ids: (number | null)[]) =>
    ids.filter((n): n is number => {
      if (n == null || seen.has(n)) return false;
      seen.add(n);
      return true;
    });
  const rows = [
    unique([...parents, ...by('parent')]),
    [id, ...unique([partnerId, ...by('partner'), ...by('sibling')])],
    unique([...children, ...by('child')]),
  ];
  const older = unique(by('grandparent')),
    younger = unique(by('grandchild'));
  return older.length || younger.length ? [older, ...rows, younger] : rows;
}
