import { useEffect, useRef, useState } from 'react';
import type { InterventionsView } from '@qh/contracts';
import { api } from '../api/http.js';

/** Fold bursts of socket events into one refresh, including while paused. */
export function useInterventions(worldId: string, revision: number) {
  const [data, setData] = useState<InterventionsView>();
  const [error, setError] = useState('');
  const [refresh, retry] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        last.current = Date.now();
        api
          .get<InterventionsView>('/worlds/' + worldId + '/interventions?limit=50')
          .then((value) => {
            if (active) {
              setData(value);
              setError('');
            }
          })
          .catch((e: Error) => {
            if (active) setError(e.message);
          });
      },
      Math.max(0, 2000 - (Date.now() - last.current)),
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [worldId, revision, refresh]);
  return { data, error, refresh: () => retry((n) => n + 1) };
}
