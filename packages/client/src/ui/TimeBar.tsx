import type { SpeedIndex } from '@qh/contracts';

const SPEEDS: Array<{ index: SpeedIndex; label: string; title: string }> = [
  { index: 1, label: '1×', title: '1× (1 day per minute)' },
  { index: 2, label: '5×', title: '5×' },
  { index: 3, label: '20×', title: '20×' },
  { index: 4, label: '100×', title: '100×' },
  { index: 5, label: 'Max', title: 'Max' },
];

export function TimeBar(props: {
  speed: SpeedIndex;
  onSpeed: (s: SpeedIndex) => void;
  onForecast: () => void;
  eraRunning?: boolean;
}) {
  const paused = props.speed === 0;
  return (
    <footer className="qh-timebar" aria-label="Time">
      <button
        className={paused ? 'active' : ''}
        onClick={() => props.onSpeed(0)}
        title="Pause (Space)"
        aria-pressed={paused}
      >
        ⏸
      </button>
      {SPEEDS.map((s) => (
        <button
          key={s.index}
          className={props.speed === s.index ? 'active' : ''}
          onClick={() => props.onSpeed(s.index)}
          title={`${s.title} (key ${s.index})`}
          aria-pressed={props.speed === s.index}
        >
          {s.label}
        </button>
      ))}
      <span className="qh-spacer" />
      {props.eraRunning ? (
        <span className="qh-sub" role="status" data-testid="era-banner">
          Silence while the era runs…
        </span>
      ) : null}
      <button onClick={props.onForecast}>Forecast</button>
    </footer>
  );
}
