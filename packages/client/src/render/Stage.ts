// The eval-free polyfills: the app's CSP forbids unsafe-eval (O-FIRSTRUN §7).
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics } from 'pixi.js';
import { BIOMES, type AnimalView, type HumanView, type MurmurView, type StaticMap, type StructureView, type WeatherNow } from '@qh/contracts';
import { actionGlyph, clothingColor, figureScale, hairColor, skinColor } from './humans.js';
import { structureAlpha, structureLook } from './structures.js';
import { dissolveAlpha, dissolveRadius, MURMUR_VIOLET, prefersReducedMotion, rippleAlpha, rippleLifetimeMs, rippleRadius } from './murmur.js';

export const TILE_W = 64;
export const TILE_H = 32;

const COLORS: Record<string, number> = {
  ocean: 0x101f3a, shallows: 0x22496b, beach: 0xd6c69a, grass: 0x7f9a5a, forest: 0x4f7a4c,
  dense_forest: 0x345c3d, scrub: 0x969a66, desert: 0xceb87c, hills: 0x8c8578, mountain: 0x787468,
  peak: 0xe4e4e8, river: 0x4a7ba8, ford: 0x7aa6c4, lake: 0x3c6f9e, marsh: 0x5c7c5c,
};

export function iso(sx: number, sy: number): [number, number] {
  return [(sx - sy) * (TILE_W / 2), (sx + sy) * (TILE_H / 2)];
}

/** The Pixi world stage: terrain, water, animals, landmarks, weather. */
export class Stage {
  private app = new Application();
  private world = new Container();
  private terrain = new Graphics();
  private animals = new Graphics();
  private humans = new Graphics();
  private selection = new Graphics();
  private landmarks = new Graphics();
  private structures = new Graphics();
  private murmurLayer = new Graphics();
  private ripples: Array<{ x: number; y: number; perceived: boolean; startedAt: number }> = [];
  private murmurData: MurmurView | null = null;
  private structuresData: StructureView[] = [];
  private weatherFx = new Graphics();
  private nightOverlay = new Graphics();
  private droughtOverlay = new Graphics();
  private map: StaticMap | null = null;
  private weather: WeatherNow | null = null;
  private animalsData: AnimalView[] = [];
  private humansData: HumanView[] = [];
  private selectedId: number | null = null;
  private followedId: number | null = null;
  private onTile: ((x: number, y: number) => void) | null = null;
  private onHuman: ((id: number) => void) | null = null;
  private downAt: { x: number; y: number } | null = null;
  private drag: { x: number; y: number; wx: number; wy: number } | null = null;
  private rainPhase = 0;
  private destroyed = false;

