import { refugeAt } from './structures.js';
import { nextShot, subject, type Shot } from './director.js';
// Pixi's eval-free implementation is needed by the self-hosted CSP.
import 'pixi.js/unsafe-eval';
import { Application, RenderContainer, type CanvasRenderer } from 'pixi.js';
import {
  calendarAt,
  type AnimalView,
  type HumanView,
  type MessageView,
  type SimEvent,
  type SceneMsg,
  type MurmurView,
  type StaticMap,
  type StructureView,
  type WeatherNow,
} from '@qh/contracts';
import { Camera, foot, cameraSeat, motionResolution, writingRate, writingResolution } from './camera.js';
import { Island } from './island.js';
import { prefersReducedMotion } from './murmur.js';
import { interpolate } from './scene.js';
import { clamp, type XY } from './paint.js';

export { iso, TILE_W, TILE_H } from './camera.js';

/** Pixi owns the canvas, timing and resize lifecycle. The custom vector pass
 * also works on hosts with WebGL disabled. There are no image or font fetches. */
export class Stage {
  private app = new Application<CanvasRenderer>();
  private camera = new Camera();
  private island?: Island;
  private life = new AbortController();
  private resize?: ResizeObserver;
  private ready = false;
  private placing?: { radius: number; at: XY; hover: XY | null; select: (xy: XY | null) => void };

  private canPlace([x, y]: XY) {
    const land = this.island?.land;
    const t = land?.tiles[y * land.map.size + x];
    return !!t && !['ocean', 'shallows', 'lake', 'river'].includes(t.biome);
  }

