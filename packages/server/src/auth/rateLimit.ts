/** Login failure limiter: 5 failures per 10 minutes per client IP (O-FIRSTRUN §5). */
export interface RateLimiter {
  /** true when this attempt is allowed (records a failure elsewhere) */
  isBlocked(ip: string): boolean;
  recordFailure(ip: string): void;
  reset(ip: string): void;
}

export function createRateLimiter(opts: { max?: number; windowMs?: number; now?: () => number } = {}): RateLimiter {
  const max = opts.max ?? 5;
  const windowMs = opts.windowMs ?? 10 * 60 * 1000;
  const now = opts.now ?? Date.now;
  const failures = new Map<string, number[]>();

  const prune = (ip: string, t: number) => {
    const list = failures.get(ip) ?? [];
    const kept = list.filter((ts) => t - ts < windowMs);
    if (kept.length) failures.set(ip, kept);
    else failures.delete(ip);
    return kept;
  };

  return {
    isBlocked(ip: string) {
      return prune(ip, now()).length >= max;
    },
    recordFailure(ip: string) {
      const t = now();
      const kept = prune(ip, t);
      kept.push(t);
      failures.set(ip, kept);
    },
    reset(ip: string) {
      failures.delete(ip);
    },
  };
}
