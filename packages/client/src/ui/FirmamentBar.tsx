import type { StatsView, WeatherNow, WorldSummary } from '@qh/contracts';

const SKY_ICON: Record<string, string> = {
  clear: '☀',
  cloudy: '☁',
  overcast: '☁',
  fog: '🌫',
  rain: '🌧',
  storm: '⛈',
  snow: '❄',
};
const WIND_WORD: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };

export function FirmamentBar(props: {
  count: number;
  active: boolean;
  toggle: () => void;
  world: WorldSummary | null;
  stats: StatsView | null;
  weather: WeatherNow | null;
}) {
  const { world, stats, weather } = props;
  const season = stats?.calendar.season ?? world?.season ?? 'spring';
  const seasonLabel = season.charAt(0).toUpperCase() + season.slice(1);
  const year = stats?.calendar.year ?? world?.year ?? 1;
  const day = stats?.calendar.dayOfSeason ?? world?.dayOfSeason ?? 1;
  const clock = stats?.calendar
    ? `${String(stats.calendar.hour).padStart(2, '0')}:${String(stats.calendar.minute).padStart(2, '0')}`
    : '06:00';
  return (
    <header className="qh-firmament qh-world-bar" aria-label="The firmament">
      {world ? (
        <span className="qh-world-name" data-testid="world-name">
          {world.name}
          {world.kind === 'haven' ? (
            <span className="qh-haven-badge dark" data-testid="haven-world-badge">
              Haven
            </span>
          ) : null}
        </span>
      ) : null}
      <span className="qh-title" data-testid="calendar">
        Year {year} · {seasonLabel} · Day {day} <span className="qh-clock">{clock}</span>
      </span>
      <span className="qh-weather" data-testid="weather">
        {weather
          ? `${SKY_ICON[weather.day.sky] ?? ''} ${Math.round(weather.tempC)}° · wind ${WIND_WORD[weather.day.wind] ?? weather.day.wind}`
          : '—'}
      </span>
      <span className="qh-metrics">
        Faith {Math.round(stats?.faith ?? 0)}% · Aware {Math.round(stats?.awareness ?? 0)}% ·{' '}
        <span data-testid="human-count">{props.count} people</span>
        <button
          className="qh-count"
          data-testid="open-interventions"
          aria-pressed={props.active}
          onClick={props.toggle}
        >
          <span className="qh-interventions" data-testid="interventions">
            Interventions {stats?.interventions ?? 0}
          </span>
        </button>
        {stats?.followers !== null && stats?.followers !== undefined ? (
          <span className="qh-followers" data-testid="followers">
            {' '}
            · Followers {stats.followers}
          </span>
        ) : null}
      </span>
    </header>
  );
}
