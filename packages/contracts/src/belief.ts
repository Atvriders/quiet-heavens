// ext: r2 C-PERSECUTION §Recant
export type FollowerStatus = 'unaware' | 'heard' | 'follower' | 'rejecter' | 'undecided' | 'recanted';

export interface BeliefView {
  heardVoice: boolean; firstHeardTick: number | null; conception: string; stance: number; doubts: string[];
  faith: number; components: { T: number; A: number; X: number };
  awareness: 0 | 1 | 2 | 3; sightings: { sky: number | null; riverbed: number | null; summit: number | null };
  knownRules: Array<{ ruleId: number; fidelity: number }>;
  messenger: { messengerId: number | null; status: FollowerStatus };
  trustInVoice: number; // 0..1
  devotions: Array<{ deityId: number; devotion: number }>;
}
