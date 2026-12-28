import { warning, safety } from './flood.js';
import { useNames } from './names.js';
import { PersonHeader } from './PersonHeader.js';
import { Connections } from './Connections.js';
import { DISCOVERY_NEWS, type CovenantRule, type StoryView, type PeopleView } from '@qh/contracts';
import { skills, traits, roles, attention, itemText, phrase, percent, awareness, sentence } from './words.js';
import { useEffect, useState } from 'react';
import type { HumanDetail, MemoryItem, NeedName } from '@qh/contracts';
import { api } from '../api/http.js';
import { navigate } from '../app/router.js';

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
  refugeKind,
  risen,
  onClose,
  onFollow,
  following,
  inspect,
  onTalk,
}: {
  worldId: string;
  humanId: number;
  refugeKind?: string;
  risen?: boolean;
  onClose: () => void;
  onFollow: (id: number | null) => void;
  following: boolean;
  inspect: (id: number) => void;
  onTalk: () => void;
}) {
  const [rules, setRules] = useState<CovenantRule[]>([]);
  const [stories, setStories] = useState<StoryView[]>([]);
  const [peoples, setPeoples] = useState<PeopleView[]>([]);
  const [detail, setDetail] = useState<HumanDetail | null>(null);
  const nameOf = useNames(worldId, [detail?.greatWater?.fromId ?? null]);
  const [error, setError] = useState<string | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [nextMemory, setNextMemory] = useState<number | null>(null);
  const [excludedCompanions, setExcludedCompanions] = useState<number[]>([]);
  const [havenBusy, setHavenBusy] = useState(false);
  const [havenError, setHavenError] = useState<string | null>(null);
  const needsRules = detail?.belief.knownRules.length ?? 0;
  const needsStories = detail?.inventory.filter((i) => i.relic?.storyId != null).length ?? 0;
  const kingdomId = detail?.servantToKingdomId;
  useEffect(() => {
    let gone = false;
    const base = '/worlds/' + worldId;
    if (needsRules)
      void api
        .get<CovenantRule[]>(base + '/covenant')
        .then((data) => !gone && setRules(data))
        .catch(() => undefined);
    if (needsStories)
      void api
        .get<StoryView[]>(base + '/stories')
        .then((data) => !gone && setStories(data))
        .catch(() => undefined);
    if (kingdomId != null)
      void api
        .get<PeopleView[]>(base + '/peoples')
        .then((data) => !gone && setPeoples(data))
        .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [worldId, humanId, needsRules, needsStories, kingdomId]);
  const [grantedHaven, setGrantedHaven] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<HumanDetail>(`/worlds/${worldId}/humans/${humanId}`)
        .then((d) => {
          if (!cancelled) {
            setError(null);
            setDetail(d);
            if (!d.alive && following) onFollow(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    void load();
    const timer = setInterval(load, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId, humanId, following]);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ items: MemoryItem[]; next: number | null }>(
        `/worlds/${worldId}/humans/${humanId}/memories?limit=8`,
      )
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

  async function grantHaven() {
    if (!detail) return;
    setHavenBusy(true);
    setHavenError(null);
    try {
      const companions = (detail.havenCompanions ?? [])
        .filter((c) => c.id !== detail.id && !excludedCompanions.includes(c.id))
        .map((c) => c.id);
      const res = await api.post<{ havenWorldId: string }>(`/worlds/${worldId}/havens`, {
        humanIds: [detail.id, ...companions],
      });
      setGrantedHaven(res.havenWorldId);
    } catch (err) {
      setHavenError(err instanceof Error ? err.message : 'The haven could not be granted.');
    } finally {
      setHavenBusy(false);
    }
  }

  function toggleCompanion(id: number) {
    setExcludedCompanions((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function moreMemories() {
    if (nextMemory === null) return;
    const page = await api.get<{ items: MemoryItem[]; next: number | null }>(
      `/worlds/${worldId}/humans/${humanId}/memories?limit=8&before=${nextMemory}`,
    );
    setMemories((prev) => [...prev, ...page.items]);
    setNextMemory(page.next);
  }

  if (error && !detail) {
    return (
      <aside className="qh-inspector" aria-label="Person">
        <button className="qh-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <p>This person is gone.</p>
      </aside>
    );
  }
  if (!detail) {
    return (
      <aside className="qh-inspector" aria-label="Person">
        <button className="qh-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <p>Listening…</p>
      </aside>
    );
  }

  return (
    <aside className="qh-inspector qh-person" aria-label="Person" data-testid="inspector">
      <button className="qh-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <PersonHeader
        detail={detail}
        peoples={peoples}
        following={following}
        onTalk={onTalk}
        onFollow={onFollow}
      />
      {(detail.greatWater || detail.shielded || detail.refugeId) && (
        <p data-testid="inspector-water" className="qh-water-note">
          {detail.greatWater &&
            warning(
              detail.greatWater,
              detail.greatWater.fromId == null ? undefined : nameOf(detail.greatWater.fromId),
              risen,
            )}{' '}
          {safety(refugeKind, detail.shielded)}
        </p>
      )}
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

      <Connections detail={detail} worldId={worldId} inspect={inspect} />
      <section aria-label="Skills">
        <h3>Skills</h3>
        <ul className="qh-abilities">
          {Object.entries(detail.skills)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => (
              <li key={k}>
                {skills[k as keyof typeof skills]} <b>{Math.round(v)} points</b>
              </li>
            ))}
        </ul>
      </section>
      <section aria-label="Traits">
        <h3>Temper</h3>
        <ul className="qh-traits">
          {Object.entries(detail.traits).map(([k, v]) => (
            <li key={k}>
              <span>{traits[k as keyof typeof traits]}</span>
              <b>{percent(v)}</b>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Knowledge">
        <h3>Knows</h3>
        <p>
          {detail.knowledge.length
            ? detail.knowledge.map((k) => DISCOVERY_NEWS[k]).join(', ')
            : 'nothing yet'}
        </p>
      </section>

      <section aria-label="Inventory">
        <h3>Carrying</h3>
        <p>
          {detail.inventory.length
            ? detail.inventory.map((i) => i.relic?.label ?? itemText(i.item, i.qty)).join(', ')
            : 'nothing'}
        </p>
      </section>

      <section aria-label="Relics" data-testid="inspector-relics">
        <h3>Keepsakes</h3>
        {detail.inventory.some((i) => i.relic) ? (
          <ul className="qh-relics">
            {detail.inventory
              .filter((i) => i.relic)
              .map((i) => (
                <li key={`relic-${i.relic!.label}-${i.relic!.storyId ?? 'tool'}`} data-testid="relic-item">
                  {i.relic!.label}
                  {i.relic!.storyId !== null
                    ? ` · ${stories.find((story) => story.id === i.relic!.storyId)?.originalText ?? 'a story passed down'}`
                    : ''}{' '}
                  · held by {i.relic!.holders.length}
                </li>
              ))}
          </ul>
        ) : (
          <p className="qh-sub">No keepsake yet.</p>
        )}
      </section>

      {!detail.alive ? (
        <section aria-label="Haven" data-testid="inspector-haven">
          <h3>Haven</h3>
          {detail.haven || grantedHaven ? (
            <p>
              <button
                type="button"
                className="qh-small"
                data-testid="open-haven"
                onClick={() => navigate(`/worlds/${detail.haven?.havenWorldId ?? grantedHaven}`)}
              >
                Open haven
              </button>
            </p>
          ) : detail.havenEligible ? (
            <div>
              <p className="qh-sub">Give this person a haven with the faithful dead who can share it.</p>
              {detail.havenCompanions && detail.havenCompanions.length > 0 ? (
                <fieldset className="qh-haven-companions">
                  <legend>Companions</legend>
                  {detail.havenCompanions.map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={!excludedCompanions.includes(c.id)}
                        onChange={() => toggleCompanion(c.id)}
                      />
                      {c.name}
                    </label>
                  ))}
                </fieldset>
              ) : null}
              <button
                type="button"
                className="qh-small"
                data-testid="grant-haven"
                disabled={havenBusy}
                onClick={() => void grantHaven()}
              >
                Give them a haven
              </button>
              {havenError ? <p className="qh-error">{havenError}</p> : null}
            </div>
          ) : (
            <p className="qh-sub">No haven is open to them.</p>
          )}
        </section>
      ) : null}

      <section aria-label="Mind">
        <h3>Mind</h3>
        <p className="qh-sub" data-testid="inspector-lod" data-lod={detail.lod}>
          {sentence(attention[detail.lod])}
        </p>
        <p data-testid="inspector-plan" data-source={detail.plan?.source}>
          {detail.plan ? `Plan · ${detail.plan.steps.map(phrase).join(', then ')}` : 'No plan yet.'}
        </p>
        {detail.plan?.summary ? <p className="qh-sub">{phrase(detail.plan.summary)}</p> : null}
        <h3>Recent thoughts</h3>
        <ul className="qh-thoughts" data-testid="inspector-thoughts">
          {detail.recentThoughts.length === 0 ? <li>nothing yet</li> : null}
          {detail.recentThoughts.slice(-4).map((t, i) => (
            <li key={`${t.tick}-${i}`}>{phrase(t.text)}</li>
          ))}
        </ul>
        <h3>Memories</h3>
        <ul className="qh-memories" data-testid="inspector-memories">
          {memories.length === 0 ? <li>nothing kept yet</li> : null}
          {memories.map((m) => (
            <li key={m.id} data-testid="memory-item">
              {m.core ? '★ ' : ''}
              {phrase(m.text)}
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
          {detail.belief.components.T > 0.65
            ? 'Speaks well of you'
            : detail.belief.components.T > 0.3
              ? 'Has mixed feelings about you'
              : 'Seldom speaks well of you'}
          . {detail.belief.components.A > 0.55 ? 'Often thinks of you' : 'Seldom thinks of you'}.{' '}
          {detail.belief.components.X > 0.5
            ? 'Usually keeps your commandments.'
            : 'Rarely keeps your commandments.'}
        </p>
        <p data-testid="belief-faith">Faith {Math.round(detail.belief.faith)}%</p>
        <p data-testid="belief-trust">Trust in your voice {percent(detail.belief.trustInVoice)}</p>
        <p data-testid="belief-awareness">{sentence(awareness[detail.belief.awareness] ?? '')}</p>
        <p data-testid="belief-sightings">
          Seen: sky {detail.belief.sightings.sky !== null ? 'yes' : 'no'} · riverbed{' '}
          {detail.belief.sightings.riverbed !== null ? 'yes' : 'no'} · summit{' '}
          {detail.belief.sightings.summit !== null ? 'yes' : 'no'}
        </p>
        <p data-testid="belief-rules">
          {detail.belief.knownRules.length === 0
            ? 'Knows no rules.'
            : detail.belief.knownRules
                .map(
                  (r) =>
                    `${rules.find((rule) => rule.id === r.ruleId)?.text ?? 'A commandment'} (remembers ${percent(r.fidelity)})`,
                )
                .join(', ')}
        </p>
      </section>

      <section aria-label="Culture" data-testid="inspector-culture">
        <h3>Culture</h3>
        <p data-testid="inspector-roles">
          Roles: {detail.roles.length === 0 ? 'none yet' : detail.roles.map((r) => roles[r]).join(', ')}
        </p>
        <p data-testid="inspector-influence">Influence {Math.round(detail.influence * 100)}%</p>
        <p data-testid="inspector-devotions">
          {detail.devotions.length === 0
            ? 'Follows no god.'
            : detail.devotions
                .map(
                  (d) =>
                    `Devotion to ${peoples.flatMap((p) => p.deities ?? []).find((g) => g.id === d.deityId)?.name ?? (detail.religiousAffiliation === d.deityId ? detail.religiousAffiliationName : null) ?? 'a god of their own'} · ${percent(d.devotion)}`,
                )
                .join(', ')}
        </p>
      </section>
    </aside>
  );
}
