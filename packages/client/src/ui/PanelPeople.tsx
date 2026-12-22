import { useContext, useEffect, useState } from 'react';
import type { CovenantRule, HumanDetail, HumanView, MessageView, ThreadView } from '@qh/contracts';
import { api } from '../api/http.js';
import { Portrait, Village } from './Portrait.js';
import { useRoster } from './names.js';

export function PanelFace({ world, id }: { world: string; id: number }) {
  const { people } = useContext(Village);
  const person = useRoster(world, [id], people)(id);
  return person ? <Portrait person={person} size={38} /> : null;
}
export function Followers({
  world,
  leader,
  people,
}: {
  world: string;
  leader: HumanView;
  people: HumanView[];
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<HumanView[]>([]);
  const [complete, setComplete] = useState(false);
  const ids = people
    .filter((p) => p.id !== leader.id)
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const read = async () => {
      const found: HumanView[] = [];
      const candidates = ids ? ids.split(',') : [];
      setComplete(false);
      setList([]);
      for (let i = 0; i < candidates.length && !cancelled; i += 5) {
        const details = await Promise.all(
          candidates
            .slice(i, i + 5)
            .map((id) => api.get<HumanDetail>('/worlds/' + world + '/humans/' + id).catch(() => null)),
        );
        for (const d of details)
          if (d?.belief.messenger.messengerId === leader.id && d.belief.messenger.status === 'follower')
            found.push(d);
        if (!cancelled) setList([...found]);
      }
      if (!cancelled) setComplete(true);
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [open, leader.id, world, ids]);
  return (
    <div>
      <div className="qh-identity">
        <Portrait person={leader} />
        <strong>{leader.name}</strong>
      </div>
      <button className="qh-small" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide names' : 'Who follows ' + leader.name + '?'}
      </button>
      {open && (
        <div>
          {list.map((p) => (
            <p key={p.id} className="qh-identity">
              <Portrait person={p} size={32} />
              {p.name}
            </p>
          ))}
          {!complete ? 'Gathering names…' : !list.length ? 'No one has chosen to follow yet.' : null}
        </div>
      )}
    </div>
  );
}

export function useOriginals(world: string, rules: CovenantRule[]) {
  const [said, setSaid] = useState(new Map<number, string>());
  const wanted = rules.map((r) => r.messageId).join(',');
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const collect = async () => {
      const path = '/worlds/' + world + '/threads';
      const threads = await api.get<ThreadView[]>(path);
      const found = new Map<number, string>(),
        ids = new Set(wanted.split(',').map(Number));
      for (const thread of threads) {
        if (cancelled || !ids.size) break;
        const lines = await api.get<MessageView[]>(path + '/' + thread.id + '/messages');
        for (const line of lines) if (ids.delete(line.id)) found.set(line.id, line.text);
      }
      if (!cancelled) setSaid(found);
    };
    void collect().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [world, wanted]);
  return said;
}
