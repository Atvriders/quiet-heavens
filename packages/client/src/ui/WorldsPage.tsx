import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/http.js';
import { navigate } from '../app/router.js';

interface WorldSummary {
  id: string;
  name: string;
  year: number;
  season: string;
  population: number;
  kind?: 'world' | 'haven';
  parentWorldId?: string;
}

export function WorldsPage() {
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<WorldSummary[]>('/worlds')
      .then(setWorlds)
      .catch((err: ApiError) => setError(err.status === 401 ? 'Sign in first.' : err.message));
  }, []);

  return (
    <section className="qh-panel wide" aria-labelledby="worlds-title">
      <h1 id="worlds-title">Worlds</h1>
      {error ? <div className="qh-error">{error}</div> : null}
      <p>
        <button
          onClick={() => {
            navigate('/worlds/new');
          }}
        >
          Make a world
        </button>
      </p>
      {worlds === null ? (
        <p className="qh-hint">Looking for worlds…</p>
      ) : worlds.length === 0 ? (
        <p className="qh-empty">No worlds yet.</p>
      ) : (
        <table className="qh-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Year</th>
              <th>Season</th>
              <th>People</th>
            </tr>
          </thead>
          <tbody>
            {worlds.map((w) => (
              <tr key={w.id}>
                <td>
                  <a
                    href={`/worlds/${w.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/worlds/${w.id}`);
                    }}
                  >
                    {w.name}
                  </a>
                  {w.kind === 'haven' ? (
                    <span className="qh-haven-badge" data-testid="haven-badge">
                      Haven
                    </span>
                  ) : null}
                </td>
                <td>{w.year}</td>
                <td>{w.season}</td>
                <td>{w.population}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
