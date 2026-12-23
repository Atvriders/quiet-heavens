import type { ReactNode } from 'react';
const labels = {
  voice: 'Voice',
  prayers: 'Prayers',
  covenant: 'Covenant',
  vows: 'Vows',
  signs: 'Signs',
  herald: 'Herald',
  ledger: 'Ledger',
  charts: 'Charts',
  peoples: 'Peoples',
  stories: 'Stories',
  murmur: 'Murmur',
  messenger: 'Messenger',
  chronicle: 'Chronicle',
};
export type Panel = keyof typeof labels | 'atlas' | 'previously';
const groups: [string, (keyof typeof labels)[]][] = [
  ['Listen', ['voice', 'prayers', 'murmur', 'messenger']],
  ['Guide', ['vows', 'covenant', 'signs', 'herald']],
  ['Remember', ['peoples', 'stories', 'ledger', 'charts', 'chronicle']],
];
export function Dock({
  active,
  camera,
  open,
  shape,
  canShape,
  years,
  translate,
  thoughts,
  toggle,
  wonders,
  blocked,
  onWonder,
}: {
  camera: ReactNode;
  active: Panel | null;
  open: (p: Panel) => void;
  shape: () => void;
  canShape: boolean;
  years: () => void;
  translate: boolean;
  thoughts: boolean;
  toggle: (key: 'translate' | 'showThoughts', on: boolean) => void;
  wonders: boolean;
  blocked: boolean;
  onWonder: (kind: string) => void;
}) {
  return (
    <nav className="qh-dock" aria-label="World tools">
      <button
        type="button"
        className="qh-primary"
        data-testid="open-shape-person"
        disabled={!canShape}
        onClick={shape}
      >
        Shape a person
      </button>
      {groups.map(([name, tools]) => (
        <div className="qh-tools" key={name} role="group" aria-label={name}>
          <span>{name}</span>
          {tools.map((id) => (
            <button
              key={id}
              data-testid={'open-' + id}
              aria-pressed={
                active === id ||
                (active === 'previously' && id === 'chronicle') ||
                (active === 'atlas' && id === 'peoples')
              }
              onClick={() => open(id)}
            >
              {labels[id]}
            </button>
          ))}
        </div>
      ))}
      <div className="qh-tools" role="group" aria-label="Wonders">
        <span>Wonders</span>
        {['rain', 'calm', 'heal', 'bless_harvest'].map((kind) => {
          const peopleBlocked = kind === 'heal' && blocked;
          return (
            <button
              type="button"
              key={kind}
              disabled={!wonders || peopleBlocked}
              title={
                !wonders
                  ? 'You vowed: no wonders.'
                  : peopleBlocked
                    ? 'You vowed: world, not people.'
                    : 'Ask for a wonder.'
              }
              data-testid={'miracle-' + kind}
              onClick={() => onWonder(kind)}
            >
              {kind.replace('_', ' ')}
            </button>
          );
        })}
      </div>
      <div className="qh-tools" role="group" aria-label="View">
        <span>View</span>
        <button
          data-testid="translate-toggle"
          aria-pressed={translate}
          onClick={() => toggle('translate', !translate)}
        >
          Translate{translate ? ' ✓' : ''}
        </button>
        <button
          data-testid="thoughts-toggle"
          aria-pressed={thoughts}
          onClick={() => toggle('showThoughts', !thoughts)}
        >
          Thoughts{thoughts ? ' ✓' : ''}
        </button>
      </div>
      <button type="button" className="qh-years" data-testid="open-fast-forward" onClick={years}>
        Let years pass…
      </button>
      {camera}
    </nav>
  );
}
