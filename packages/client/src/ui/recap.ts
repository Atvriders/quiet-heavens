export function latestRecords<
  C extends { id: number; tickTo: number },
  A extends { seq: number; tick: number },
>(chapters: readonly C[], acts: readonly A[]) {
  const chapter = [...chapters].sort((a, b) => b.tickTo - a.tickTo || b.id - a.id)[0];
  const recent = [...acts].sort((a, b) => b.tick - a.tick || b.seq - a.seq).slice(0, 3);
  return [
    ...(chapter ? [{ chapter, tick: chapter.tickTo }] : []),
    ...recent.map((act) => ({ act, tick: act.tick })),
  ].sort((a, b) => b.tick - a.tick);
}
