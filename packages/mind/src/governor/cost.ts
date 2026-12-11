import type { ModelPrice } from '@qh/contracts';
import type { CompletionUsage } from '../providers/types.js';

/** C-BUDGET: dollars for a call, at the published prices (per million tokens). */
export function actualCost(usage: CompletionUsage, price: ModelPrice): number {
  const input = (usage.inputTokens - usage.cachedInputTokens - usage.cacheWriteTokens) * price.inPerM;
  const cached = usage.cachedInputTokens * price.cachedInPerM;
  const written = usage.cacheWriteTokens * price.cacheWritePerM;
  const output = (usage.outputTokens + usage.reasoningTokens) * price.outPerM;
  return (input + cached + written + output) / 1e6;
}

/** C-BUDGET: the estimate made before dispatch. */
export function estimateCost(price: ModelPrice, expectedInputTokens: number, expectedOutputTokens: number): number {
  return (expectedInputTokens * price.inPerM + expectedOutputTokens * price.outPerM) / 1e6;
}

export const DEFAULT_EXPECTED_INPUT_TOKENS = 1_200;
export const DEFAULT_EXPECTED_OUTPUT_TOKENS = 2_500;

/** Rolling 95th percentile of output tokens, per (model, kind), last 50 calls. */
export class OutputEstimator {
  private samples = new Map<string, number[]>();
  private inputs = new Map<string, number[]>();

  record(model: string, kind: string, outputTokens: number, inputTokens = 0): void {
    const key = `${model}|${kind}`;
    const list = this.samples.get(key) ?? [];
    list.push(outputTokens);
    if (list.length > 50) list.shift();
    this.samples.set(key, list);
    const ins = this.inputs.get(key) ?? [];
    ins.push(inputTokens);
    if (ins.length > 50) ins.shift();
    this.inputs.set(key, ins);
  }

  estimate(model: string, kind: string): number {
    const list = this.samples.get(`${model}|${kind}`);
    if (!list || list.length === 0) return DEFAULT_EXPECTED_OUTPUT_TOKENS;
    const sorted = [...list].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return sorted[idx]!;
  }

  inputEstimate(model: string, kind: string): number {
    const list = this.inputs.get(`${model}|${kind}`);
    if (!list || list.length === 0) return DEFAULT_EXPECTED_INPUT_TOKENS;
    return Math.max(200, Math.round(list.reduce((a, b) => a + b, 0) / list.length));
  }
}
