export type CovenantAction = string;
export type CovenantTarget =
  | { kind: 'landmark'; id: string }
  | { kind: 'resource'; resource: string }
  | { kind: 'item'; item: string }
  | { kind: 'human'; role?: string }
  | { kind: 'deity' }
  | { kind: 'any' }
  | { kind: 'place'; x: number; y: number; radius: number };
export interface CovenantRule {
  id: number; messageId: number; mode: 'FORBID' | 'REQUIRE'; action: CovenantAction; target: CovenantTarget;
  when?: { season?: string; everyNthDay?: number; timeOfDay?: 'day' | 'night' };
  frequency?: { perDays: number; min: number }; // REQUIRE only
  text: string;           // plain-English restatement shown in UI
  checkable: boolean;     // false → kept as a story only
  compiledBy: 'llm' | 'template'; confidence: number; // 0..1
}
