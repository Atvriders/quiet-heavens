export interface BeliefView {
  heardVoice: boolean; firstHeardTick: number | null; conception: string; stance: number; doubts: string[];
  faith: number; components: { T: number; A: number; X: number };
  awareness: 0 | 1 | 2 | 3; sightings: { sky: number | null; riverbed: number | null; summit: number | null };
  knownRules: Array<{ ruleId: number; fidelity: number }>;
  messenger: { messengerId: number | null; status: 'unaware' | 'heard' | 'follower' | 'rejecter' | 'undecided' };
  trustInVoice: number; // 0..1
  devotions: Array<{ deityId: number; devotion: number }>;
}
