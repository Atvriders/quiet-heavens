import { ShapingPortrait } from './ShapingPortrait.js';
import { useRef, useState } from 'react';
import type { HumanCreateInput, Sex, TraitName } from '@qh/contracts';
import { api } from '../api/http.js';
import { useFocusTrap } from './focusTrap.js';

const TRAITS: TraitName[] = [
  'curiosity',
  'diligence',
  'sociability',
  'empathy',
  'anxiety',
  'pride',
  'courage',
];

const FIRST = [
  'Ash',
  'Birch',
  'Cedar',
  'Dune',
  'Elm',
  'Fern',
  'Gale',
  'Hazel',
  'Iris',
  'Juniper',
  'Kestrel',
  'Lark',
  'Moss',
  'Nettle',
  'Oak',
  'Pine',
  'Quill',
  'Reed',
  'Sage',
  'Thistle',
];

function randomName(): string {
  return FIRST[Math.floor(Math.random() * FIRST.length)]!;
}

export function CreateHumanDialog({
  worldId,
  tile,
  onClose,
  onCreated,
}: {
  worldId: string;
  tile: [number, number];
  onClose: () => void;
  onCreated: (humanId: number) => void;
}) {
  const [name, setName] = useState(randomName());
  const [sex, setSex] = useState<Sex>('F');
  const [ageYears, setAgeYears] = useState(18);
  const [surprise, setSurprise] = useState(true);
  const [traits, setTraits] = useState<Record<string, number>>(
    Object.fromEntries(TRAITS.map((t) => [t, 50])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, onClose);

  async function submit() {
    setBusy(true);
    setError(null);
    const body: HumanCreateInput = surprise
      ? { name, sex, ageYears, x: tile[0], y: tile[1], surprise: true }
      : {
          name,
          sex,
          ageYears,
          x: tile[0],
          y: tile[1],
          traits: Object.fromEntries(Object.entries(traits).map(([k, v]) => [k, v / 100])),
        };
    try {
      const res = await api.post<{ humanId: number }>(`/worlds/${worldId}/humans`, body);
      onCreated(res.humanId);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={dialogRef} className="qh-modal" role="dialog" aria-modal="true" aria-label="Create a person">
      <div className="qh-modal-body">
        <h2>Shape a person</h2>
        <ShapingPortrait name={name} sex={sex} age={ageYears} traits={surprise ? undefined : traits} />
        <label>
          Name
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            data-testid="new-human-name"
          />
        </label>
        <fieldset>
          <legend>Sex</legend>
          <label>
            <input type="radio" checked={sex === 'F'} onChange={() => setSex('F')} /> Woman
          </label>
          <label>
            <input type="radio" checked={sex === 'M'} onChange={() => setSex('M')} /> Man
          </label>
        </fieldset>
        <label>
          Age {ageYears}
          <input
            type="range"
            min={16}
            max={40}
            value={ageYears}
            onChange={(e) => setAgeYears(Number(e.target.value))}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={surprise}
            onChange={(e) => setSurprise(e.target.checked)}
            data-testid="new-human-surprise"
          />{' '}
          Surprise me with their personality
        </label>
        {surprise ? null : (
          <div className="qh-sliders">
            {TRAITS.map((t) => (
              <label key={t}>
                {t} {traits[t]}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={traits[t]}
                  onChange={(e) => setTraits((prev) => ({ ...prev, [t]: Number(e.target.value) }))}
                />
              </label>
            ))}
          </div>
        )}
        {error ? (
          <p className="qh-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="qh-modal-actions">
          <button onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button onClick={() => void submit()} disabled={busy} data-testid="new-human-create">
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
