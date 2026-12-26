import { useEffect, useRef, useState } from 'react';
import {
  BIOMES,
  FLOOD_SIZES,
  FLOOD_WAIT_DAYS,
  FLOOD_WATER_BIOMES,
  underWater,
  type FloodEstimate,
  type FloodSize,
  type StaticMap,
  type WonderRequest,
} from '@qh/contracts';
import { api } from '../api/http.js';
import { knowledge } from './flood.js';
const sizes = Object.keys(FLOOD_SIZES) as FloodSize[];

function IslandMap({ map, crest }: { map: StaticMap; crest: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    const { size } = map,
      b = atob(map.biomes),
      h = atob(map.elevation);
    const picture = c.createImageData(size, size);
    for (let i = 0; i < b.length; i++) {
      const e = h.charCodeAt(i),
        biome = BIOMES[b.charCodeAt(i)]!;
      const wet = FLOOD_WATER_BIOMES.includes(biome),
        under = underWater(e, crest);
      const light = i > size ? Math.min(30, Math.max(-30, (e - h.charCodeAt(i - size - 1)) * 2)) : 0;
      const coast = Math.max(0, Math.min(44, 44 + e - crest));
      picture.data.set(
        wet
          ? [24, 70, 102, 255]
          : under
            ? [31 + coast, 106 + coast * 1.7, 151 + coast * 1.4, 255]
            : [53 + e * 0.43 + light, 130 + e * 0.32 + light, 76 + light, 255],
        4 * i,
      );
    }
    c.putImageData(picture, 0, 0);
  }, [map, crest]);
  return <canvas width={map.size} height={map.size} ref={canvas} aria-hidden="true" />;
}

export function FloodDialog({
  worldId,
  map,
  send,
  cancel,
}: {
  worldId: string;
  map: StaticMap;
  send: (req: WonderRequest) => void;
  cancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [size, pick] = useState<FloodSize>('shores');
  const [waitDays, wait] = useState<(typeof FLOOD_WAIT_DAYS)[number]>(40);
  const [estimates, show] = useState<FloodEstimate[]>([]);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  const [confirm, ask] = useState(false);
  const selected = estimates.find((v) => v.size === size);
  const call = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all(
      sizes.map((id) => api.get<FloodEstimate>('/worlds/' + worldId + '/flood/estimate?size=' + id)),
    )
      .then((all) => {
        if (active) show(all);
      })
      .catch((err: Error) => {
        if (active) fail(err.message);
      });
    return () => {
      active = false;
    };
  }, [worldId, attempt]);
  useEffect(() => {
    if (confirm) call.current?.focus();
  }, [confirm]);
  return (
    <dialog
      ref={ref}
      className="qh-deluge"
      data-testid="flood-dialog"
      aria-labelledby="water-title"
      aria-modal="true"
      onCancel={cancel}
    >
      <header>
        <h2 id="water-title">The great water</h2>
        <button onClick={cancel}>Cancel</button>
      </header>
      <p>At its highest, only the green land stays dry.</p>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              fail('');
              retry((n) => n + 1);
            }}
          >
            Try again
          </button>
        </p>
      ) : !selected ? (
        <p role="status">Reading the heights…</p>
      ) : (
        <>
          <div className="qh-crests">
            {estimates.map((v) => (
              <button
                key={v.size}
                aria-pressed={v.size === size}
                data-testid={'flood-size-' + v.size}
                onClick={() => {
                  pick(v.size);
                  ask(false);
                }}
              >
                <IslandMap map={map} crest={v.crest} />
                <strong>{FLOOD_SIZES[v.size].label}</strong>
                <span>{FLOOD_SIZES[v.size].help}</span>
              </button>
            ))}
          </div>
          <div className="qh-wait">
            In{' '}
            {FLOOD_WAIT_DAYS.map((n) => (
              <button
                key={n}
                data-testid={'flood-wait-' + n}
                aria-pressed={n === waitDays}
                onClick={() => {
                  wait(n);
                  ask(false);
                }}
              >
                {n} days
              </button>
            ))}
          </div>
          <section aria-live="polite">
            <h3>What the water would meet</h3>
            {selected.villages.length ? (
              <ul>
                {selected.villages.map((v) => (
                  <li key={v.id}>
                    <strong>{v.name}</strong>{' '}
                    {v.underWater
                      ? 'goes under. ' +
                        (v.stepsToDryLand === null
                          ? 'No path to dry land.'
                          : v.stepsToDryLand +
                            (v.stepsToDryLand === 1 ? ' step' : ' steps') +
                            ' to dry land.')
                      : 'stays dry.'}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No villages yet.</p>
            )}
            <p>
              Stored food would last {selected.foodDays} {selected.foodDays === 1 ? 'day' : 'days'}. The ships
              have {selected.places.ships} places and the high houses have {selected.places.houses}.{' '}
              {knowledge(selected.warned, selected.people).replace(/\.$/, ' of it.')}
            </p>
            <p className="qh-cost">
              {size === 'great'
                ? 'In our tests about one in four people of a big village died when nobody had been told. Stored food on dry ground saves most of them.'
                : FLOOD_SIZES[size].help}
            </p>
          </section>
          {confirm ? (
            <div>
              <strong>
                Really? {FLOOD_SIZES[size].label}, in {waitDays} days.
              </strong>{' '}
              <button
                ref={call}
                data-testid="flood-really"
                onClick={() => send({ kind: 'high_water', size, waitDays })}
              >
                Yes, call it
              </button>{' '}
              <button onClick={() => ask(false)}>No</button>
            </div>
          ) : (
            <button data-testid="flood-call" onClick={() => ask(true)}>
              Call the great water
            </button>
          )}
        </>
      )}
    </dialog>
  );
}
