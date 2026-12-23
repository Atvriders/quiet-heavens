import { useEffect, useState } from 'react';
import type { AiStatus } from '@qh/contracts';
import { api } from '../api/http.js';

/** Provider, mode, spend against the cap, queue depth and cache hits (C-WS). */
export function AiStatusPanel({ status }: { status: AiStatus | null }) {
  const [fetched, setFetched] = useState<AiStatus | null>(null);

  useEffect(() => {
    if (status) return;
    let cancelled = false;
    const load = () =>
      api
        .get<{ ai: AiStatus }>('/status')
        .then((r) => !cancelled && setFetched(r.ai))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [status]);

  const ai = status ?? fetched;
  if (!ai || ai.mode === 'eco') return null;
  const modeWord = ai.mode;
  return (
    <details className="qh-ai-details" data-testid="ai-status">
      <summary>
        AI · ${ai.spentTodayUsd.toFixed(2)} today · {modeWord}
      </summary>
      <div className="qh-ai-status">
        <span className="qh-ai-mode" data-testid="ai-mode">
          {modeWord}
        </span>
        <span className="qh-ai-route">
          {ai.routes.smart.provider === 'eco'
            ? 'Eco minds'
            : `${ai.routes.smart.provider} · ${ai.routes.smart.model}`}
        </span>
        <span data-testid="ai-spend">
          ${ai.spentTodayUsd.toFixed(2)} / ${ai.capUsd.toFixed(2)} today
        </span>
        <span className="qh-ai-queue">
          queue {ai.queueDepth} · {ai.inFlight} thinking · cache {Math.round(ai.cacheHitRate * 100)}%
        </span>
      </div>
    </details>
  );
}