  chooseWonder(radius: number, select: (xy: XY | null) => void) {
    const cam = this.camera;
    const start = cam.tile(cam.width / 2, cam.height / 2) ?? this.island?.land.map.meadow ?? [0, 0];
    const state: NonNullable<Stage['placing']> = { radius, at: start, hover: null, select };
    this.placing = state;
    const keys = (e: KeyboardEvent) => {
      const directions: Record<string, XY> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const d = directions[e.key];
      if (!d || !this.island) return;
      e.preventDefault();
      const bound = (v: number) => clamp(v, 0, cam.size - 1);
      state.at = [bound(state.at[0] + d[0]), bound(state.at[1] + d[1])];
      state.hover = null;
      select(this.canPlace(state.at) ? state.at : null);
      const pt = cam.project(...state.at);
      if (pt.x < 48 || pt.y < 120 || pt.x > cam.width - 48 || pt.y > cam.height - 70)
        this.centreOn(...state.at);
    };
    window.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('keydown', keys, true);
      this.placing = undefined;
    };
  }

  private drawPlacement(ctx: CanvasRenderingContext2D) {
    const state = this.placing;
    if (!state) return;
    const at = state.hover ?? state.at,
      point = this.camera.project(...at),
      r = state.radius * this.camera.scale;
    const good = this.canPlace(at);
    ctx.beginPath();
    ctx.ellipse(point.x, point.y, Math.SQRT2 * 32 * r, Math.SQRT2 * 16 * r, 0, 0, Math.PI * 2);
    ctx.fillStyle = good ? '#f9e9a133' : '#e6464538';
    ctx.fill();
    ctx.strokeStyle = '#10293d';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = good ? '#fff4a9' : '#ff8366';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  }
  private onTile?: (x: number, y: number, siteId?: number) => void;
  private onHuman?: (id: number) => void;
  private waterTiles: XY[] = [];
  private watch = false;
  private scenes: (Shot & { event: SimEvent })[] = [];
  onMapFrame?: (x: number, y: number, scale: number) => void;
  onShot?: (event: SimEvent) => void;
  private cuts: number[] = [];
  private lastCut = 0;
  private lastLocations = new Map<number, XY>();
  private speakerFrame?: { id: number; seat: XY };
  private selected: number | null = null;
  private followed: number | null = null;
  private tick = 0;
  private reduced = false;
  private lastFrame = 0;
  private firstGroup = true;
  private dragged = false;
  private pointers = new Map<number, XY>();

  async mount(host: HTMLElement) {
    const signal = this.life.signal;
    await this.app.init({
      preference: 'canvas',
      width: host.clientWidth,
      height: host.clientHeight,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      background: '#194f66',
      autoStart: false,
    });
    if (signal.aborted) {
      this.app.destroy(true);
      return;
    }
    this.ready = true;
    const canvas = this.app.canvas;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.setAttribute(
      'aria-label',
      'Island. Drag to pan. Scroll to zoom. Home shows the island. M returns to the meadow.',
    );
    host.appendChild(canvas);
    const size = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      this.camera.resize(host.clientWidth, host.clientHeight);
      this.app.renderer.resize(host.clientWidth, host.clientHeight);
    };
    size();
    this.resize = new ResizeObserver(size);
    this.resize.observe(host);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = prefersReducedMotion();
    motion.addEventListener(
      'change',
      () => {
        this.reduced = motion.matches;
      },
      { signal },
    );
    this.app.stage.addChild(
      new RenderContainer(() => {
        if (!this.island) return;
        const now = performance.now(),
          dt = clamp(now - this.lastFrame, 1, 90);
        this.lastFrame = now;
        const cam = this.camera;
        if (this.watch && this.scenes.length && !this.pointers.size) {
          const shot = nextShot(this.scenes, now, this.lastCut, this.cuts);
          if (shot) {
            this.lastCut = now;
            this.cuts = [...this.cuts.slice(-1), shot.id];
            this.scenes = this.scenes.filter((s) => s.id !== shot.id && s.at >= now - 22000);
            const current = this.island.tracks.get(shot.id);
            cam.focus(current?.x ?? shot.x, (current?.y ?? shot.y) - 18, 2.3);
            this.onShot?.(shot.event);
            this.app.canvas.dataset.scene = shot.kind;
            this.app.canvas.dataset.sceneSeq = String(shot.seq);
          } else if (now - this.lastCut >= 8500) {
            this.scenes = this.scenes.filter((s) => s.at >= now - 22000);
          }
        }
        const track = this.island.tracks.get(this.speakerFrame?.id ?? this.followed ?? -1);
        const [focusX, focusY] = this.speakerFrame?.seat ?? [cam.width / 2, cam.height / 2];
        if (track && !this.pointers.size) {
          const p = interpolate(track, now, this.reduced);
          const a = this.reduced ? 1 : 1 - Math.exp(-dt / 145);
          const x = focusX - cam.scale * p.x,
            y = focusY - cam.scale * (p.y - (this.speakerFrame ? 21 : 12));
          cam.x = Math.abs(x - cam.x) < 0.02 ? x : cam.x + (x - cam.x) * a;
          cam.y = Math.abs(y - cam.y) < 0.02 ? y : cam.y + (y - cam.y) * a;
        }
        cam.update(dt, this.reduced);
        this.onMapFrame?.(cam.x, cam.y, cam.scale);
        const system = this.app.renderer.canvasContext;
        const ctx = system.activeContext as unknown as CanvasRenderingContext2D;
        ctx.save();
        const dpr = system.activeResolution;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const [shakeX, shakeY] = this.island.effects.shake(now, this.reduced);
        const { x, y } = cam;
        cam.x += shakeX;
        cam.y += shakeY;
        try {
          this.island.draw(
            ctx,
            cam,
            now,
            this.reduced,
            calendarAt(this.tick),
            dpr,
            this.writingTimer != null,
          );
        } finally {
          cam.x = x;
          cam.y = y;
        }
        this.drawPlacement(ctx);
        ctx.restore();
      }),
    );
    canvas.addEventListener(
      'pointerleave',
      () => {
        if (this.placing) this.placing.hover = null;
      },
      { signal },
    );
    // Resize before the render pass, at most once down and once up per gesture.
    const native = this.app.renderer.resolution;
    let slowFrames = 0,
      cost = 0;
    this.app.ticker.add((ticker) => {
      const cam = this.camera;
      if (!cam.moving || this.reduced) slowFrames = 0;
      else if (ticker.elapsedMS >= 30) slowFrames++;
      const writing = performance.now() < this.writingUntil;
      // Only a picture that nothing holds back shows what one costs here.
      if (!cam.moving && !writing) cost += (Math.min(ticker.elapsedMS, 400) - cost) * 0.2;
      const res = Math.min(
        motionResolution(native, cam.moving, slowFrames),
        writingResolution(native, writing, cost),
      );
      if (this.app.renderer.resolution !== res) {
        this.app.renderer.resize(cam.width, cam.height, res);
        canvas.style.width = cam.width + 'px';
        canvas.style.height = cam.height + 'px';
      }
    });
    this.controls(canvas, signal);
    this.app.start();
  }

  private controls(canvas: HTMLCanvasElement, signal: AbortSignal) {
    const cam = this.camera;
    const relative = (e: MouseEvent): XY => {
      const rect = canvas.getBoundingClientRect();
      return [e.clientX - rect.left, e.clientY - rect.top];
    };
    const hit = (x: number, y: number) =>
      this.island?.atPoint((x - cam.x) / cam.scale, (y - cam.y) / cam.scale, cam.scale);
    const pointers = this.pointers;
    let distance = 0;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0) return;
        distance = 0;
        pointers.set(e.pointerId, relative(e));
        this.dragged = pointers.size > 1;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const last = pointers.get(e.pointerId);
        const [x, y] = relative(e);
        if (!last) {
          if (this.placing) {
            this.placing.hover = cam.tile(x, y);
            canvas.style.cursor =
              this.placing.hover && this.canPlace(this.placing.hover) ? 'crosshair' : 'not-allowed';
            return;
          }
          canvas.style.cursor = hit(x, y) != null ? 'pointer' : 'grab';
          return;
        }
        const [u, v] = last;
        distance += Math.hypot(x - u, y - v);
        if (distance > 5) this.dragged = true;
        const second = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
        pointers.set(e.pointerId, [x, y]);
        if (second) {
          const [a, b] = second;
          cam.zoom(
            (x + a) / 2,
            (y + b) / 2,
            Math.hypot(x - a, y - b) / Math.max(1, Math.hypot(u - a, v - b)),
          );
        } else if (this.dragged) cam.pan(x - u, y - v);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (!pointers.delete(e.pointerId)) return;
        canvas.style.cursor = 'grab';
        if (this.dragged || e.detail > 1) return;
        const [x, y] = relative(e);
        if (this.placing) {
          const at = cam.tile(x, y);
          if (at) this.placing.at = at;
          this.placing.hover = null;
          this.placing.select(at && this.canPlace(at) ? at : null);
          return;
        }
        const picked = hit(x, y);
        if (picked != null) {
          this.onHuman?.(picked);
          return;
        }
        const tile = cam.tile(x, y);
        const site = refugeAt(this.buildings, (x - cam.x) / cam.scale, (y - cam.y) / cam.scale);
        if (tile) this.onTile?.(...tile, site?.id);
        else if (site) this.onTile?.(site.x, site.y, site.id);
      },
      { signal },
    );
    canvas.addEventListener('lostpointercapture', (e) => pointers.delete(e.pointerId), { signal });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.island) return;
        e.preventDefault();
        cam.zoom(
          ...relative(e),
          Math.exp(clamp(-e.deltaY * (e.deltaMode === 0 ? 0.002 : 0.04), -0.45, 0.45)),
        );
      },
      { passive: false, signal },
    );
    canvas.addEventListener(
      'dblclick',
      (e) => {
        const [x, y] = relative(e);
        const target = this.island?.tracks.get(hit(x, y) ?? -1);
        if (target) cam.focus(target.x, target.y - 19, 4.3);
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          !this.island ||
          e.defaultPrevented ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          (e.target as Element | null)?.closest?.('input,textarea,select,[contenteditable], [role="dialog"]')
        )
          return;
        const { meadow } = this.island.land.map;
        switch (e.code) {
          case 'Home':
          case 'Digit0':
            cam.focus(0, cam.size * 16, cam.overview);
            break;
          case 'KeyM': {
            const [x, y] = foot(...meadow);
            cam.focus(x, y - 18, 1.95);
            break;
          }
          case 'Equal':
          case 'NumpadAdd':
            cam.zoom(cam.width / 2, cam.height / 2, 1.32);
            break;
          case 'Minus':
          case 'NumpadSubtract':
            cam.zoom(cam.width / 2, cam.height / 2, 1 / 1.32);
            break;
          case 'ArrowLeft':
            cam.pan(72, 0);
            break;
          case 'ArrowRight':
            cam.pan(-72, 0);
            break;
          case 'ArrowUp':
            cam.pan(0, 72);
            break;
          case 'ArrowDown':
            cam.pan(0, -72);
            break;
          default:
            return;
        }
        e.preventDefault();
      },
      { signal },
    );
  }

  receive(msg: Record<string, unknown>) {
    if (msg.t === 'hello') this.tick = (msg.world as { tick: number }).tick ?? 0;
    if (msg.t === 'stats') this.tick = (msg.stats as { tick: number }).tick;
    if (msg.t === 'delta' && typeof msg.tick === 'number') this.tick = msg.tick;
    if (msg.t === 'event') {
      const ev = msg.event as SimEvent,
        at = performance.now();
      this.island?.event(ev, at);
      const who = this.watch && subject(ev);
      if (who && who.id != null) {
        const id = who.id,
          p = this.island?.tracks.get(id),
          last = this.lastLocations.get(id);
        if (p || last)
          this.scenes = [
            ...this.scenes.slice(-31),
            {
              at,
              id,
              kind: ev.type,
              event: ev,
              seq: ev.seq,
              priority: who.priority,
              x: p?.x ?? last![0],
              y: p?.y ?? last![1],
            },
          ];
      }
    }
    if (msg.t === 'chat') {
      const { author, status } = msg.message as MessageView;
      if (author.kind === 'human' && status === 'delivered') {
        this.island?.speak(author.humanId, performance.now());
      }
    }
    if (msg.t === 'scene') this.island?.scene.merge(msg as unknown as SceneMsg);
  }
  setMap(map: StaticMap) {
    const fresh = !this.island || this.island.land.map.seed !== map.seed || this.camera.size !== map.size;
    this.island?.land.dispose();
    this.island = new Island(map);
    this.island.land.density = Math.min(window.devicePixelRatio || 1, 2);
    if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      try {
        this.island.land.prepareWith(
          new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' }),
        );
      } catch {
        // The same ground can be painted synchronously in older webviews.
      }
    }
    this.waterTiles = this.island.land.water
      .filter((t) => t.biome === 'river' || t.biome === 'ford')
      .map((t) => [t.sx, t.sy]);
    this.island.selected = this.selected;
    this.island.followed = this.followed;
    this.camera.size = map.size;
    if (fresh) {
      this.firstGroup = true;
      this.centre();
    }
  }
  setWeather(w: WeatherNow) {
    if (this.island) this.island.weather = w;
  }
  setMurmur(view: MurmurView | null) {
    if (this.island) this.island.murmur = view;
  }
  murmurWhisper(targetId: number, perceived: boolean) {
    this.island?.spark({ targetId, type: perceived ? 'ripple' : 'dissolve', start: performance.now() });
  }
  setStructures(list: StructureView[]) {
    if (this.island) this.island.structures = list;
  }
  setAnimals(list: AnimalView[]) {
    this.island?.herds(list, performance.now());
  }
  setHumans(list: HumanView[]) {
    const island = this.island;
    if (!island) return;
    if (this.watch) this.lastLocations = new Map([...island.tracks].map(([id, p]) => [id, [p.x, p.y]]));
    island.people(list, performance.now());
    if (this.firstGroup && island.humans.length) {
      this.firstGroup = false;
      const p = island.humans.find((h) => h.id === this.selected) ?? island.humans[0]!;
      const [x, y] = foot(p.x, p.y);
      this.camera.scale = island.humans.length > 16 ? 1.12 : 1.95;
      this.camera.centre(x, y - 18);
    }
  }
  select(id: number | null) {
    this.selected = id;
    if (this.island) this.island.selected = id;
  }
  follow(id: number | null) {
    this.followed = id;
    if (this.island) this.island.followed = id;
  }
  onTileClick(cb: (x: number, y: number, siteId?: number) => void) {
    this.onTile = cb;
  }
  onHumanClick(cb: (id: number) => void) {
    this.onHuman = cb;
  }
  // Leave room for layout and input dispatch between paints in the Voice.
  // The simulation and socket keep their normal cadence.
  private writingTimer?: number;
  private lastInput?: number;
  private writingUntil = 0;
  writing() {
    if (!this.ready) return;
    const now = performance.now();
    this.app.ticker.maxFPS = writingRate(now, this.lastInput);
    this.lastInput = now;
    this.writingUntil = now + 1500;
    window.clearTimeout(this.writingTimer);
    this.writingTimer = window.setTimeout(() => {
      this.writingTimer = undefined;
      this.lastInput = undefined;
      this.app.ticker.maxFPS = 0;
    }, 180);
  }
  frameSpeaker(id: number | null, covered: DOMRect[] = []) {
    this.speakerFrame = undefined;
    if (id == null) return;
    const cam = this.camera;
    const seat = cameraSeat(cam.width, cam.height, covered);
    this.speakerFrame = { id, seat };
    const p = this.island?.tracks.get(id);
    if (!p) return;
    const z = clamp(cam.scale, 2.55, 3.15);
    cam.focus(p.x + (cam.width / 2 - seat[0]) / z, p.y - 21 + (cam.height / 2 - seat[1]) / z, z);
  }
  appearanceFor(h: HumanView) {
    const scene = this.island?.scene,
      state = scene?.people.get(h.id);
    return { hue: scene?.hue(h.peopleId), mood: state?.mood, ill: state?.ill };
  }

  speaker(id: number) {
    const p = this.island?.speaker(id);
    const { x, y, scale } = this.camera;
    return p
      ? {
          x: Math.round(x + p.x * scale),
          y: Math.round(y + (p.y - p.height) * scale),
          selected: this.selected === id,
        }
      : null;
  }

  screenFor(tx: number, ty: number): { x: number; y: number } | null {
    if (!this.island) return null;
    // Older overlays pass tile centres, whereas speech bubbles use tile indices.
    return this.camera.project(Math.floor(tx), Math.floor(ty));
  }
  tileAt(clientX: number, clientY: number): XY | null {
    if (!this.island || !this.ready) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    return this.camera.tile(clientX - rect.left, clientY - rect.top);
  }
  watchEvents(on: boolean) {
    this.watch = on;
    this.cuts = [];
    this.scenes = [];
    this.lastCut = 0;
    this.lastLocations.clear();
    if (!on && this.ready) {
      delete this.app.canvas.dataset.scene;
      delete this.app.canvas.dataset.sceneSeq;
    }
  }
  view(kind: 'island' | 'person' | 'village', covered: DOMRect[]) {
    if (!this.island) return;
    const cam = this.camera;
    if (kind === 'island') {
      cam.focus(0, cam.size * 16, cam.overview);
      return;
    }
    let [x, y] = foot(...this.island.land.map.meadow);
    let z = 1.6;
    if (kind === 'person') {
      const p = this.island.tracks.get(this.selected ?? -1);
      if (!p) return;
      x = p.x;
      y = p.y;
      z = 3.6;
    } else {
      // Choose the most inhabited neighbourhood, even after a migration.
      const groups = new Map<string, { x: number; y: number; n: number }>();
      for (const h of this.island.humans) {
        const key = [Math.floor(h.x / 8), Math.floor(h.y / 8)].join();
        const g = groups.get(key) ?? { x: 0, y: 0, n: 0 };
        g.n++;
        g.x += h.x;
        g.y += h.y;
        groups.set(key, g);
      }
      const g = [...groups.values()].sort((a, b) => b.n - a.n)[0];
      if (g) [x, y] = foot(g.x / g.n, g.y / g.n);
    }
    const [u, v] = cameraSeat(cam.width, cam.height, covered);
    cam.focus(x + (cam.width / 2 - u) / z, y - 20 + (cam.height / 2 - v) / z, z);
  }
  get herds() {
    return this.island?.animals ?? [];
  }
  setWater(data: {
    flood?: import('@qh/contracts').FloodView | null;
    silt?: import('@qh/contracts').SiltView | null;
    lights?: import('@qh/contracts').LightView[];
  }) {
    const island = this.island;
    if (!island) return;
    island.water.update(data.flood, data.silt);
    if (data.lights !== undefined) island.guides = data.lights;
  }
  covered(x: number, y: number) {
    return (this.island?.water.depth(x, y) ?? -1) >= 0;
  }
  get zoom() {
    return this.camera.scale;
  }
  get map() {
    return this.island?.land.map;
  }
  get buildings() {
    return this.island?.structures ?? [];
  }
  workers(id: number) {
    const scene = this.island?.scene;
    return scene
      ? [...scene.people.values()]
          .filter((p) => p.aim?.kind === 'structure' && p.aim.id === id)
          .map((p) => p.id)
      : [];
  }
  buildingStatus(id: number) {
    return this.island?.scene.structures.get(id);
  }
  audible() {
    const cam = this.camera;
    const range = Math.min(460, cam.width / 2, cam.height / 2);
    const near = (x: number, y: number) =>
      range
        ? Math.max(
            0,
            1 -
              Math.hypot(cam.x + cam.scale * x - cam.width / 2, cam.y + cam.scale * y - cam.height / 2) /
                range,
          )
        : 0;
    let water = 0,
      fire = 0;
    for (const [x, y] of this.waterTiles) water = Math.max(water, near(x, y));
    if (this.island) {
      const scene = this.island.scene;
      for (const s of this.island.structures)
        if (scene.structures.get(s.id)?.lit) fire = Math.max(fire, near(...foot(s.x, s.y)));
      for (const f of scene.wildfires) fire = Math.max(fire, near(...foot(f.x, f.y)));
    }
    return { water, fire };
  }
  drawWater(c: CanvasRenderingContext2D, colour: string) {
    if (!this.island) return;
    const { x, y, scale } = this.camera;
    c.save();
    c.setTransform(scale, 0, 0, scale, x, y);
    c.fillStyle = colour;
    c.globalAlpha = 0.66;
    c.fill(this.island.land.stream);
    c.restore();
  }
  visit(tx: number, ty: number, covered: DOMRect[]) {
    const cam = this.camera,
      [x, y] = foot(tx, ty),
      [u, v] = cameraSeat(cam.width, cam.height, covered),
      z = 1.7;
    cam.focus(x + (cam.width / 2 - u) / z, y + (cam.height / 2 - v) / z, z);
  }
  centreOn(tx: number, ty: number) {
    this.camera.centre(...foot(tx, ty));
  }
  centre() {
    if (this.island) this.camera.fit();
  }
  destroy() {
    if (this.life.signal.aborted) return;
    this.life.abort();
    window.clearTimeout(this.writingTimer);
    this.resize?.disconnect();
    if (this.ready) this.app.destroy(true, { children: true });
    this.ready = false;
    this.island?.land.dispose();
    this.island = undefined;
  }
}
