import { Effects, gift, guidingLights, rainbow, shield } from './wonders.js';
import { Water, submerged, swim, band } from './water.js';
import type {
  AnimalView,
  LightView,
  Calendar,
  HumanView,
  SimEvent,
  SceneNode,
  MurmurView,
  StaticMap,
  StructureView,
  WeatherNow,
} from '@qh/contracts';
import {
  families,
  opacity as fade,
  herdPlaces,
  facing as lookAt,
  reflections,
  vegetation,
} from './readability.js';
import { building } from './architecture.js';
import { flame, phantom, Sky, sunlight } from './atmosphere.js';
import { foot, type Camera } from './camera.js';
import { figure } from './figures.js';
import { plant, populate, type Scenery } from './flora.js';
import { figureScale } from './humans.js';
import { footprint } from './structures.js';
import {
  MURMUR_INK,
  dissolveAlpha,
  dissolveRadius,
  rippleAlpha,
  rippleRadius,
  rippleLifetimeMs,
} from './murmur.js';
import { clamp, glow, line, oval, poly, surface, Stamps, type Brush, type XY } from './paint.js';
import { interpolate, Scene, spread, trackTo, type Track } from './scene.js';
import { Landscape, riverBand } from './terrain.js';
import { animal } from './wildlife.js';

type Hit = { id: number; x: number; y: number; r: number; height: number };
type Spark = {
  targetId?: number;
  position?: XY;
  type: 'memory' | 'voice' | 'herald' | 'signal' | 'ripple' | 'dissolve';
  start: number;
};
type Marks = { talk?: number; pray?: number };
import { DepthCache, inDepth, type Layer } from './depth.js';

export class Island {
  land: Landscape;
  water: Water;
  effects = new Effects();
  guides: LightView[] = [];
  scenery: Scenery[];
  scene = new Scene();
  weather: WeatherNow | null = null;
  murmur: MurmurView | null = null;
  humans: HumanView[] = [];
  animals: AnimalView[] = [];
  structures: StructureView[] = [];
  selected: number | null = null;
  followed: number | null = null;
  tracks = new Map<number, Track>();
  private wildlife = new Map<number, Track>();
  private stamps = new Stamps();
  private background?: { key: string; layers: Layer[]; shadows: number[] };
  private depth = new DepthCache();
  private shade?: { key: string; canvas: HTMLCanvasElement };

  private sky = new Sky();
  private hits: Hit[] = [];
  private refusals = new Map<number, { site: number; start: number }>();
  private occupants = new Map<number, HumanView>();

  private exchanges = new Map<string, { a: number; b: number; peace: boolean; until: number }>();
  private sparks: Spark[] = [];
  private marks = new Map<number, Marks>();
  private lastUpdate = 0;

  constructor(map: StaticMap) {
    this.land = new Landscape(map);
    this.water = new Water(this.land);
    this.scenery = populate(this.land);
  }

  people(list: HumanView[], now: number) {
    this.humans = list.filter((p) => p.alive);
    this.occupants = new Map(this.humans.map((p) => [p.id, p]));
    const duration = clamp(now - this.lastUpdate, 120, 460);
    this.lastUpdate = now;
    const next = new Map<number, Track>();
    for (const [id, p] of spread(this.humans)) {
      next.set(id, trackTo(this.tracks.get(id), p.x, p.y, now, duration, p.facing));
    }
    this.tracks = next;
    for (const id of this.marks.keys()) if (!next.has(id)) this.marks.delete(id);
  }

  herds(list: AnimalView[], now: number) {
    this.animals = list;
    const next = new Map<number, Track>();
    for (const a of list)
      next.set(a.id, trackTo(this.wildlife.get(a.id), ...foot(a.x, a.y), now, 380, a.id % 2 ? 1 : -1));
    this.wildlife = next;
  }

  speaker(id: number) {
    return this.hits.find((h) => h.id === id);
  }

