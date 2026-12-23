// ext: r5 C-HISTORY — structured evidence for significant historical events.
// Every row is backed by a real simulation or era event; optional fields keep
// older snapshots and consumers compatible.
export type HistoricalEventSource = 'sim' | 'era' | 'creator';

export interface HistoricalEventPlace {
  x: number;
  y: number;
  settlementId: number | null;
  label: string | null;
}

export interface HistoricalEventView {
  id: number;
  type: string;
  tick: number;
  year: number;
  season: string;
  dayOfSeason: number;
  peopleIds: number[];
  humanIds: number[];
  witnessIds: number[];
  place: HistoricalEventPlace | null;
  cause: string | null;
  consequences: string[];
  beliefEffects: string[];
  relationshipEffects: string[];
  summary: string;
  source: HistoricalEventSource;
  /** ext: r5 C-HISTORY — readable labels added by the sim view, when known. */
  humanNames?: Record<string, string>;
  peopleNames?: Record<string, string>;
}

/** Query accepted by GET /api/worlds/:id/history. */
export interface HistoryQuery {
  from?: number;
  to?: number;
  peopleId?: number;
  humanId?: number;
  limit?: number;
}
