import type { ReactNode } from 'react';
const labels = {
  voice: 'Voice',
  prayers: 'Prayers',
  covenant: 'Covenant',
  vows: 'Vows',
  wonders: 'Wonders',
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
export type Panel = keyof typeof labels | 'interventions' | 'atlas' | 'previously';
const groups: [string, (keyof typeof labels)[]][] = [
  ['Listen', ['voice', 'prayers', 'murmur', 'messenger']],
  ['Guide', ['wonders', 'vows', 'covenant', 'signs', 'herald']],
  ['Remember', ['peoples', 'stories', 'ledger', 'charts', 'chronicle']],
];
export function Dock({
  unread,
  active,
  camera,
  open,
  shape,
  canShape,
  years,
  water,
  translate,
  thoughts,
  toggle,
}: {
  unread: number;
  camera: ReactNode;
  active: Panel | null;
  open: (p: Panel) => void;
  shape: () => void;
  canShape: boolean;
  years: () => void;
  water: boolean;
  translate: boolean;
  thoughts: boolean;
  toggle: (key: 'translate' | 'showThoughts', on: boolean) => void;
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
              aria-label={id === 'voice' && unread ? 'Voice, ' + unread + ' new' : undefined}
              aria-pressed={
                active === id ||
                (active === 'previously' && id === 'chronicle') ||
                (active === 'atlas' && id === 'peoples')
              }
              onClick={() => open(id)}
            >
              {labels[id]}
              {id === 'voice' && unread > 0 && (
                <b className="qh-mail-count" aria-hidden="true">
                  {unread > 9 ? '9+' : unread}
                </b>
              )}
            </button>
          ))}
        </div>
      ))}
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
      <button
        type="button"
        className="qh-years"
        data-testid="open-fast-forward"
        disabled={water}
        title={water ? 'The great water has been called. Let it pass first, or send it back.' : undefined}
        onClick={years}
      >
        Let years pass…
      </button>
      {camera}
    </nav>
  );
}
