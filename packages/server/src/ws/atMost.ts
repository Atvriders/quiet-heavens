export interface Paced {
  /** Do it now, or as soon as the wait is over: the last call is never lost. */
  soon(): void;
  /** Do it at once, whatever the pace. */
  now(): void;
  stop(): void;
}

/** Does something at most once every `ms`. */
export function atMost(ms: number, work: () => void): Paced {
  let last = -Infinity;
  let timer: NodeJS.Timeout | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const now = () => {
    stop();
    last = Date.now();
    work();
  };
  return {
    now,
    stop,
    soon: () => {
      if (timer) return;
      const wait = last + ms - Date.now();
      if (wait <= 0) now();
      else timer = setTimeout(now, wait).unref();
    },
  };
}
