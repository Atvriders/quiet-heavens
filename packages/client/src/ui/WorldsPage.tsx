import { WorldThumbnail } from './WorldThumbnail.js';
import { SkyTitle } from './SkyTitle.js';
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
      <SkyTitle id="worlds-title">Worlds</SkyTitle>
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
        <div className="qh-empty">
          <p>No worlds yet.</p>
          <p>Make an island, give it a sky and choose the first people who will live there.</p>
        </div>
      ) : (
        <div className="qh-islands">
          {worlds.map((w) => (
            <a
              key={w.id}
              href={'/worlds/' + w.id}
              onClick={(e) => {
                e.preventDefault();
                navigate(
                  '/worlds/' + w.id,
                  false,
                  w.population > 0 || w.year > 1 ? { returningTo: w.id } : {},
                );
              }}
            >
              <WorldThumbnail id={w.id} />
              <div>
                <strong>{w.name}</strong>
                {w.kind === 'haven' && (
                  <span className="qh-haven-badge" data-testid="haven-badge">
                    Haven
                  </span>
                )}
                <p>
                  Year {w.year} · {w.season} · {w.population} {w.population === 1 ? 'person' : 'people'}
                </p>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
