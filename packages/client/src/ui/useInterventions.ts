import { useEffect, useRef, useState } from 'react';
import type { InterventionsView } from '@qh/contracts';
import { api } from '../api/http.js';

/** Fold bursts of socket events into one refresh, including while paused. */
export function useInterventions(worldId: string, revision: number, chart = false) {
  const [data, setData] = useState<InterventionsView>();
  const [error, setError] = useState('');
  const [refresh, retry] = useState(0);
  const [limit, show] = useState(chart ? Infinity : 50);
  const last = useRef(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      last.current = Date.now();
      const base = '/worlds/' + worldId + '/interventions?limit=' + (chart ? 200 : 50);
      const value = await api.get<InterventionsView>(base);
      while (active && value.more && value.rows.length < limit) {
        const end = value.rows.at(-1);
        if (!end) break;
        const page = await api.get<InterventionsView>(base + '&before=' + end.seq);
        value.rows.push(...page.rows);
        value.more = page.more && page.rows.length > 0;
      }
      if (active) {
        setData(value);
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
  }, [worldId, revision, refresh, limit, chart]);
  return {
    data,
    error,
    refresh: () => retry((n) => n + 1),
    older: () => show((n) => n + 50),
    loading: !!data?.more && data.rows.length < limit,
  };
}
