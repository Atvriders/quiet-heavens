import { useEffect, useState } from 'react';
import type { WeatherDay } from '@qh/contracts';
import { api } from '../api/http.js';

const SKY: Record<string, string> = { clear: 'clear', cloudy: 'cloudy', overcast: 'overcast', fog: 'fog', rain: 'rain', storm: 'storm', snow: 'snow' };

export function ForecastPanel({ worldId, onClose }: { worldId: string; onClose: () => void }) {
  const [days, setDays] = useState<WeatherDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<WeatherDay[]>(`/worlds/${worldId}/forecast?days=14`)
      .then(setDays)
      .catch((e: Error) => setError(e.message));
  }, [worldId]);
  return (
    <aside className="qh-forecast" aria-label="Forecast">
      <div className="qh-forecast-head">
        <h2>Forecast</h2>
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? <div className="qh-error">{error}</div> : null}
      {days === null ? (
        <p className="qh-hint">Reading the sky…</p>
      ) : (
        <table className="qh-table">
          <thead>
            <tr>
              <th>Day</th>
              <th>Sky</th>
              <th>Wind</th>
              <th>Temp</th>
              <th>Rain</th>
            </tr>
          </thead>
          <tbody data-testid="forecast-rows">
            {days.map((d) => (
              <tr key={d.dayIndex} data-testid="forecast-row">
                <td>{d.dayIndex + 1}</td>
                <td>{SKY[d.sky] ?? d.sky}</td>
                <td>{d.wind}</td>
                <td>
                  {Math.round(d.tMinC)}–{Math.round(d.tMaxC)}°
                </td>
                <td>{d.precipMm > 0 ? `${d.precipMm.toFixed(1)} mm` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </aside>
  );
}
