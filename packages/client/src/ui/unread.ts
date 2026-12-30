import type { MessageView, ThreadView } from '@qh/contracts';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function threadLabel(thread: ThreadView) {
  if (thread.kind === 'murmur') return 'The Murmur';
  const names = thread.participants.map((p) => p.name);
  return names.length > 2
    ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more'
    : names.join(' and ');
}
function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

// One mailbox per world page. Only the read positions survive a reload.
export class Mailbox {
  readonly threads = new Map<number, ThreadView>();
  private read: Record<number, number> = {};
  private first = true;
  private key: string;
  private active?: number;
  private waiting: MessageView[] = [];
  private alerts: MessageView[] = [];
  private overflow = 0;
  ready = false;
  revision = 0;
  constructor(
    world: string,
    private store: Store | undefined = storage(),
    private changed: () => void = () => {},
  ) {
    this.key = 'qh.read.' + world;
    try {
      const saved = JSON.parse(store?.getItem(this.key) ?? 'null') as Record<number, number> | null;
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [k, v] of Object.entries(saved)) if (Number.isSafeInteger(v)) this.read[Number(k)] = v;
        this.first = false;
      }
    } catch {
      /* An unavailable or corrupt record starts a fresh visit. */
    }
  }
  private save() {
    try {
      this.store?.setItem(this.key, JSON.stringify(this.read));
    } catch {
      /* Retain the in-memory positions. */
    }
  }
  get latest() {
    return [...this.threads.values()]
      .filter((t) => t.lastMessageTick != null)
      .sort(
        (a, b) =>
          (b.lastMessageTick ?? 0) - (a.lastMessageTick ?? 0) ||
          (b.lastReply?.id ?? 0) - (a.lastReply?.id ?? 0),
      )
      .slice(0, 20);
  }
  unread(id: number) {
    return (this.threads.get(id)?.lastReply?.id ?? 0) > (this.read[id] ?? 0);
  }
  get count() {
    return [...this.threads.keys()].filter((id) => this.unread(id)).length;
  }
  get notices() {
    return this.alerts;
  }
  get more() {
    return this.overflow;
  }
  private alert(m: MessageView) {
    if (this.active === m.threadId) this.waiting.push(m);
    else {
      this.alerts.unshift(m);
      if (this.alerts.length > 3) {
        this.alerts.pop();
        this.overflow++;
      }
    }
  }
  sync(list: ThreadView[]) {
    for (const item of list) {
      const old = this.threads.get(item.id);
      const reply = item.lastReply;
      if (this.first && reply && !old) this.read[item.id] = reply.id;
      // A chat frame may already have overtaken the HTTP snapshot.
      if ((old?.lastReply?.id ?? 0) > (reply?.id ?? 0)) continue;
      this.threads.set(item.id, item);
      if (this.ready && reply && reply.id > (old?.lastReply?.id ?? 0) && this.unread(item.id)) {
        this.alert({
          id: reply.id,
          tick: reply.tick,
          threadId: item.id,
          text: reply.text,
          kind: 'reply',
          native: null,
          status: 'delivered',
          factId: null,
          author:
            reply.humanId == null
              ? { kind: 'murmur' }
              : {
                  kind: 'human',
                  humanId: reply.humanId,
                  name: item.participants.find((p) => p.id === reply.humanId)?.name ?? 'Someone',
                },
        });
      }
    }
    if (this.first) this.save();
    this.first = false;
    this.ready = true;
    this.revision++;
    this.changed();
  }
  receive(m: MessageView) {
    const t = this.threads.get(m.threadId);
    if (!t) return;
    const humanId = m.author.kind === 'human' ? m.author.humanId : null;
    if (m.author.kind !== 'creator') {
      if ((t.lastReply?.id ?? 0) >= m.id) return;
      t.lastReply = { id: m.id, tick: m.tick, text: m.text, humanId };
      if (this.unread(t.id)) this.alert(m);
    }
    t.lastMessageTick = m.tick;
    this.revision++;
    this.changed();
  }
  open(id: number) {
    this.active = id;
  }
  close(id: number) {
    if (this.active !== id) return;
    this.active = undefined;
    if (this.waiting.length) {
      for (const reply of this.waiting) this.alert(reply);
      this.waiting = [];
      this.changed();
    }
  }
  shown(id: number, through: number) {
    if ((this.read[id] ?? 0) >= through) return;
    this.read[id] = through;
    const keep = (m: MessageView) => m.threadId !== id || m.id > through;
    this.waiting = this.waiting.filter(keep);
    this.alerts = this.alerts.filter(keep);
    if (!this.alerts.length) this.overflow = 0;
    this.save();
    this.changed();
  }
  expire(id: number) {
    this.alerts = this.alerts.filter((m) => m.id !== id);
    this.overflow = 0;
    this.changed();
  }
}