  atPoint(x: number, y: number, zoom: number) {
    const candidates = this.hits
      .filter((hit) => {
        const dx = Math.abs(x - hit.x),
          dy = y - hit.y;
        return dx <= Math.max(hit.r, 5 / zoom) && dy <= 2 / zoom && dy >= -hit.height;
      })
      .sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x));
    if (!candidates.length) return null;
    const current = candidates.findIndex((h) => h.id === this.selected);
    return candidates[(current + 1) % candidates.length]!.id;
  }

  spark(s: Spark) {
    this.sparks.push(s);
    if (this.sparks.length > 24) this.sparks.shift();
  }

  speak(id: number, now: number) {
    this.marks.set(id, { ...this.marks.get(id), talk: now + 2900 });
  }

  event(event: SimEvent, now: number) {
    switch (event.type) {
      case 'human.argued':
      case 'relationship.reconciled': {
        const { a, b } = event;
        this.exchanges.set(Math.min(a, b) + '/' + Math.max(a, b), {
          a,
          b,
          peace: event.type === 'relationship.reconciled',
          until: now + 3000,
        });
        break;
      }
      case 'speech':
        this.speak(event.speakerId, now);
        break;
      case 'creator.reply':
        this.speak(event.humanId, now);
        break;
      case 'prayer':
        this.marks.set(event.humanId, { ...this.marks.get(event.humanId), pray: now + 3800 });
        break;
      case 'creator.message':
        for (const targetId of event.toIds) this.spark({ targetId, type: 'voice', start: now });
        break;
      case 'refuge.turned_away':
        this.refusals.set(event.humanId, { site: event.structureId, start: now });
        break;
      case 'human.died': {
        const track = this.tracks.get(event.humanId);
        if (track) this.spark({ position: [track.x, track.y], type: 'memory', start: now });
        break;
      }
      case 'human.born':
      case 'human.discovered':
        this.spark({ targetId: event.humanId, type: 'signal', start: now });
        break;
      case 'miracle':
        this.effects.add(event, now);
        break;
      case 'herald.delivered':
        if (event.perceived) this.spark({ targetId: event.targetId, type: 'herald', start: now });
        break;
      case 'sign.moved':
        this.spark({ position: foot(event.toX, event.toY), type: 'signal', start: now });
        break;
      case 'structure.built':
        this.spark({ position: foot(event.x, event.y), type: 'signal', start: now });
        break;
    }
  }

  private drawFlame(c: Brush, x: number, y: number, time: number) {
    c.save();
    c.translate(x, y - 20);
    const phase = Math.floor(time * 12) % 12;
    this.stamps.stamp(c, 'flame' + phase, 82, 94, 2, (b) => {
      b.translate(0, 20);
      flame(b, 0, 0, phase / 12);
    });
    c.restore();
  }
  draw(c: Brush, cam: Camera, now: number, reduced: boolean, cal: Calendar, dpr: number, writing = false) {
    const time = reduced ? 0 : now / 1000;
    const interactive = cam.moving || writing;
    const z = cam.scale,
      season = cal.season;
    const weather = this.weather;
    const light = weather ? sunlight(cal, weather) : { offset: 0, night: 0, wind: 1 };
    const layers: Layer[] = [];
    const lights: XY[] = [];
    const selected = this.selected,
      followed = this.followed;
    for (const [id, turn] of this.refusals) if (now - turn.start > 1700) this.refusals.delete(id);
    const admitted = new Set<number>();
    for (const site of this.structures) for (const id of site.refuge?.inside ?? []) admitted.add(id);
    const { ground, riders } = families(
      admitted.size ? this.humans.filter((h) => !admitted.has(h.id)) : this.humans,
      (id) => this.scene.people.get(id)?.carerId,
    );
    const actors = ground.map((h) => {
      const pos = interpolate(this.tracks.get(h.id)!, now, reduced);
      const refusal = this.refusals.get(h.id);
      const site = refusal && this.structures.find((s) => s.id === refusal.site);
      if (site && refusal && !reduced) {
        const [u, v] = foot(site.x, site.y);
        const t = clamp((now - refusal.start) / 1650);
        const d = clamp((t - 0.55) / 0.45);
        return {
          h,
          ...pos,
          x: (u + 18 + 22 * Math.abs(t - 0.28)) * (1 - d) + pos.x * d,
          y: (v + 15 + t * 23) * (1 - d) + pos.y * d,
        };
      }
      return { h, ...pos };
    });
    const housed = new Map(
      this.structures
        .filter((s) => s.kind === 'hut' && (s.progress ?? 100) >= 100)
        .map((s) => [s.x + s.y * cam.size, [] as HumanView[]]),
    );
    const inside = new Set<number>();
    for (const { h } of actors) {
      const hut = housed.get(h.x + h.y * cam.size);
      if (h.action === 'SLEEP' && hut && this.water.depth(h.x, h.y) < 0) {
        hut.push(h, ...(riders.get(h.id) ?? []));
        inside.add(h.id);
      }
    }
    const focus = actors.find(
      (a) =>
        !inside.has(a.h.id) && (a.h.id === selected || riders.get(a.h.id)?.some((r) => r.id === selected)),
    );
    const occluded = (x: number, y: number, w: number, h: number) => fade(focus, x, y, w, h);
    this.hits = [];
    // Each path receives one translucent fill, so a packed stand of trees
    // or several people on one tile cannot darken the ground to black.
    let castShadow = new Path2D(),
      contactShadow = new Path2D();
    const sun = Math.round(light.offset * 24) / 24;
    const sunKey = [cam.x, cam.y, z, cam.width, cam.height, dpr, sun];
    const shadows: number[] = [];
    let casting = true;
    const shadow = (x: number, y: number, w: number, cast: number) => {
      const shift = -sun * cast;
      if (casting) {
        shadows.push(x, y, w, cast);
        return;
      }
      const u = x + shift / 2,
        v = y + cast * 0.16,
        r = w + Math.abs(shift) * 0.56;
      castShadow.moveTo(u + r, v);
      castShadow.ellipse(u, v, r, w * 0.38, 0, 0, Math.PI * 2);
      if (z > 0.45) {
        contactShadow.moveTo(x + w * 0.75, y);
        contactShadow.ellipse(x, y, w * 0.75, w * 0.25, 0, 0, Math.PI * 2);
      }
    };
    c.save();
    c.translate(cam.x, cam.y);
    c.scale(z, z);
    this.water.draw(c, cam, weather, season, dpr, now, reduced, cal.tick);
    this.land.glints(c, cam, time, riverBand(weather?.day.riverLevel ?? 0.5) === 'dry');
    const stampScale = z < 0.57 ? 1 : z < 1.8 ? 2 : 3;
    const town = new Set(this.structures.map((s) => s.x + s.y * cam.size));
    const wind = (weather?.day.windStrength ?? 0) + 1;
    const storm = weather?.day.sky === 'storm';
    // A single visible set suffices. Discard it whenever the view,
    // timber supply, town footprint or selected silhouette changes.
    const overviewKey =
      z < 0.55
        ? [
            cam.x,
            cam.y,
            z,
            cam.width,
            cam.height,
            season,
            this.scene.nodeRevision,
            this.water.key,
            focus?.x,
            focus?.y,
            ...town,
          ].join()
        : null;
    if (overviewKey && this.background?.key === overviewKey) {
      for (const layer of this.background.layers) layers.push(layer);
      for (const value of this.background.shadows) shadows.push(value);
    } else {
      // A roofed deck or a staircase occupies more than the anchor tile.
      // Keep its working apron clear of foreground tree crowns.
      const refuges = this.structures
        .filter((s) => s.great || s.kind === 'high_house')
        .map((s) => foot(s.x, s.y));
      const apron = (x: number, y: number) =>
        refuges.length > 0 && refuges.some(([u, v]) => Math.abs(x - u) < 87 && y > v - 24 && y < v + 83);
      const timber = new Map<number, SceneNode>(),
        covered = new Set<number>();
      for (const n of this.scene.nodes.values()) {
        const i = n.x + n.y * cam.size;
        if (n.kind === 'timber') timber.set(i, n);
        else if (n.kind === 'berry_bush' || n.kind === 'reeds') covered.add(i);
      }
      for (const t of this.scenery) {
        const { x, y, kind, seed } = t;
        const wood =
          !t.landmark && (kind === 'fir' || kind === 'gold' || kind === 'grove')
            ? timber.get(t.tile)
            : undefined;
        if (wood && wood.fill === 0) continue;
        if ((kind === 'bush' || kind === 'reed') && covered.has(t.tile)) continue;
        const scale = t.scale * (wood && vegetation(wood.kind, wood.fill) === 'thinned' ? 0.66 : 1);
        if (wood) timber.delete(t.tile);
        const rock = kind === 'crag' || kind === 'summit';
        const little = kind === 'bush' || kind === 'reed' || kind === 'boulder' || kind === 'cactus';
        if (
          (!t.landmark && (town.has(t.tile) || apron(x, y))) ||
          (little && z < 0.34) ||
          !cam.visible(x, y, scale * (rock ? 122 : 90))
        )
          continue;
        const d = this.water.at(t.tile);
        if (d >= 0 && little) continue;
        const sway =
          !reduced &&
          (z > 2.2 || (storm && z > 0.54)) &&
          ['fir', 'grove', 'gold', 'violet_tree', 'palm', 'reed'].includes(kind);
        const w = rock ? 154 : little ? 42 : 96,
          h = rock ? 132 : little ? 44 : 104;
        if (d < 0) shadow(x, y, (rock ? 52 : little ? 8 : 21) * scale, (little ? 3 : 22) * scale);
        const opacity = little ? 1 : occluded(x, y, w * scale * 0.29, h * scale * 0.7);
        layers.push({
          x,
          y,
          radius: (rock ? 100 : little ? 24 : 58) * scale,
          key: sway
            ? undefined
            : [kind, x, y, seed, scale, season, opacity, d > 40 ? Math.floor(d / 8) : band(d)].join(),
          draw: (c) => {
            c.save();
            c.translate(x, y);
            c.scale(scale, scale);
            if (sway)
              c.rotate(
                storm
                  ? light.wind * (0.13 + 0.061 * Math.sin(time * 3 + (seed % 3) + x * 0.004))
                  : Math.sin(time * 1.18 + seed + x * 0.014) * wind * 0.0057,
              );
            c.globalAlpha = opacity;
            submerged(
              c,
              d,
              w * 0.43,
              h * 0.68,
              () =>
                this.stamps.stamp(c, [kind, seed, season, stampScale].join(), w, h, stampScale, (b) =>
                  plant(b, kind, seed, season),
                ),
              seed,
            );
            c.restore();
          },
        });
      }

      for (const node of this.scene.nodes.values()) {
        const [x, y] = foot(node.x, node.y);
        const slot = node.x + node.y * cam.size;
        const tree = (node.kind === 'timber' && node.fill > 0) || node.kind === 'wonder_tree';
        if (node.kind === 'timber' && (!timber.has(slot) || town.has(slot))) continue;
        if (
          (node.kind === 'timber' && apron(x, y)) ||
          (!tree && node.kind !== 'spring' && z < 0.43) ||
          !cam.visible(x, y, tree ? 85 : 52)
        )
          continue;
        const alpha = tree || node.kind === 'fruit_tree' ? occluded(x, y, 18, 49) : 1;
        const d = this.water.at(slot);
        if (d >= 0 && !tree && node.kind !== 'fruit_tree') continue;
        if (tree && d < 0) shadow(x, y, 15, 14);
        layers.push({
          x,
          y,
          radius: node.kind === 'wonder_tree' ? 94 : tree || node.kind === 'fruit_tree' ? 50 : 32,
          key: [
            'node',
            node.id,
            node.kind,
            node.fill,
            x,
            y,
            alpha,
            season,
            d > 40 ? Math.floor(d / 8) : band(d),
          ].join(),
          draw: (c) => {
            c.save();
            c.translate(x, y);
            c.globalAlpha = alpha;
            submerged(c, d, 18, 49, () => resource(c, node, this.stamps, season), node.id);
            c.restore();
          },
        });
      }
      this.background = overviewKey
        ? { key: overviewKey, layers: inDepth(layers.slice()), shadows: shadows.slice() }
        : undefined;
    }
    for (const s of [...this.structures, ...this.scene.artifacts.values()]) {
      const [x, y] = foot(s.x, s.y);
      if (!cam.visible(x, y, 100)) continue;
      const info = 'progress' in s ? this.scene.structures.get(s.id) : undefined;
      const hue = info ? this.scene.structureHue(s.id) : 32;
      const progress = 'progress' in s && typeof s.progress === 'number' ? s.progress : 100,
        floating = 'floating' in s && !!s.floating;
      const great = 'great' in s && !!s.great;
      const special = great || s.kind === 'high_house';
      const [w, h] = footprint(s.kind, great);
      const refuge = 'refuge' in s ? s.refuge : undefined;
      const guests = refuge?.inside ?? [];
      const visible = great ? Math.min(12, guests.length) : 0;
      const door = {
        open: refuge?.rule === 'everyone',
        full: !!refuge && guests.length >= refuge.capacity,
        occupied: guests.length > 0,
      };
      const denied = !!refuge && [...this.refusals.values()].some((turn) => turn.site === s.id);
      const deck = (i: number): XY =>
        i < 6 ? [-43 + 17 * i, -23 + Math.abs(i - 2) * -1] : [-37 + 16 * (i - 6), -13];
      const badgeY = great ? -91 : -89;
      for (const [i, id] of guests.entries()) {
        const [dx, dy] = i < visible ? deck(i) : [0, badgeY + 7];
        this.hits.push({ id, x: x + dx, y: y + dy, height: i < visible ? 24 : 16, r: i < visible ? 8 : 16 });
      }
      if (guests.length) lights.push([x, y - 36]);
      const d = floating ? -1 : this.water.depth(s.x, s.y);
      if (d >= 0 && ['field', 'fire_pit', 'garden'].includes(s.kind)) continue;
      if (
        z >= 0.55 &&
        !floating &&
        d < 0 &&
        ['hut', 'granary', 'lean_to', 'well', 'temple', 'tomb', 'fire_pit'].includes(s.kind)
      ) {
        oval(c, '#edbd7461', x, y, w * 1.47, w * 0.65, 0.05);
        oval(c, '#c78c4b50', x, y, w * 1.2, w * 0.48, -0.1);
      }
      if (d < 0) shadow(x, y, w, h * 0.42);
      const sleepers = s.kind === 'hut' ? (housed.get(s.x + s.y * cam.size) ?? []) : [];
      for (const h of sleepers) this.hits.push({ id: h.id, x, y, height: 55, r: 23 });
      const lit = d < 0 && info?.lit === true;
      if (lit) lights.push([x, y]);
      const opacity = h >= 30 ? occluded(x, y, w * 0.85, h * 0.86) : 1;
      layers.push({
        x,
        y,
        key:
          floating || lit || special
            ? undefined
            : [
                s.kind,
                x,
                y,
                hue,
                progress,
                s.condition,
                opacity,
                info?.crop,
                d > 40 ? Math.floor(d / 8) : band(d),
                sleepers.length,
                sleepers.some((h) => h.id === selected),
              ].join(),
        draw: (c) => {
          c.save();
          c.translate(x, y + (floating ? Math.sin(time * 2) * 1.4 : 0));
          c.globalAlpha = opacity;
          const key = [
            s.kind,
            hue,
            great,
            door.open,
            door.full,
            door.occupied,
            Math.floor(progress / 10),
            Math.floor(progress / 25),
            Math.floor(s.condition / 10),
            floating,
            info?.crop,
            stampScale,
          ].join();
          submerged(c, d, w, h, () =>
            this.stamps.stamp(c, key, special ? 158 : 104, special ? 126 : 104, stampScale, (b) =>
              building(b, s.kind, hue, progress, s.condition, floating, info?.crop, great, door),
            ),
          );
          for (let i = 0; i < visible; i++) {
            const guest = this.occupants.get(guests[i]!);
            if (!guest) continue;
            const [dx, dy] = deck(i);
            c.save();
            c.translate(dx, dy);
            if (guest.shielded) shield(c);
            if (guest.id === selected || guest.id === followed) oval(c, '#ffdf7e', 0, -10, 9, 14);
            c.scale(i % 2 ? 0.58 : -0.58, 0.58);
            this.stamps.stamp(
              c,
              'deck-' + guest.id + '-' + guest.stage + '-' + guest.appearance.clothingHue,
              58,
              64,
              2,
              (b) =>
                figure(
                  b,
                  { ...guest, action: null },
                  { time: 0, stride: 0, prayer: false, speaking: false, hue: this.scene.hue(guest.peopleId) },
                ),
            );
            c.restore();
          }
          if (guests.length > visible) {
            const num = guests.length - visible;
            const active = guests.slice(visible).some((id) => id === selected || id === followed);
            oval(c, active ? '#944828' : '#163e48', 0, badgeY, 16, 10);
            c.fillStyle = '#fff1c4';
            c.textAlign = 'center';
            c.font = 'bold 13px sans-serif';
            c.fillText((great ? '+' : '') + num, 0, badgeY + 4);
          }
          if (denied) turned(c, 26, -103);
          if (sleepers.length) {
            oval(c, sleepers.some((h) => h.id === selected) ? '#b97935' : '#24414e', 0, -13, 10, 7);
            c.fillStyle = '#fff0c0';
            c.textAlign = 'center';
            c.font = 'bold 10px system-ui';
            c.fillText(String(sleepers.length), 0, -9);
          }
          if (lit) this.drawFlame(c, 0, -2, time);
          c.restore();
        },
      });
    }
    // Only cast shadows of rooted objects change with the clock. Dynamic feet
    // have their own short contact shadow below.
    casting = false;
    const drawShadows = (b: Brush) => {
      for (let i = 0; i < shadows.length; i += 4)
        shadow(shadows[i]!, shadows[i + 1]!, shadows[i + 2]!, shadows[i + 3]!);
      b.fillStyle = '#163e4430';
      b.fill(castShadow);
      b.fillStyle = '#122c3821';
      b.fill(contactShadow);
      castShadow = new Path2D();
      contactShadow = new Path2D();
    };
    if (cam.moving) {
      // A moving view has no use for a fresh screen-sized shadow canvas each frame.
      drawShadows(c);
    } else {
      const shadowKey = sunKey.join() + ':' + shadows.join();
      if (this.shade?.key !== shadowKey) {
        const b = surface(cam.width * dpr, cam.height * dpr);
        b.scale(dpr, dpr);
        b.translate(cam.x, cam.y);
        b.scale(z, z);
        drawShadows(b);
        this.shade = { key: shadowKey, canvas: b.canvas };
      }
      c.drawImage(this.shade.canvas, -cam.x / z, -cam.y / z, cam.width / z, cam.height / z);
    }
    for (const fire of this.scene.wildfires) {
      if (this.water.depth(fire.x, fire.y) >= 0) continue;
      const [x, y] = foot(fire.x, fire.y);
      if (cam.visible(x, y, 60)) {
        lights.push([x, y]);
        layers.push({ y, draw: (c) => this.drawFlame(c, x, y, time) });
      }
    }
    const taken = new Set(town);
    for (const { h, x, y } of actors) {
      taken.add(h.x + h.y * cam.size);
      const tile = cam.tile(x * z + cam.x, y * z + cam.y);
      if (tile) taken.add(tile[0] + tile[1] * cam.size);
    }
    for (const a of this.animals) {
      const pos = interpolate(this.wildlife.get(a.id)!, now, reduced);
      const count = Math.min(z < 0.38 ? 4 : 40, this.scene.herds.get(a.herdId)?.size ?? 1);
      const slots = herdPlaces(a.x, a.y, count, cam.size, taken, (i) => this.land.tiles[i]?.biome ?? 'ocean');
      for (const [i, slot] of slots.entries()) {
        const [x, y] = foot(slot % cam.size, Math.floor(slot / cam.size));
        if (!cam.visible(x, y, 50)) continue;
        shadow(x, y, 13, 9);
        layers.push({
          y,
          draw: (c) => {
            c.save();
            c.translate(x, y);
            c.scale(pos.facing * 0.86, 0.86);
            c.globalAlpha = pos.alpha;
            if (z > 2 && !interactive) animal(c, a, time + i * 0.4, pos.step);
            else {
              const phase = reduced ? 0 : Math.floor(time * 4 + i * 1.6) % 10;
              const stride = Math.round(pos.step * 2) / 2;
              this.stamps.stamp(
                c,
                ['animal', a.kind, a.id % 2, a.state, phase, stride].join(),
                58,
                54,
                1,
                (b) => animal(b, a, phase / 4, stride),
              );
            }
            c.restore();
          },
        });
      }
    }

    const buildings = new Map(this.structures.map((s) => [s.id, s]));
    for (const { h, x, y, facing: orientation, step, alpha } of actors) {
      if (inside.has(h.id) || !cam.visible(x, y, 58)) continue;
      const carried = riders.get(h.id) ?? [];
      const focus = selected === h.id || followed === h.id || carried.some((child) => child.id === selected);
      const scale = figureScale(h);
      const details = this.scene.people.get(h.id),
        marks = this.marks.get(h.id);
      const aim = details?.aim;
      const item =
        aim?.kind === 'node'
          ? this.scene.nodes.get(aim.id)
          : aim?.kind === 'artifact'
            ? this.scene.artifacts.get(aim.id)
            : aim?.kind === 'structure'
              ? buildings.get(aim.id)
              : aim?.kind === 'landmark'
                ? this.land.map.landmarks.find((l) => l.id === aim.id)
                : undefined;
      const person = aim?.kind === 'human' ? this.tracks.get(aim.id) : undefined;
      const gaze: XY | undefined =
        h.action === 'ARGUE' && person
          ? [person.x, person.y]
          : details?.target
            ? foot(...details.target)
            : item
              ? foot(item.x, item.y)
              : person
                ? [person.x, person.y]
                : undefined;
      const refusal = this.refusals.get(h.id);
      const facing =
        refusal && !reduced ? (now - refusal.start < 460 ? -1 : 1) : lookAt(x, gaze, orientation);
      const speaking = (marks?.talk ?? 0) > now;
      const prayer = (marks?.pray ?? 0) > now;
      const depth = h.refugeId ? -1 : this.water.depth(h.x, h.y);
      const asleep = depth < 0 && h.action === 'SLEEP' && !speaking && !prayer;
      const size = clamp(0.92 / Math.max(0.01, z) ** 0.26, 0.83, 1.34);
      const height = scale * size * (asleep || depth > 2 ? 18 : 43);
      this.hits.push({ id: h.id, x, y, height, r: (asleep ? 19 : 10) * size * scale });
      for (const [i, child] of carried.entries())
        this.hits.push({
          id: child.id,
          x: x - facing * (9 + i * 7) * size,
          y: y - 14 * size,
          height: 20 * size,
          r: 6 * size,
        });
      if (depth < 0) shadow(x, y, (asleep ? 19 : 10) * size * scale, 10 * scale);
      layers.push({
        y: y + 0.1,
        draw: (c) => {
          c.save();
          c.translate(x, y);
          c.globalAlpha = alpha;
          if (focus) {
            c.beginPath();
            c.ellipse(0, 0, 15 * size, 6 * size, 0, 0, Math.PI * 2);
            c.lineWidth = 3 / z;
            c.strokeStyle = '#49374e99';
            c.stroke();
            c.lineWidth = 1.6 / z;
            c.strokeStyle = followed === h.id ? '#a2eeff' : '#ffeca0';
            c.stroke();
          }
          c.scale(facing * size, size);
          if (h.shielded) shield(c);
          const pose = {
            time: time + h.id * 0.73,
            stride: step,
            speaking,
            prayer,
            mood: details?.mood,
            ill: details?.ill,
            pregnant: details?.pregnant,
            servant: details?.servant,
            holding: details?.holding,
            hue: this.scene.hue(h.peopleId),
          };
          for (const [i, child] of carried.entries()) {
            c.save();
            c.translate(-9 - i * 7, -14);
            c.rotate(-0.21);
            const hue = this.scene.hue(child.peopleId);
            const key = [
              'rider',
              child.id,
              child.stage,
              child.action,
              hue,
              child.appearance.clothingHue,
              stampScale,
            ].join();
            this.stamps.stamp(c, key, 44, 44, stampScale, (b) => {
              figure(b, child, { time: 0, stride: 0, speaking: false, prayer: false, hue });
              oval(b, '#c78c53', 0, -4, 6, 5);
              line(b, '#fff0c5', 1, -5, -6, 0, -4, 5, -6);
            });
            c.restore();
          }
          // Background people share cached resting frames. Keep full limb animation
          // for nearby activity, the speaker and the selected or followed person.
          const overview = z < 0.52;
          const phase =
            asleep || reduced || overview
              ? 0
              : step
                ? Math.round(step * 2)
                : speaking || prayer || (h.action && h.action !== 'REST')
                  ? Math.floor(pose.time * 2) % 2
                  : 0;
          if (depth >= 0) swim(c, depth, time, scale, () => figure(c, { ...h, action: null }, pose));
          else if (!focus && (z < 2.15 || interactive)) {
            const res = overview || z <= 1.25 ? 1 : 2;
            const key = [
              'person',
              res,
              h.id,
              h.stage,
              h.appearance.clothingHue,
              h.appearance.skin,
              h.appearance.hair,
              h.appearance.hairStyle,
              h.sex,
              h.action,
              phase,
              !!step,
              speaking,
              prayer,
              pose.hue,
              asleep,
              h.roles.join(),
              pose.ill,
              pose.pregnant,
              pose.servant,
              (pose.mood ?? 60) < 35,
              pose.holding,
            ].join();
            if (!asleep && !reduced) c.translate(0, Math.sin(pose.time * 2.9) * 0.45);
            this.stamps.stamp(c, key, 56, 64, res, (b) =>
              figure(b, h, { ...pose, stride: step ? phase / 2 : 0, time: phase * 0.43 }),
            );
          } else figure(c, h, pose);
          c.restore();
          if (refusal) turned(c, x, y - height - 12);
          if (focus) {
            const top = y - height - 9 / z;
            poly(c, '#fff2ad', x, top + 3 / z, x - 5 / z, top - 4 / z, x + 5 / z, top - 4 / z);
          }
        },
      });
    }
    c.fillStyle = '#163e4430';
    c.fill(castShadow);
    c.fillStyle = '#122c3821';
    c.fill(contactShadow);
    this.depth.paint(c, layers, z * dpr, cam.moving);
    for (const [key, exchange] of this.exchanges) {
      if (now >= exchange.until) {
        this.exchanges.delete(key);
        continue;
      }
      const from = actors.find((a) => a.h.id === exchange.a),
        to = actors.find((a) => a.h.id === exchange.b);
      if (!from || !to || inside.has(exchange.a) || inside.has(exchange.b)) continue;
      c.save();
      const size = clamp(1.15 / z, 0.82, 2);
      c.translate((from.x + to.x) / 2, Math.min(from.y, to.y) - 52 * size);
      c.scale(size, size);
      if (!reduced) {
        c.globalAlpha = clamp((exchange.until - now) / 400);
        c.translate(0, Math.sin(time * 6) * 1.5);
      }
      if (exchange.peace) {
        oval(c, '#fff1ab', 0, 0, 12, 10);
        line(c, '#ae5824', 2.4, -7, 0, -4, -3, 4, 3, 7, 0, 4, -3, -4, 3, -7, 0);
        line(c, '#ffc745', 2, 0, -9, 0, -13);
      } else {
        const knot = [-11, 3, -4, -5, 5, 4, 8, -3, -5, 1, 0, 6, 11, -4];
        line(c, '#ffefd4', 4, ...knot);
        line(c, '#37232e', 2.3, ...knot);
      }
      c.restore();
    }
    c.restore();
    if (weather)
      this.sky.paint(
        c,
        cam.width,
        cam.height,
        weather,
        cal,
        this.land.map.stars,
        time,
        reduced,
        lights.map(([x, y]) => [x * z + cam.x, (y - 7) * z + cam.y]),
        z,
        [cam.x, cam.y, z, this.water.key, weather.dark].join(),
        (x, y) => {
          const tile = cam.tile(x, y);
          return (
            !tile ||
            this.water.depth(...tile) >= 0 ||
            reflections(this.land.tiles[tile[0] + tile[1] * cam.size]?.biome)
          );
        },
      );
    if (weather?.rainbow) rainbow(c, cam);
    if (cal.hour >= 20 || cal.hour < 5) guidingLights(c, cam, this.guides, cal.tick);
    this.effects.paint(c, cam, now, reduced, this.structures, (id) => {
      const p = this.speaker(id);
      return p ? [p.x, p.y] : undefined;
    });
    c.save();
    c.translate(cam.x, cam.y);
    c.scale(z, z);
    const last = this.murmur?.recent.at(-1);
    const shadowTarget = last && this.tracks.get(last.targetId);
    if (shadowTarget && this.murmur?.awake) {
      const p = interpolate(shadowTarget, now, reduced);
      phantom(c, p.x - 24, p.y, time, false);
    }
    this.sparks = this.sparks.filter(
      (s) =>
        now - s.start <
        (s.type === 'ripple' || s.type === 'dissolve' ? rippleLifetimeMs(s.type === 'ripple') : 2650),
    );
    for (const s of this.sparks) {
      const target = s.targetId !== undefined ? this.tracks.get(s.targetId) : null;
      const pos = target ? interpolate(target, now, reduced) : undefined;
      const x = pos?.x ?? s.position?.[0],
        y = pos?.y ?? s.position?.[1];
      if (x === undefined || y === undefined || !Number.isFinite(x + y)) continue;
      const age = now - s.start;
      if (s.type === 'ripple' || s.type === 'dissolve') {
        const ripple = s.type === 'ripple';
        c.globalAlpha = ripple ? rippleAlpha(age, reduced) : dissolveAlpha(age, reduced);
        const radius = ripple ? rippleRadius(age, reduced) : dissolveRadius(age, reduced);
        if (ripple) {
          c.strokeStyle = MURMUR_INK.rim;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(x, y - 16, radius, 0, Math.PI * 2);
          c.stroke();
        }
        glow(c, x, y - 16, radius, MURMUR_INK.light);
      } else {
        c.globalAlpha = clamp(2 - age / 1300);
        if (s.type === 'herald') phantom(c, x + 28, y - 12, time, true);
        glow(c, x, y - 21, 51, s.type === 'memory' ? '#a4c9ff88' : '#ffe89198');
        for (let i = 0; i < 12; i++) {
          const v = (i / 12 + (reduced ? 0 : age / 1850)) % 1;
          oval(
            c,
            s.type === 'memory' ? '#c5d9f9' : '#fff8cb',
            x + 17 * Math.sin(i * 8),
            y - v * 62,
            0.9,
            1.6,
          );
        }
      }
      c.globalAlpha = 1;
    }
    c.restore();
  }
}

