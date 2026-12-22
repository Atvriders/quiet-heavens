/** P6.4 Creator-only Murmur rendering helpers (violet shadow, ripple, dissolve). */

/** A bright rim separates the translucent violet from dark water. */
export const MURMUR_INK = { shadow: '#6b4fa3', rim: '#ce8bff', light: '#922edaaf' };
export const RIPPLE_MS = 1600;
export const DISSOLVE_MS = 1200;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** True when the user asked the system for reduced motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/** A perceived whisper ripples outward; a dissolved one fades where it fell. */
export function rippleLifetimeMs(perceived: boolean): number {
  return perceived ? RIPPLE_MS : DISSOLVE_MS;
}

export function rippleProgress(ageMs: number): number {
  return clamp01(ageMs / RIPPLE_MS);
}

/** Perceived: expanding ring, alpha falls to 0 at the end of its life. */
export function rippleAlpha(ageMs: number, reducedMotion = false): number {
  if (reducedMotion) return ageMs >= RIPPLE_MS ? 0 : 0.55;
  const p = rippleProgress(ageMs);
  return p >= 1 ? 0 : 0.8 * (1 - p);
}

export function rippleRadius(ageMs: number, reducedMotion = false): number {
  if (reducedMotion) return 12;
  return 4 + 20 * rippleProgress(ageMs);
}

/** Dissolved: no ring, only a shrinking fade. */
export function dissolveAlpha(ageMs: number, reducedMotion = false): number {
  if (reducedMotion) return ageMs >= DISSOLVE_MS ? 0 : 0.45;
  const p = clamp01(ageMs / DISSOLVE_MS);
  return p >= 1 ? 0 : 0.55 * (1 - p);
}

export function dissolveRadius(ageMs: number, reducedMotion = false): number {
  if (reducedMotion) return 10;
  return 6 + 6 * (1 - clamp01(ageMs / DISSOLVE_MS));
}
