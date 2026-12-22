import { SkyTitle } from './SkyTitle.js';
import { useState } from 'react';
import {
  DEFAULT_WORLD_CONFIG,
  SIGIL_IDS,
  SIGILS,
  type SigilId,
  type SigilSpec,
  type WorldConfig,
  type WorldSize,
  type WorldSummary,
} from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { navigate } from '../app/router.js';

function Glyph({ id }: { id: SigilId }) {
  const strokes = SIGILS[id];
  return (
    <svg viewBox="-0.5 -0.5 5 5" width="34" height="34" aria-hidden="true">
      {strokes.map((stroke, i) => (
        <polyline
          key={i}
          points={stroke.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth="0.35"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

export function NewWorldWizard() {
  const [name, setName] = useState('Untitled world');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 0xffffffff));
  const [size, setSize] = useState<WorldSize>('M');
  const [sigilKind, setSigilKind] = useState<'glyph' | 'custom'>('glyph');
  const [glyph, setGlyph] = useState<SigilId>('eye');
  const [cells, setCells] = useState<Array<[number, number]>>([]);
  const [murmurOn, setMurmurOn] = useState(true);
  const [murmurName, setMurmurName] = useState('the Murmur');
  const [memoryDecay, setMemoryDecay] = useState(true);
  const [noWonders, setNoWonders] = useState(true);
  const [worldNotPeople, setWorldNotPeople] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sigil: SigilSpec = sigilKind === 'glyph' ? { kind: 'glyph', id: glyph } : { kind: 'custom', cells };
  const customError =
    sigilKind === 'custom'
      ? cells.length < 6
        ? 'Choose at least 6 cells.'
        : cells.length > 12
          ? 'Choose at most 12 cells.'
          : null
      : null;

  function toggleCell(c: number, r: number) {
    setCells((prev) => {
      const has = prev.some(([a, b]) => a === c && b === r);
      if (has) return prev.filter(([a, b]) => !(a === c && b === r));
      if (prev.length >= 12) return prev;
      return [...prev, [c, r]];
    });
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (customError) {
      setError(customError);
      return;
    }
    setBusy(true);
    try {
      const config: Partial<WorldConfig> = {
        ...DEFAULT_WORLD_CONFIG,
        name: name.trim() || 'Untitled world',
        seed,
        size,
        sigil,
        murmur: { enabled: murmurOn, name: murmurName.trim() || 'the Murmur', whispersPerDay: 3 },
        memoryDecay,
        vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders, worldNotPeople },
      };
      const world = await api.post<WorldSummary>('/worlds', { config });
      navigate(`/worlds/${world.id}`);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="qh-panel wide" onSubmit={create} aria-labelledby="new-world-title">
      <SkyTitle id="new-world-title">Make a world</SkyTitle>
      {error ? (
        <div className="qh-error" role="alert">
          {error}
        </div>
      ) : null}
      <div className="qh-row">
        <div className="qh-field">
          <label htmlFor="world-name">Name</label>
          <input id="world-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="qh-field">
          <label htmlFor="world-seed">Seed</label>
          <input
            id="world-seed"
            type="number"
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value) >>> 0)}
          />
        </div>
        <div className="qh-field">
          <label htmlFor="world-size">Size</label>
          <select id="world-size" value={size} onChange={(e) => setSize(e.target.value as WorldSize)}>
            <option value="S">Small · a compact island</option>
            <option value="M">Medium · room for villages</option>
            <option value="L">Large · a wide island</option>
          </select>
        </div>
      </div>

      <p className="qh-hint">
        A seed shapes the land. Use the same number and size to begin on the same island.
      </p>
      <h2>Your sigil</h2>
      <p className="qh-hint">
        It is drawn in the stars and laid in the riverbed. Choose a glyph, or draw your own on the grid.
      </p>
      <div className="qh-sigils" role="radiogroup" aria-label="Sigil glyph">
        {SIGIL_IDS.map((id) => (
          <label
            key={id}
            className={`qh-sigil${sigilKind === 'glyph' && glyph === id ? ' selected' : ''}`}
            title={id}
          >
            <input
              type="radio"
              name="sigil"
              value={id}
              checked={sigilKind === 'glyph' && glyph === id}
              onChange={() => {
                setSigilKind('glyph');
                setGlyph(id);
              }}
            />
            <Glyph id={id} />
          </label>
        ))}
        <button
          type="button"
          className="secondary"
          onClick={() => setSigilKind('custom')}
          aria-pressed={sigilKind === 'custom'}
        >
          Draw your own
        </button>
      </div>
      {sigilKind === 'custom' ? (
        <div>
          <div className="qh-grid" role="group" aria-label="Custom sigil grid" data-testid="sigil-grid">
            {Array.from({ length: 5 }, (_, r) =>
              Array.from({ length: 5 }, (_, c) => {
                const on = cells.some(([a, b]) => a === c && b === r);
                return (
                  <button
                    type="button"
                    key={`${c},${r}`}
                    aria-label={`Cell ${c + 1}, ${r + 1}`}
                    aria-pressed={on}
                    className={on ? 'on' : ''}
                    onClick={() => toggleCell(c, r)}
                    data-testid={`cell-${c}-${r}`}
                  />
                );
              }),
            )}
          </div>
          <p className="qh-hint" data-testid="sigil-count">
            {cells.length} cells chosen (6–12). {customError ?? ''}
          </p>
        </div>
      ) : null}

      <h2>The vows</h2>
      <div className="qh-row">
        <label className="qh-check">
          <input
            type="checkbox"
            data-testid="wizard-vow-no-wonders"
            checked={noWonders}
            onChange={(e) => setNoWonders(e.target.checked)}
          />{' '}
          No wonders. Leave weather, healing and harvests to the island.
        </label>
        <label className="qh-check">
          <input
            type="checkbox"
            data-testid="wizard-vow-world-not-people"
            checked={worldNotPeople}
            onChange={(e) => setWorldNotPeople(e.target.checked)}
          />{' '}
          Protect free will. Change the world without touching anyone directly.
        </label>
      </div>

      <h2>The Murmur</h2>
      <div className="qh-row">
        <label className="qh-check">
          <input type="checkbox" checked={murmurOn} onChange={(e) => setMurmurOn(e.target.checked)} /> Let the
          Murmur whisper
        </label>
        <div className="qh-field">
          <label htmlFor="murmur-name">Its name</label>
          <input
            id="murmur-name"
            type="text"
            value={murmurName}
            onChange={(e) => setMurmurName(e.target.value)}
          />
        </div>
        <label className="qh-check">
          <input type="checkbox" checked={memoryDecay} onChange={(e) => setMemoryDecay(e.target.checked)} />{' '}
          Stories decay over generations
        </label>
      </div>

      <button type="submit" disabled={busy || Boolean(customError)}>
        {busy ? 'Shaping the island…' : 'Create the world'}
      </button>
    </form>
  );
}