function resource(c: Brush, node: SceneNode, stamps: Stamps, season: string) {
  const { kind, id, fill } = node;
  if (kind === 'spring' || kind === 'wonder_tree') {
    stamps.stamp(c, 'gift-' + kind, 96, 116, 2, (b) => gift(b, kind));
    return;
  }
  const state = vegetation(kind, fill);
  if (kind === 'timber') {
    if (state === 'stumps') {
      for (const x of [-5, 5]) {
        line(c, '#77412b', 6, x, 0, x, -5);
        oval(c, '#d49652', x, -5, 3.5, 1.6);
        oval(c, '#8d5533', x, -5, 1.6, 0.8);
      }
    } else {
      c.scale(fill === 1 ? 0.5 : 0.8, fill === 1 ? 0.5 : 0.8);
      stamps.stamp(c, ['timber', id % 6, season].join(), 96, 104, 2, (b) =>
        plant(b, id % 4 ? 'grove' : 'fir', id % 6, season),
      );
    }
  } else if (kind === 'fruit_tree' || kind === 'berry_bush') {
    stamps.stamp(c, ['fruit', kind, state, season].join(), 72, 84, 2, (b) => {
      if (kind === 'fruit_tree') {
        b.scale(0.72, 0.72);
        plant(b, 'gold', 2, season);
        b.translate(0, -43);
      } else plant(b, 'bush', 2, season);
      for (let i = 0; i < (state === 'stripped' ? 0 : state === 'few' ? 2 : 6); i++)
        oval(b, '#e74837', i * 3 - 7, -6 - Math.cos(i * 4) * 3, 1.6);
    });
  } else if (kind === 'reeds' || kind === 'wild_grain') {
    if (kind === 'reeds' && state === 'full') plant(c, 'reed', id, 'summer');
    else
      for (let i = -2; i <= 2; i++) {
        const height = state === 'cut' ? 2 : state === 'short' ? 6 : 11;
        line(c, kind === 'reeds' ? '#618443' : '#b0802c', 1, i, 0, i * 1.7, -height);
        if (fill > 0 && kind === 'wild_grain') oval(c, '#f6bf51', i * 1.7, -height, 1.15, 2, i * 0.15);
      }
  } else if (!fill) {
    return;
  } else if (kind === 'flint') poly(c, '#414150', -6, 0, 0, -8, 3, -1, 0, 1);
  else if (kind === 'stone') {
    c.scale(0.54, 0.54);
    plant(c, 'boulder', 3, 'summer');
  } else if (kind === 'fish') oval(c, '#10617b80', 0, 0, 4, 1.6);
  else if (kind === 'eggs') {
    oval(c, '#966536', 0, 0, 5, 2);
    oval(c, '#fff4cc', -1, -2, 1.4, 2);
  } else if (kind === 'clay') oval(c, '#b96545', 0, 0, 7, 2.8);
  else if (kind === 'roots') poly(c, '#6d9346', -5, -4 * fill, 0, 0, 4, -5 * fill, 0, -3);
}
function turned(c: Brush, x: number, y: number) {
  oval(c, '#9c3c28', x, y, 9);
  c.strokeStyle = '#ffe1ab';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x - 5, y);
  c.lineTo(x + 5, y);
  c.stroke();
}
