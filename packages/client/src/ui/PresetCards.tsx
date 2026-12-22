import { PRESETS, type ModelPrice, type PresetId, type Routes } from '@qh/contracts';
import { dollars, presetEstimate } from './estimates.js';

export type PresetChoice = PresetId;

const CARDS: Array<{ id: PresetChoice; title: string; blurb: string }> = [
  { id: 'eco', title: 'Eco (no AI, no cost)', blurb: 'Pre-written minds' },
  { id: 'rich', title: 'Rich (Claude Opus 5.5)', blurb: 'Opus everywhere' },
  { id: 'balanced', title: 'Balanced (Opus 5.5 + Haiku 5.5)', blurb: 'Opus talks, Haiku thinks' },
  { id: 'deepseek', title: 'DeepSeek', blurb: 'Pro talks, Flash thinks' },
  { id: 'trio', title: 'Trio (Opus + Haiku + DeepSeek)', blurb: 'All three at once' },
  { id: 'custom', title: 'Custom', blurb: 'Choose a provider per tier' },
];

const TIERS = ['smart', 'fast', 'bulk'] as const;

function tierLine(routes: Routes): string {
  return TIERS.map((t) => {
    const r = routes[t];
    return `${t}: ${r.provider === 'eco' ? 'eco' : r.model}`;
  }).join(' · ');
}

/** The six preset cards with their C-SETTINGS estimate (Eco first). */
export function PresetCards({
  value,
  onChange,
  prices,
  customRoutes,
  setup = false,
}: {
  value: PresetChoice;
  setup?: boolean;
  onChange: (p: PresetChoice) => void;
  prices: Record<string, ModelPrice>;
  customRoutes?: Routes | null;
}) {
  return (
    <div className="qh-cards" role="radiogroup" aria-label="AI preset">
      {CARDS.map((c) => {
        const routes = c.id === 'custom' ? (customRoutes ?? null) : PRESETS[c.id];
        const estimate =
          c.id === 'custom'
            ? 'your choice'
            : `≈ ${dollars(presetEstimate(c.id, prices))}/hour at 1× · 6 focal minds`;
        return (
          <label
            key={c.id}
            className={`qh-card${value === c.id ? ' selected' : ''}`}
            data-testid={`preset-${c.id}`}
          >
            <span>
              <input
                type="radio"
                name="preset"
                value={c.id}
                checked={value === c.id}
                onChange={() => onChange(c.id)}
              />{' '}
              <span className="qh-card-title">
                {setup && c.id !== 'eco' ? c.title.split(' (')[0] : c.title}
              </span>
            </span>
            <span className="qh-card-tiers">
              {setup
                ? c.id === 'eco'
                  ? 'Local answers and stories'
                  : 'Requires a provider key'
                : routes
                  ? tierLine(routes)
                  : c.blurb}
            </span>
            {!setup && (
              <span className="qh-card-price" data-testid={`preset-estimate-${c.id}`}>
                {estimate}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

/** The paid providers a preset asks keys for (Trio asks for both). */
export function requiredProviders(
  preset: PresetChoice,
): Array<'anthropic' | 'deepseek' | 'openai-compatible'> {
  const routes = preset === 'custom' ? null : PRESETS[preset];
  const all = ['anthropic', 'deepseek', 'openai-compatible'] as const;
  if (!routes) return [...all];
  const out = new Set<'anthropic' | 'deepseek' | 'openai-compatible'>();
  for (const t of TIERS) {
    const p = routes[t].provider;
    if (p !== 'eco') out.add(p);
  }
  return [...out];
}
