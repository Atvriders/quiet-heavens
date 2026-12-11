/** Token bucket: `maxRequestsPerMinute`, refilled continuously. */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private capacity: number,
    private clock: () => number,
  ) {
    this.tokens = capacity;
    this.last = clock();
  }

  setCapacity(capacity: number): void {
    this.capacity = capacity;
    this.tokens = Math.min(this.tokens, capacity);
  }

  private refill(): void {
    const now = this.clock();
    const perMs = this.capacity / 60_000;
    const elapsed = Math.max(0, now - this.last);
    this.last = now;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * perMs);
  }

  /** Takes one token if available; never blocks. */
  take(): boolean {
    this.refill();
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }

  /** When the next token will be available (ms from now). */
  waitMs(): number {
    this.refill();
    if (this.tokens >= 1) return 0;
    return Math.ceil((1 - this.tokens) / (this.capacity / 60_000));
  }

  available(): number {
    this.refill();
    return Math.floor(this.tokens);
  }
}

/** The Eco CPU limit: at most 600 Eco requests per real second. */
export class EcoWindow {
  private windowStart: number;
  private count = 0;

  constructor(
    private clock: () => number,
    private perSecond = 600,
  ) {
    this.windowStart = clock();
  }

  tryTake(): boolean {
    const now = this.clock();
    if (now - this.windowStart >= 1000) {
      this.windowStart = now;
      this.count = 0;
    }
    if (this.count >= this.perSecond) return false;
    this.count += 1;
    return true;
  }
}
