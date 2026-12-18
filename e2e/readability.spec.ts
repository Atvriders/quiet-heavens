// LOCKED FILE (Quiet Heavens round 2, written by Claude 2026-12-18). Copy it into the repo byte-for-byte.
// v1.0.0 shipped a header "Log out" button at 1.02:1 contrast and world names at 1.36:1. axe passed because both sit
// on gradient backgrounds, where axe reports contrast as "incomplete" instead of failing. This spec measures every
// enabled button and link against the worst colour of whatever is behind it (gradient stops included), and checks
// that no control is clipped out of reach at common laptop sizes.
import { expect, test, type Page } from '@playwright/test';
import { apiSession } from './helpers/setup';

const BASE = 'http://127.0.0.1:3160';

type Offender = { text: string; fg: string; bg: string; ratio: number; need: number };

/** WCAG 2.x contrast of every visible, enabled button and link, against the worst colour behind it. */
async function lowContrast(page: Page): Promise<Offender[]> {
  return page.evaluate(() => {
    const parse = (s: string): number[][] =>
      [...s.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number));
    const lum = (c: number[]): number => {
      const [r, g, b] = c.slice(0, 3).map((x) => {
        const v = x / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: number[], b: number[]): number => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    const behind = (el: Element): number[][] => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const stops = parse(cs.backgroundImage).filter((c) => (c[3] ?? 1) >= 0.5);
        const color = parse(cs.backgroundColor)[0];
        const solid = color && (color[3] ?? 1) >= 0.5 ? [color] : [];
        if (stops.length || solid.length) return [...stops, ...solid];
      }
      return [[255, 255, 255]];
    };
    const out: Offender[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href]')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || (el as HTMLButtonElement).disabled) continue;
      if (!el.textContent?.trim()) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const fg = parse(cs.color)[0]!;
      const size = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      const worst = Math.min(...behind(el).map((b) => ratio(fg, b)));
      if (worst < need) {
        out.push({ text: el.textContent.trim().slice(0, 40), fg: cs.color, bg: JSON.stringify(behind(el)), ratio: Math.round(worst * 100) / 100, need });
      }
    }
    return out;
  });
}

/** Buttons that are off-screen sideways without a horizontally scrolling row to reach them. */
async function clippedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left >= 0 && r.right <= window.innerWidth + 0.5) continue;
      let reachable = false;
      for (let e = el.parentElement; e; e = e.parentElement) {
        const ox = getComputedStyle(e).overflowX;
        if (e.scrollWidth > e.clientWidth + 1 && (ox === 'auto' || ox === 'scroll')) {
          reachable = true;
          break;
        }
      }
      if (!reachable) out.push(el.textContent?.trim() || el.getAttribute('aria-label') || '(button)');
    }
    return out;
  });
}

test.describe('readability (round 2, locked)', () => {
  for (const size of [{ width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
    test(`controls are readable and reachable at ${size.width}x${size.height}`, async ({ page, request, context }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(size);
      await apiSession(request, context, BASE);
      const created = await request.post(`${BASE}/api/worlds`, {
        headers: { origin: BASE },
        data: { config: { name: `Readable ${size.width}`, seed: 3, size: 'S' } },
      });
      expect(created.status()).toBe(201);
      const worldId = ((await created.json()) as { id: string }).id;

      await page.goto('/');
      await expect(page.getByRole('link', { name: `Readable ${size.width}` })).toBeVisible();
      expect(await lowContrast(page), 'worlds page').toEqual([]);

      await page.goto(`/worlds/${worldId}`);
      await expect(page.getByTestId('world-canvas')).toBeVisible();
      expect(await lowContrast(page), 'world view').toEqual([]);
      expect(await clippedButtons(page), 'world view').toEqual([]);
    });
  }
});
