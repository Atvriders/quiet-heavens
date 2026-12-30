import { about } from './happened.js';
import { when } from './interventions.js';
import { FamilyTree } from './FamilyTree.js';
import { useContext, useState } from 'react';
import type { HumanDetail } from '@qh/contracts';
import { Portrait, Village } from './Portrait.js';
import { useRoster } from './names.js';
import { phrase } from './words.js';

export function Connections({
  worldId,
  detail: d,
  inspect,
}: {
  worldId: string;
  detail: HumanDetail;
  inspect: (id: number) => void;
}) {
  const [tree, toggle] = useState(false);
  const ties = new Map<number, string>();
  function family(id: number | null, role: string) {
    if (id != null && !ties.has(id)) ties.set(id, role);
  }
  d.parents.forEach((id) => family(id, 'parent'));
  family(d.partnerId, 'partner');
  d.children.forEach((id) => family(id, 'child'));
  for (const rel of d.relationships) {
    if (rel.kin !== 'none') family(rel.otherId, phrase(rel.kin));
    else if (rel.bond !== 'none') family(rel.otherId, rel.bond);
    else if (rel.quarrel) family(rel.otherId, '');
  }
  const disputes = new Map(
    d.relationships.filter((rel) => rel.quarrel).map((rel) => [rel.otherId, rel.quarrel!]),
  );
  const { people, tick } = useContext(Village);
  const person = useRoster(worldId, [...ties.keys()], people);
  return (
    <section aria-label="Relationships">
      <h3>Family and bonds</h3>
      <button className="qh-small" aria-expanded={tree} data-testid="show-tree" onClick={() => toggle(!tree)}>
        {tree ? 'Close family tree' : 'Family tree'}
      </button>
      {tree && <FamilyTree world={worldId} origin={d} inspect={inspect} />}
      {!ties.size && <p>No close ties yet. Friends and rivals emerge as people spend time together.</p>}
      <div className="qh-connections">
        {[...ties]
          .sort(([a], [b]) => Number(disputes.has(b)) - Number(disputes.has(a)))
          .map(([id, role]) => {
            const quarrel = disputes.get(id),
              p = person(id),
              relation = d.relationships.find((r) => r.otherId === id);
            return (
              <button
                type="button"
                key={id}
                data-testid={quarrel ? 'tie-quarrel' : 'person-' + role}
                onClick={() => inspect(id)}
              >
                {p && <Portrait person={p} size={35} />}
                <span>
                  {p?.name ?? relation?.otherName ?? 'someone'}
                  {quarrel && (
                    <small>
                      Not on speaking terms since {when(quarrel.sinceTick, tick ?? quarrel.sinceTick)},{' '}
                      {about(quarrel.cause)}
                    </small>
                  )}
                  <small>
                    {role}
                    {relation?.bond && relation.bond !== 'none' && relation.bond !== role
                      ? ' · ' + relation.bond
                      : ''}
                    {p && !p.alive ? ' · died' : ''}
                  </small>
                </span>
              </button>
            );
          })}
      </div>
    </section>
  );
}
