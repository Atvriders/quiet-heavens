import { FloodDialog } from './FloodDialog.js';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DREAMS,
  DREAM_PICTURES,
  WONDERS,
  WONDER_REFUSALS,
  WONDER_GROUP_LABELS,
  type HumanView,
  type LedgerEntry,
  type Vows,
  type WonderId,
  type WonderRequest,
} from '@qh/contracts';
import type { Stage } from '../render/Stage.js';
import { api } from '../api/http.js';
import { WonderPicture } from './WonderPicture.js';
import { radius, refusal, requestFor, sections, timing } from './wonders.js';
import { useInterventions } from './useInterventions.js';

interface Props {
  worldId: string;
  people: HumanView[];
  selected: number | null;
  stage: Stage | null;
  vows: Vows;
  flood: boolean;
  revision: number;
  close: () => void;
  vowsPanel: () => void;
}
type Choice = { kind: WonderId; step: 'place' | 'dream' | 'confirm' | 'flood'; request?: WonderRequest };

export function WondersPanel({
  worldId,
  people,
  selected,
  stage,
  vows,
  flood,
  revision,
  close,
  vowsPanel,
}: Props) {
  const [person, setPerson] = useState<number | null>(selected);
  const [choice, choose] = useState<Choice | null>(null);
  const [tile, pick] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [answer, say] = useState<{ kind: WonderId; text: string } | null>(null);
  const { data, refresh, error } = useInterventions(worldId, revision);
  const list = useRef<HTMLSelectElement>(null);
  const source = useRef<HTMLButtonElement | null>(null);
  const options = useRef<HTMLDivElement>(null);
  const personAlive = people.some((h) => h.alive && h.id === person);
  const targetId = personAlive ? person : null;
  const placing = choice?.step === 'place' ? choice.kind : null;
  const blocked = choice && refusal(choice.kind, vows, flood);

  useEffect(() => setPerson(selected), [selected]);
  useEffect(() => {
    list.current?.focus();
    return () =>
      document.querySelector<HTMLButtonElement>('[data-testid=open-wonders]')?.focus({ preventScroll: true });
  }, []);
  function dismiss() {
    choose(null);
    requestAnimationFrame(() => source.current?.focus());
  }
  useEffect(() => {
    if (!choice) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', cancel, true);
    options.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    return () => window.removeEventListener('keydown', cancel, true);
  }, [choice]);
  useEffect(() => {
    if (!placing || !stage) return;
    return stage.chooseWonder(radius(placing), pick);
  }, [placing, stage]);
  useEffect(() => {
    if (choice && blocked) {
      say({ kind: choice.kind, text: blocked });
      dismiss();
    }
  }, [choice, blocked]);

  async function send(req: WonderRequest) {
    if (busy) return;
    dismiss();
    setBusy(true);
    try {
      const row = await api.post<LedgerEntry>('/worlds/' + worldId + '/miracles', req);
      say({ kind: req.kind, text: [row.summary, timing[req.kind]].filter(Boolean).join(' ') });
      refresh();
    } catch (err) {
      say({ kind: req.kind, text: (err as Error).message });
    } finally {
      setBusy(false);
      requestAnimationFrame(() => source.current?.focus());
    }
  }
  function confirm(request: WonderRequest) {
    if (WONDERS[request.kind].harsh) choose({ kind: request.kind, step: 'confirm', request });
    else void send(request);
  }
  function begin(kind: WonderId, button: HTMLButtonElement) {
    say(null);
    source.current = button;
    const def = WONDERS[kind];
    if ((def.target === 'person' || (person !== null && def.target === 'anyone')) && targetId === null) {
      say({ kind, text: WONDER_REFUSALS.needs_person.message });
      setPerson(null);
      list.current?.focus();
      return;
    }
    if (kind === 'high_water') {
      choose({ kind, step: 'flood' });
      return;
    }
    if (kind === 'dream') {
      choose({ kind, step: 'dream' });
      return;
    }
    if (def.target === 'tile') {
      pick(null);
      choose({ kind, step: 'place' });
      return;
    }
    confirm(requestFor(kind, { targetId }));
  }
  return (
    <section data-testid="wonders-panel" className="qh-panel qh-wonders" data-placing={!!placing}>
      <header className="qh-panel-head">
        <h2>Wonders</h2>
        <label>
          For:{' '}
          <select
            ref={list}
            data-testid="wonder-person"
            value={targetId ?? ''}
            onChange={(e) => {
              setPerson(Number(e.target.value) || null);
              choose(null);
              say(null);
            }}
          >
            <option value="">Whoever needs it most</option>
            {people
              .filter((h) => h.alive)
              .map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
          </select>
        </label>
        <button data-testid="wonders-close" onClick={close}>
          Close
        </button>
      </header>
      {(vows.noWonders || vows.worldNotPeople) && (
        <div className="qh-wonder-note">
          <span>
            {vows.noWonders
              ? 'You chose to let the island find its own way. You can change that vow.'
              : 'Your vow lets you change the world and leaves people to choose their own way.'}
          </span>
          <button onClick={vowsPanel}>Open Vows</button>
        </div>
      )}
      {error && <button onClick={refresh}>Retry counts</button>}
      {sections.map(({ group, ids }) => (
        <section key={group}>
          <h3>{WONDER_GROUP_LABELS[group]}</h3>
          <div className="qh-wonder-grid">
            {ids.map((kind) => {
              const def = WONDERS[kind],
                why = refusal(kind, vows, flood);
              const used = data?.tally.acts.find((a) => a.act === kind)?.count;
              return (
                <article key={kind} className="qh-wonder-card">
                  <WonderPicture id={kind} />
                  <div>
                    <strong>{def.label}</strong>
                    <small>
                      {used === undefined ? 'Counting…' : 'Used ' + used + (used === 1 ? ' time' : ' times')}
                    </small>
                  </div>
                  <p>{def.help}</p>
                  <button
                    type="button"
                    className="qh-wonder-action"
                    disabled={busy || !!why}
                    title={why ?? def.help}
                    data-testid={'miracle-' + kind}
                    onClick={(e) => begin(kind, e.currentTarget)}
                  >
                    {def.target === 'tile'
                      ? 'Choose a place'
                      : def.target === 'person' && targetId === null
                        ? 'Choose a person'
                        : kind === 'dream'
                          ? 'Choose a dream'
                          : def.label}
                  </button>
                  {choice?.kind === kind && choice.step === 'confirm' && (
                    <div className="qh-wonder-choice" ref={options}>
                      <p>Really? {def.help}</p>
                      <button data-testid="wonder-really" onClick={() => void send(choice.request!)}>
                        Yes
                      </button>{' '}
                      <button onClick={dismiss}>No</button>
                    </div>
                  )}
                  {choice?.kind === kind && choice.step === 'dream' && (
                    <div className="qh-wonder-choice" ref={options}>
                      {DREAM_PICTURES.map((id) => (
                        <button
                          key={id}
                          disabled={targetId === null}
                          data-testid={'dream-' + id}
                          onClick={() => void send(requestFor('dream', { targetId, picture: id }))}
                        >
                          <WonderPicture id={id} />
                          <strong>{DREAMS[id].label}</strong>
                          <span>{DREAMS[id].text.replace('{name}', 'Someone they miss')}</span>
                        </button>
                      ))}
                      <button onClick={dismiss}>Cancel</button>
                    </div>
                  )}
                  {answer?.kind === kind && (
                    <p role="status" data-testid="wonder-answer">
                      {answer.text}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {choice?.step === 'flood' && stage?.map && (
        <FloodDialog worldId={worldId} map={stage.map} send={send} cancel={dismiss} />
      )}
      {placing &&
        createPortal(
          <div ref={options} data-testid="wonder-place" className="qh-wonder-place" data-map-cover>
            <span>
              <strong>{WONDERS[placing].label}</strong> · Choose land on the map or use the arrow keys.
            </span>
            <button
              data-testid="wonder-confirm"
              disabled={!tile}
              onClick={() => tile && confirm(requestFor(placing, { x: tile[0], y: tile[1] }))}
            >
              Here
            </button>
            <button onClick={dismiss}>Cancel</button>
          </div>,
          document.body,
        )}
    </section>
  );
}
