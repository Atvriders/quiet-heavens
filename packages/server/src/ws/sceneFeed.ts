import type { SceneList, SceneMsg, SceneRows } from '@qh/contracts';

/** C-VIEW-R4: remembers what one page has been shown and says only what is new. */
export class SceneFeed {
  private shown: Map<SceneList, Map<number, string>> | null = null;
  private fires = '';

  /** Everything the first time, then only what changed; null when nothing did. */
  next(tick: number, rows: SceneRows): SceneMsg | null {
    const { wildfires, ...lists } = rows;
    const before = this.shown;
    const shown = new Map<SceneList, Map<number, string>>();
    const changed: Partial<Record<keyof SceneRows, unknown[]>> = {};
    const removed: Partial<Record<SceneList, number[]>> = {};
    for (const [list, all] of Object.entries(lists) as Array<[SceneList, Array<{ id: number }>]>) {
      const old = before?.get(list);
      const now = new Map(all.map((row) => [row.id, JSON.stringify(row)]));
      shown.set(list, now);
      const fresh = old ? all.filter((row) => old.get(row.id) !== now.get(row.id)) : all;
      const lost = old ? [...old.keys()].filter((id) => !now.has(id)) : [];
      if (fresh.length > 0 || !old) changed[list] = fresh;
      if (lost.length > 0) removed[list] = lost;
    }
    // Fires have no ids: the whole list, whenever it is another one.
    const fires = JSON.stringify(wildfires);
    if (!before || fires !== this.fires) changed.wildfires = wildfires;
    this.shown = shown;
    this.fires = fires;
    const anyRemoved = Object.keys(removed).length > 0;
    if (before && !anyRemoved && Object.keys(changed).length === 0) return null;
    return { t: 'scene', tick, full: before === null, ...(changed as Partial<SceneRows>), ...(anyRemoved ? { removed } : {}) };
  }
}
