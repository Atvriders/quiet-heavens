import { useEffect, useState } from 'react';
import type { HumanDetail, MemoryItem, NeedName } from '@qh/contracts';
import { api } from '../api/http.js';

const NEED_LABELS: Record<NeedName, string> = {
  satiety: 'Satiety',
  hydration: 'Hydration',
  energy: 'Energy',
  warmth: 'Warmth',
  health: 'Health',
  social: 'Social',
  safety: 'Safety',
};

const NEED_ORDER: NeedName[] = ['satiety', 'hydration', 'energy', 'warmth', 'health', 'social', 'safety'];

function tone(v: number): string {
  if (v < 25) return 'qh-bar qh-bar-critical';
  if (v < 50) return 'qh-bar qh-bar-low';
  return 'qh-bar';
}

export function Inspector({
  worldId,
  humanId,
  onClose,
  onFollow,
  following,
}: {
  worldId: string;
  humanId: number;
  onClose: () => void;
  onFollow: (id: number | null) => void;
  following: boolean;
}) {
  const [detail, setDetail] = useState<HumanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [nextMemory, setNextMemory] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<HumanDetail>(`/worlds/${worldId}/humans/${humanId}`)
        .then((d) => !cancelled && setDetail(d))
        .catch((e: Error) => !cancelled && setError(e.message));
    void load();
    const timer = setInterval(load, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId, humanId]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ items: MemoryItem[]; next: number | null }>(`/worlds/${worldId}/humans/${humanId}/memories?limit=8`)
      .then((page) => {
        if (cancelled) return;
        setMemories(page.items);
        setNextMemory(page.next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [worldId, humanId]);

  async function moreMemories() {
    if (nextMemory === null) return;
    const page = await api.get<{ items: MemoryItem[]; next: number | null }>(
      `/worlds/${worldId}/humans/${humanId}/memories?limit=8&before=${nextMemory}`,
    );
    setMemories((prev) => [...prev, ...page.items]);
    setNextMemory(page.next);
  }

  if (error) {
    return (
      <aside className="qh-inspector" aria-label="Person">
        <button className="qh-close" onClick={onClose} aria-label="Close">×</button>
        <p>This person is gone.</p>
      </aside>
    );
  }
  if (!detail) {
    return (
      <aside className="qh-inspector" aria-label="Person">
        <button className="qh-close" onClick={onClose} aria-label="Close">×</button>
        <p>Listening…</p>
      </aside>
    );
  }

  return (
    <aside className="qh-inspector" aria-label="Person" data-testid="inspector">
      <button className="qh-close" onClick={onClose} aria-label="Close">×</button>
      <header>
        <h2 data-testid="inspector-name">{detail.name}</h2>
        <p className="qh-sub">
          {detail.sex === 'F' ? 'woman' : 'man'} · {detail.ageYears} · {detail.stage}
          {detail.alive ? '' : ' · dead'}
        </p>
        <p className="qh-sub" data-testid="inspector-action">
          {detail.action ? `doing: ${detail.action}` : 'idle'} · mood {Math.round(detail.mood)}
        </p>
        <button className="qh-small" onClick={() => onFollow(following ? null : detail.id)}>
          {following ? 'Stop following' : 'Follow'}
        </button>
      </header>

      <section aria-label="Needs">
        {NEED_ORDER.map((n) => (
          <div key={n} className="qh-need" data-testid={`need-${n}`}>
            <span>{NEED_LABELS[n]}</span>
            <div className={tone(detail.needs[n])}>
              <i style={{ width: `${Math.max(0, Math.min(100, detail.needs[n]))}%` }} />
            </div>
            <b>{Math.round(detail.needs[n])}</b>
          </div>
        ))}
      </section>

      <section aria-label="Traits">
        <h3>Temper</h3>
        <ul className="qh-traits">
          {Object.entries(detail.traits).map(([k, v]) => (
            <li key={k}>
              <span>{k}</span>
              <b>{Math.round(v * 100)}</b>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Knowledge">
        <h3>Knows</h3>
        <p>{detail.knowledge.length ? detail.knowledge.join(', ') : 'nothing yet'}</p>
      </section>

      <section aria-label="Inventory">
        <h3>Carrying</h3>
        <p>{detail.inventory.length ? detail.inventory.map((i) => `${i.qty} ${i.item}`).join(', ') : 'nothing'}</p>
      </section>

      <section aria-label="Relationships">
        <h3>Bonds</h3>
        <ul className="qh-relationships">
          {detail.relationships.length === 0 ? <li>no one yet</li> : null}
          {detail.relationships.map((r) => (
            <li key={r.otherId}>
              {r.otherName} <em>{r.kin}</em> · affinity {Math.round(r.affinity)} · trust {Math.round(r.trust)}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Mind">
        <h3>Mind</h3>
        <p className="qh-sub" data-testid="inspector-lod">
          {detail.lod} · {detail.pendingMind} thought{detail.pendingMind === 1 ? '' : 's'} queued
        </p>
        <p data-testid="inspector-plan">
          {detail.plan
            ? `Plan (${detail.plan.source}): ${detail.plan.steps.join('; ')}`
            : 'No plan yet.'}
        </p>
        {detail.plan?.summary ? <p className="qh-sub">{detail.plan.summary}</p> : null}
        <h3>Recent thoughts</h3>
        <ul className="qh-thoughts" data-testid="inspector-thoughts">
          {detail.recentThoughts.length === 0 ? <li>nothing yet</li> : null}
          {detail.recentThoughts.slice(-4).map((t, i) => (
            <li key={`${t.tick}-${i}`}>{t.text}</li>
          ))}
        </ul>
        <h3>Memories</h3>
        <ul className="qh-memories" data-testid="inspector-memories">
          {memories.length === 0 ? <li>nothing kept yet</li> : null}
          {memories.map((m) => (
            <li key={m.id} data-testid="memory-item">
              {m.core ? '★ ' : ''}
              {m.text}
            </li>
          ))}
        </ul>
        {nextMemory !== null ? (
          <button className="qh-small" onClick={() => void moreMemories()}>
            More memories
          </button>
        ) : null}
      </section>

      <section aria-label="Belief" data-testid="inspector-belief">
        <h3>Belief</h3>
        <p data-testid="belief-conception">{detail.belief.conception || 'No idea of the voice yet.'}</p>
        <p className="qh-sub" data-testid="belief-components">
          T {detail.belief.components.T.toFixed(2)} · A {detail.belief.components.A.toFixed(2)} · X{' '}
          {detail.belief.components.X.toFixed(2)}
        </p>
        <p data-testid="belief-faith">Faith {Math.round(detail.belief.faith)}</p>
        <p data-testid="belief-trust">Trust {detail.belief.trustInVoice.toFixed(2)}</p>
        <p data-testid="belief-awareness">Awareness {detail.belief.awareness}</p>
        <p data-testid="belief-sightings">
          Seen: sky {detail.belief.sightings.sky !== null ? 'yes' : 'no'} · riverbed{' '}
          {detail.belief.sightings.riverbed !== null ? 'yes' : 'no'} · summit{' '}
          {detail.belief.sightings.summit !== null ? 'yes' : 'no'}
        </p>
        <p data-testid="belief-rules">
          {detail.belief.knownRules.length === 0
            ? 'Knows no rules.'
            : detail.belief.knownRules.map((r) => `rule ${r.ruleId} (${r.fidelity.toFixed(1)})`).join(', ')}
        </p>
      </section>

      <section aria-label="Culture" data-testid="inspector-culture">
        <h3>Culture</h3>
        <p data-testid="inspector-roles">
          Roles: {detail.roles.length === 0 ? 'none yet' : detail.roles.join(', ')}
        </p>
        <p data-testid="inspector-influence">Influence {Math.round(detail.influence * 100)}%</p>
        <p data-testid="inspector-devotions">
          {detail.devotions.length === 0
            ? 'Follows no god.'
            : detail.devotions.map((d) => `god #${d.deityId} ${d.devotion.toFixed(2)}`).join(', ')}
        </p>
      </section>
    </aside>
  );
}
