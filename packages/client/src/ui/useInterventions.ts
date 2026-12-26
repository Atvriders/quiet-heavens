import { useEffect, useRef, useState } from 'react';
import type { InterventionsView, InterventionAct } from '@qh/contracts';
import { api } from '../api/http.js';
import { readActs } from './interventions.js';

/** Fold bursts of socket events into one refresh, including while paused. */
export function useInterventions(worldId: string, revision: number, chart = false) {
  const [selection, setSelection] = useState<{ filter: InterventionAct | null; limit: number }>({
    filter: null,
    limit: chart ? Infinity : 50,
  });
  const [loaded, setLoaded] = useState<{ selection: typeof selection; data: InterventionsView }>();
  const [error, setError] = useState('');
  const [refresh, retry] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      last.current = Date.now();
      const data = await readActs(
        (take, before) =>
          api.get<InterventionsView>(
            '/worlds/' +
              worldId +
              '/interventions?limit=' +
              take +
              (before === undefined ? '' : '&before=' + before),
          ),
        selection.filter,
        selection.limit,
        () => active,
      );
      if (active) {
        setLoaded({ selection, data });
        setError('');
      }
    };
    const timer = setTimeout(
      () =>
        void load().catch((e: Error) => {
          if (active) setError(e.message);
        }),
      Math.max(0, 2000 - (Date.now() - last.current)),
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [worldId, revision, refresh, selection]);
  const loading = loaded?.selection !== selection;
  return {
    data: loaded?.data,
    error,
    refresh: () => retry((n) => n + 1),
    older: () => setSelection((s) => ({ ...s, limit: s.limit + 50 })),
    loading,
    filter: selection.filter,
    setFilter: (filter: InterventionAct | null) => setSelection({ filter, limit: 50 }),
  };
}