  async mount(host: HTMLElement): Promise<void> {
    await this.app.init({ background: '#0b0f1f', resizeTo: host, antialias: true, resolution: window.devicePixelRatio || 1 });
    if (this.destroyed) {
      this.app.destroy();
      return;
    }
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.world.addChild(this.terrain, this.landmarks, this.structures, this.animals, this.humans, this.selection, this.murmurLayer, this.weatherFx, this.nightOverlay, this.droughtOverlay);
    this.app.ticker.add(() => this.animate());
    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, wx: this.world.x, wy: this.world.y };
      this.downAt = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('click', (e) => {
      if (!this.downAt) return;
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (moved > 6 || !this.map) return;
      const tile = this.tileAt(e.clientX, e.clientY);
      if (!tile) return;
      const picked = this.humansData.find((h) => h.x === tile[0] && h.y === tile[1]);
      if (picked) this.onHuman?.(picked.id);
      else this.onTile?.(tile[0], tile[1]);
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.world.x = this.drag.wx + (e.clientX - this.drag.x);
      this.world.y = this.drag.wy + (e.clientY - this.drag.y);
    });
    window.addEventListener('pointerup', () => (this.drag = null));
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const next = Math.min(3, Math.max(0.4, this.world.scale.x * factor));
        this.world.scale.set(next);
      },
      { passive: false },
    );
  }

  setMap(map: StaticMap): void {
    this.map = map;
    this.drawTerrain();
    this.drawLandmarks();
    this.centre();
    this.drawNight();
  }

  setWeather(w: WeatherNow): void {
    this.weather = w;
    this.drawNight();
    this.droughtOverlay.clear();
    if (w.day.regime === 'drought' || w.day.regime === 'dry') {
      this.droughtOverlay.rect(-5000, -5000, 10000, 10000).fill({ color: 0x8a6a2a, alpha: 0.10 });
    }
    void this.weatherFx;
  }

  setMurmur(view: MurmurView | null): void {
    this.murmurData = view;
  }

  /** P6.4: a whisper just landed on this target (Creator-only ripple or dissolve). */
  murmurWhisper(targetId: number, perceived: boolean): void {
    const h = this.humansData.find((x) => x.id === targetId && x.alive);
    if (!h) return;
    this.ripples.push({ x: h.x, y: h.y, perceived, startedAt: performance.now() });
    if (this.ripples.length > 12) this.ripples = this.ripples.slice(-12);
  }

  setStructures(list: StructureView[]): void {
    this.structuresData = list;
    this.drawStructures();
  }

  setHumans(list: HumanView[]): void {
    this.humansData = list;
    this.drawHumans();
    if (this.followedId !== null) {
      const f = list.find((h) => h.id === this.followedId);
      if (f) this.centreOn(f.x, f.y);
    }
  }

  select(id: number | null): void {
    this.selectedId = id;
    this.drawHumans();
  }

  follow(id: number | null): void {
    this.followedId = id;
  }

  onTileClick(cb: (x: number, y: number) => void): void {
    this.onTile = cb;
  }

  onHumanClick(cb: (id: number) => void): void {
    this.onHuman = cb;
  }

  /** Screen point → tile coordinates (inverse of the isometric projection). */
  /** Canvas-relative pixels of a tile centre (for DOM bubbles over the map). */
  screenFor(tx: number, ty: number): { x: number; y: number } | null {
    if (!this.map) return null;
    const [ix, iy] = iso(tx + 0.5, ty + 0.5);
    return {
      x: this.world.x + ix * this.world.scale.x,
      y: this.world.y + iy * this.world.scale.y,
    };
  }

  tileAt(clientX: number, clientY: number): [number, number] | null {
    if (!this.map) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const wx = (clientX - rect.left - this.world.x) / this.world.scale.x;
    const wy = (clientY - rect.top - this.world.y) / this.world.scale.y;
    const x = Math.floor(wx / TILE_W + wy / TILE_H);
    const y = Math.floor(wy / TILE_H - wx / TILE_W);
    if (x < 0 || y < 0 || x >= this.map.size || y >= this.map.size) return null;
    return [x, y];
  }

  centreOn(tx: number, ty: number): void {
    const [cx, cy] = iso(tx, ty);
    this.world.x = this.app.renderer.width / 2 - cx * this.world.scale.x;
    this.world.y = this.app.renderer.height / 2 - cy * this.world.scale.y;
  }

  setAnimals(list: AnimalView[]): void {
    this.animalsData = list;
    this.drawAnimals();
  }

  centre(): void {
    if (!this.map) return;
    const n = this.map.size;
    const [cx, cy] = iso(n / 2, n / 2);
    this.world.x = this.app.renderer.width / 2 - cx * this.world.scale.x;
    this.world.y = this.app.renderer.height / 2 - cy * this.world.scale.y;
  }

  private drawTerrain(): void {
    if (!this.map) return;
    const map = this.map;
    const biomes = Uint8Array.from(atob(map.biomes), (c) => c.charCodeAt(0));
    const elevation = Uint8Array.from(atob(map.elevation), (c) => c.charCodeAt(0));
    this.terrain.clear();
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        const name = BIOMES[biomes[y * map.size + x] ?? 0] ?? 'ocean';
        const base = COLORS[name] ?? 0x333333;
        const shade = 0.72 + 0.45 * ((elevation[y * map.size + x] ?? 0) / 255);
        const color = shadeColor(base, shade);
        const [sx, sy] = iso(x, y);
        this.terrain
          .poly([sx, sy - TILE_H / 2, sx + TILE_W / 2, sy, sx, sy + TILE_H / 2, sx - TILE_W / 2, sy])
          .fill({ color });
      }
    }
    this.terrain.poly([]);
  }

  private drawLandmarks(): void {
    if (!this.map) return;
    this.landmarks.clear();
    for (const l of this.map.landmarks) {
      const [x, y] = iso(l.x, l.y);
      this.landmarks.poly([x, y - 14, x + 12, y, x, y + 14, x - 12, y]).fill({ color: 0xe0c372, alpha: 0.95 });
      this.landmarks.circle(x, y - 18, 3).fill({ color: 0xfff2c0 });
    }
    for (const [fx, fy] of this.map.fords) {
      const [x, y] = iso(fx, fy);
      this.landmarks.poly([x, y - 6, x + 10, y, x, y + 6, x - 10, y]).fill({ color: 0xe8f4ff, alpha: 0.9 });
    }
    const [mx, my] = iso(this.map.meadow[0], this.map.meadow[1]);
    this.landmarks.circle(mx, my, 5).fill({ color: 0xc4553a, alpha: 0.9 });
  }

  private drawHumans(): void {
    this.humans.clear();
    this.selection.clear();
    for (const h of this.humansData) {
      if (!h.alive) continue;
      const [x, y] = iso(h.x, h.y);
      const s = figureScale(h);
      const skin = skinColor(h);
      const hair = hairColor(h);
      const cloth = clothingColor(h);
      // body
      this.humans.ellipse(x, y - 6 * s, 4 * s, 6.5 * s).fill({ color: cloth });
      // head + hair
      this.humans.circle(x, y - 14 * s, 3.2 * s).fill({ color: skin });
      this.humans.ellipse(x, y - 16.4 * s, 3.2 * s, 1.8 * s).fill({ color: hair });
      // legs
      this.humans.rect(x - 2.4 * s, y - 1, 1.6 * s, 4 * s).fill({ color: 0x3b332c });
      this.humans.rect(x + 0.8 * s, y - 1, 1.6 * s, 4 * s).fill({ color: 0x3b332c });
      if (h.id === this.selectedId) {
        this.selection.ellipse(x, y + 2, 11, 6).stroke({ color: 0xffe9a8, width: 2 });
        this.selection.circle(x, y - 26, 2).fill({ color: 0xffe9a8 });
      }
      if (h.id === this.followedId) {
        this.selection.ellipse(x, y + 2, 15, 8).stroke({ color: 0x8fd7ff, width: 1.5 });
      }
      void actionGlyph;
    }
  }

  private drawStructures(): void {
    this.structures.clear();
    for (const s of this.structuresData) {
      const [x, y] = iso(s.x, s.y);
      const look = structureLook(s.kind);
      const alpha = structureAlpha(s);
      switch (look.shape) {
        case 'round':
          this.structures.ellipse(x, y - 2, look.sx, look.sy).fill({ color: look.color, alpha });
          break;
        case 'triangle':
          this.structures
            .poly([x, y - look.sy * 1.8, x + look.sx, y, x - look.sx, y])
            .fill({ color: look.color, alpha });
          break;
        case 'diamond':
          this.structures
            .poly([x, y - look.sy, x + look.sx, y, x, y + look.sy, x - look.sx, y])
            .fill({ color: look.color, alpha });
          break;
        case 'line':
          this.structures.rect(x - look.sx / 2, y - look.sy / 2, look.sx, look.sy).fill({ color: look.color, alpha });
          break;
        default:
          this.structures.rect(x - look.sx / 2, y - look.sy, look.sx, look.sy).fill({ color: look.color, alpha });
      }
    }
  }

  private drawAnimals(): void {
    this.animals.clear();
    for (const a of this.animalsData) {
      const [x, y] = iso(a.x, a.y);
      const color = a.kind === 'deer' ? 0xc9a06a : a.kind === 'goat' ? 0xdedad0 : 0x8b8f96;
      this.animals.circle(x, y - 4, 3).fill({ color });
    }
  }

  private drawNight(): void {
    this.nightOverlay.clear();
    if (!this.weather) return;
    if (this.weather.isNight) {
      this.nightOverlay.rect(-5000, -5000, 10000, 10000).fill({ color: 0x060a1e, alpha: 0.38 });
      if (this.map) {
        for (const s of this.map.stars.slice(0, 220)) {
          const x = (s.x - 0.5) * this.app.renderer.width * 1.6;
          const y = (s.y - 0.5) * this.app.renderer.height * 1.6;
          this.nightOverlay.circle(x, y, s.sigil ? 1.8 : 0.9).fill({ color: s.sigil ? 0xfff0b0 : 0xdfe6ff, alpha: 0.9 });
        }
      }
    }
  }

  private animate(): void {
    this.drawMurmur();
    const sky = this.weather?.day.sky;
    this.weatherFx.clear();
    if (sky === 'rain' || sky === 'storm' || sky === 'snow') {
      this.rainPhase = (this.rainPhase + 1) % 1000;
      const w = this.app.renderer.width;
      const h = this.app.renderer.height;
      const snow = sky === 'snow';
      const color = snow ? 0xffffff : 0x9cc4ee;
      for (let i = 0; i < 90; i++) {
        const x = ((i * 97 + this.rainPhase * (snow ? 1 : 9)) % (w + 40)) - 20;
        const y = ((i * 53 + this.rainPhase * (snow ? 2 : 14)) % (h + 40)) - 20;
        if (snow) this.weatherFx.circle(x, y, 1.8).fill({ color, alpha: 0.7 });
        else this.weatherFx.rect(x, y, 1, 10).fill({ color, alpha: 0.55 });
      }
    }
    if (sky === 'fog') {
      this.weatherFx.rect(-5000, -5000, 10000, 10000).fill({ color: 0xcfd6dc, alpha: 0.12 });
    }
    if (sky === 'storm' && Math.random() < 0.02) {
      this.weatherFx.rect(-5000, -5000, 10000, 10000).fill({ color: 0xffffff, alpha: 0.18 });
    }
  }

  /** P6.4: the violet shadow near its current target, and each whisper's ripple or dissolve. */
  private drawMurmur(): void {
    this.murmurLayer.clear();
    const now = performance.now();
    const reduced = prefersReducedMotion();
    const recent = this.murmurData?.recent ?? [];
    const last = recent[recent.length - 1];
    if (this.murmurData?.awake && last) {
      const target = this.humansData.find((h) => h.id === last.targetId && h.alive);
      if (target) {
        const [x, y] = iso(target.x + 0.3, target.y + 0.3);
        const sway = reduced ? 0 : Math.sin(now / 900) * 1.5;
        this.murmurLayer.ellipse(x + sway, y - 2, 9, 5).fill({ color: MURMUR_VIOLET, alpha: 0.28 });
        this.murmurLayer.circle(x + sway, y - 5, 2).fill({ color: MURMUR_VIOLET, alpha: 0.55 });
      }
    }
    this.ripples = this.ripples.filter((r) => now - r.startedAt < rippleLifetimeMs(r.perceived));
    for (const r of this.ripples) {
      const age = now - r.startedAt;
      const [x, y] = iso(r.x, r.y);
      if (r.perceived) {
        const alpha = rippleAlpha(age, reduced);
        if (alpha > 0) this.murmurLayer.circle(x, y, rippleRadius(age, reduced)).stroke({ color: MURMUR_VIOLET, width: 2, alpha });
      } else {
        const alpha = dissolveAlpha(age, reduced);
        if (alpha > 0) this.murmurLayer.circle(x, y, dissolveRadius(age, reduced)).fill({ color: MURMUR_VIOLET, alpha });
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    try {
      this.app.destroy(true);
    } catch {
      /* already gone */
    }
  }
}

function shadeColor(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}
