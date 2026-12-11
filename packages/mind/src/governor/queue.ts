export interface QueueItem<T> {
  id: string;
  priority: number;
  enqueuedAt: number;
  payload: T;
}

/** Six priority queues; FIFO inside each (C-PRIORITY). */
export class PriorityQueue<T> {
  private queues: Array<QueueItem<T>[]> = [[], [], [], [], [], []];
  private seq = 0;

  push(id: string, priority: number, payload: T, now: number): QueueItem<T> {
    const p = Math.max(0, Math.min(5, Math.floor(priority)));
    const item: QueueItem<T> = { id, priority: p, enqueuedAt: now, payload };
    this.queues[p]!.push(item);
    this.seq += 1;
    return item;
  }

  /** Lowest priority number first, FIFO within a priority. */
  shift(): QueueItem<T> | null {
    for (const q of this.queues) {
      const item = q.shift();
      if (item) return item;
    }
    return null;
  }

  peekPriority(): number | null {
    for (let i = 0; i < this.queues.length; i++) if (this.queues[i]!.length > 0) return i;
    return null;
  }

  remove(id: string): QueueItem<T> | null {
    for (const q of this.queues) {
      const idx = q.findIndex((i) => i.id === id);
      if (idx >= 0) return q.splice(idx, 1)[0]!;
    }
    return null;
  }

  get size(): number {
    return this.queues.reduce((n, q) => n + q.length, 0);
  }

  get enqueued(): number {
    return this.seq;
  }
}
