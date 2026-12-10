import { PRESETS, type PresetId } from '@qh/contracts';

export type PresetChoice = PresetId;

const CARDS: Array<{ id: PresetChoice; title: string; price: string }> = [
  { id: 'rich', title: 'Rich (Claude Opus 5.5)', price: '≈ $33/hour at 1× (6 focal minds)' },
  { id: 'balanced', title: 'Balanced (Opus 5.5 + Haiku 5.5)', price: '≈ $1.50/hour at 1×' },
  { id: 'deepseek', title: 'DeepSeek', price: '≈ $0.64/hour plus reasoning' },
  { id: 'trio', title: 'Trio (Opus + Haiku + DeepSeek)', price: '≈ $1.40/hour at 1×' },
  { id: 'eco', title: 'Eco (no AI, no cost)', price: '$0 — pre-written minds' },
  { id: 'custom', title: 'Custom', price: 'Choose a provider per tier' },
];

const PAID = [
  { id: 'anthropic', label: 'Anthropic key', presets: ['rich', 'balanced', 'trio', 'custom'] },
  { id: 'deepseek', label: 'DeepSeek key', presets: ['deepseek', 'trio', 'custom'] },
  { id: 'openai-compatible', label: 'OpenAI-compatible key (optional)', presets: ['custom'] },
] as const;

export function PresetCards(props: {
  value: PresetChoice;
  onChange: (p: PresetChoice) => void;
  keys: Record<string, string>;
  onKey: (keys: Record<string, string>) => void;
  routes?: Record<string, { provider: string; model: string }>;
  onRoutes?: (r: Record<string, { provider: string; model: string }>) => void;
}) {
  const { value, onChange, keys, onKey } = props;
  return (
    <>
      <div className="qh-cards" role="radiogroup" aria-label="AI preset">
        {CARDS.map((c) => (
          <label key={c.id} className={`qh-card${value === c.id ? ' selected' : ''}`}>
            <span>
              <input
                type="radio"
                name="preset"
                value={c.id}
                checked={value === c.id}
                onChange={() => onChange(c.id)}
              />{' '}
              <span className="qh-card-title">{c.title}</span>
            </span>
            <span className="qh-card-price">{c.price}</span>
          </label>
        ))}
      </div>
      {value !== 'eco'
        ? PAID.filter((p) => (p.presets as readonly string[]).includes(value)).map((p) => (
            <div className="qh-field" key={p.id}>
              <label htmlFor={`key-${p.id}`}>{p.label}</label>
              <input
                id={`key-${p.id}`}
                type="password"
                autoComplete="off"
                value={keys[p.id] ?? ''}
                onChange={(e) => onKey({ ...keys, [p.id]: e.target.value })}
                placeholder="paste the key; it is stored encrypted"
              />
            </div>
          ))
        : null}
      {value === 'custom' ? (
        <p className="qh-hint">
          Custom routes are edited in Settings after setup. Default routes:{' '}
          {Object.entries(PRESETS.rich)
            .map(([tier, r]) => `${tier}: ${r.model}`)
            .join(' · ')}
        </p>
      ) : null}
    </>
  );
}
