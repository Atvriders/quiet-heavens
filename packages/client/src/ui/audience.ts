/** Thread membership, not the first participant, determines who hears the Voice. */
export function conversation<
  T extends {
    kind: 'humans' | 'murmur';
    conversation?: 'private' | 'group' | 'murmur';
    participants: { id: number }[];
  },
>(threads: readonly T[], listeners: readonly number[], murmur: boolean) {
  if (murmur) return threads.find((t) => t.kind === 'murmur');
  const wanted = new Set(listeners);
  if (!wanted.size) return undefined;
  return threads.find(
    (t) =>
      t.kind === 'humans' &&
      (!t.conversation || t.conversation === (wanted.size === 1 ? 'private' : 'group')) &&
      t.participants.length === wanted.size &&
      t.participants.every((p) => wanted.has(p.id)),
  );
}
