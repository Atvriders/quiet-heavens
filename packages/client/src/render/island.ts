import type {
  AnimalView,
  Calendar,
  HumanView,
  SimEvent,
  MurmurView,
  StaticMap,
  StructureView,
  WeatherNow,
} from '@qh/contracts';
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
import { DepthCache, type Layer } from './depth.js';

export class Island {
  land: Landscape;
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
  private depth = new DepthCache();
  private shade?: { key: string; canvas: HTMLCanvasElement };

  private sky = new Sky();
  private hits: Hit[] = [];
  private sparks: Spark[] = [];
  private marks = new Map<number, Marks>();
  private lastUpdate = 0;

  constructor(map: StaticMap) {
    this.land = new Landscape(map);
    this.scenery = populate(this.land);
  }

  people(list: HumanView[], now: number) {
    this.humans = list.filter((p) => p.alive);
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
        if (event.targetId != null) this.spark({ targetId: event.targetId, type: 'signal', start: now });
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
  draw(c: Brush, cam: Camera, now: number, reduced: boolean, cal: Calendar, dpr: number) {
    const time = reduced ? 0 : now / 1000;
    const z = cam.scale,
      season = cal.season;
    const weather = this.weather;
    const light = weather ? sunlight(cal, weather) : { offset: 0, night: 0, wind: 1 };
    const layers: Layer[] = [];
    const lights: XY[] = [];
    const selected = this.selected,
      followed = this.followed;
    const actors = this.humans.map((h) => ({ h, ...interpolate(this.tracks.get(h.id)!, now, reduced) }));
    const focus = actors.find((a) => a.h.id === (selected ?? followed));
    const occluded = (x: number, y: number, w: number, height: number) => {
      if (focus && focus.y < y && focus.y > y - height && Math.abs(focus.x - x) < w) return 0.26;
      if (z > 0.6 && actors.some((p) => p.y < y && p.y > y - height + 11 && Math.abs(p.x - x) < w * 0.85))
        return 0.43;
      return 1;
    };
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
    this.land.draw(c, cam, weather, season, dpr);
    this.land.glints(c, cam, time, riverBand(weather?.day.riverLevel ?? 0.5) === 'dry');
    const stampScale = z < 0.57 ? 1 : z < 1.8 ? 2 : 3;
    const town = new Set(this.structures.map((s) => s.x + s.y * cam.size));
    const wind = (weather?.day.windStrength ?? 0) + 1;
    for (const t of this.scenery) {
      const { x, y, kind, seed, scale } = t;
      const rock = kind === 'crag' || kind === 'summit';
      const little = kind === 'bush' || kind === 'reed' || kind === 'boulder' || kind === 'cactus';
      if (
        (!t.landmark && town.has(t.tile)) ||
        (little && z < 0.34) ||
        !cam.visible(x, y, scale * (rock ? 122 : 90))
      )
        continue;
      const sway =
        !reduced && z > 2.2 && ['fir', 'grove', 'gold', 'violet_tree', 'palm', 'reed'].includes(kind);
      const w = rock ? 154 : little ? 42 : 96,
        h = rock ? 132 : little ? 44 : 104;
      shadow(x, y, (rock ? 52 : little ? 8 : 21) * scale, (little ? 3 : 22) * scale);
      const opacity = little ? 1 : occluded(x, y, w * scale * 0.29, h * scale * 0.7);
      layers.push({
        x,
        y,
        radius: (rock ? 100 : little ? 24 : 58) * scale,
        key: sway ? undefined : [kind, x, y, seed, scale, season, opacity].join(),
        draw: (c) => {
          c.save();
          c.translate(x, y);
          c.scale(scale, scale);
          if (sway) c.rotate(Math.sin(time * 1.18 + seed + x * 0.014) * wind * 0.0057);
          c.globalAlpha = opacity;
          this.stamps.stamp(c, [kind, seed, season, stampScale].join(), w, h, stampScale, (b) =>
            plant(b, kind, seed, season),
          );
          c.restore();
        },
      });
    }

    for (const node of this.scene.nodes.values()) {
      const [x, y] = foot(node.x, node.y);
      if (z < 0.43 || !cam.visible(x, y, 52)) continue;
      layers.push({
        x,
        y,
        radius: node.kind === 'fruit_tree' ? 50 : 22,
        key: ['node', node.id, node.kind, node.fill, x, y].join(),
        draw: (c) => {
          c.save();
          c.translate(x, y);
          resource(c, node.kind, node.id, this.stamps);
          c.restore();
        },
      });
    }
    for (const s of [...this.structures, ...this.scene.artifacts.values()]) {
      const [x, y] = foot(s.x, s.y);
      if (!cam.visible(x, y, 100)) continue;
      const info = 'progress' in s ? this.scene.structures.get(s.id) : undefined;
      const hue = info ? this.scene.structureHue(s.id) : 32;
      const progress = 'progress' in s && typeof s.progress === 'number' ? s.progress : 100,
        floating = 'floating' in s && !!s.floating;
      const [w, h] = footprint(s.kind);
      if (
        z >= 0.55 &&
        !floating &&
        ['hut', 'granary', 'lean_to', 'well', 'temple', 'tomb', 'fire_pit'].includes(s.kind)
      ) {
        oval(c, '#edbd7461', x, y, w * 1.47, w * 0.65, 0.05);
        oval(c, '#c78c4b50', x, y, w * 1.2, w * 0.48, -0.1);
      }
      shadow(x, y, w, h * 0.42);
      const lit = info?.lit === true;
      if (lit) lights.push([x, y]);
      const opacity = h >= 30 ? occluded(x, y, w * 0.85, h * 0.86) : 1;
      layers.push({
        x,
        y,
        key:
          floating || lit
            ? undefined
            : [s.kind, x, y, hue, progress, s.condition, opacity, info?.crop].join(),
        draw: (c) => {
          c.save();
          c.translate(x, y + (floating ? Math.sin(time * 2) * 1.4 : 0));
          c.globalAlpha = opacity;
          const key = [
            s.kind,
            hue,
            Math.floor(progress / 10),
            Math.floor(s.condition / 10),
            floating,
            stampScale,
          ].join();
          this.stamps.stamp(c, key, 104, 104, stampScale, (b) =>
            building(b, s.kind, hue, progress, s.condition, floating),
          );
          if (lit) this.drawFlame(c, 0, -2, time);
          c.restore();
        },
      });
    }
    // Only cast shadows of rooted objects change with the clock. Dynamic feet
    // have their own short contact shadow below.
    const shadowKey = sunKey.join() + ':' + shadows.join();
    casting = false;
    if (this.shade?.key !== shadowKey) {
      const b = surface(cam.width * dpr, cam.height * dpr);
      b.scale(dpr, dpr);
      b.translate(cam.x, cam.y);
      b.scale(z, z);
      for (let i = 0; i < shadows.length; i += 4)
        shadow(shadows[i]!, shadows[i + 1]!, shadows[i + 2]!, shadows[i + 3]!);
      b.fillStyle = '#163e4430';
      b.fill(castShadow);
      b.fillStyle = '#122c3821';
      b.fill(contactShadow);
      this.shade = { key: shadowKey, canvas: b.canvas };
    }
    castShadow = new Path2D();
    contactShadow = new Path2D();
    c.drawImage(this.shade.canvas, -cam.x / z, -cam.y / z, cam.width / z, cam.height / z);
    for (const fire of this.scene.wildfires) {
      const [x, y] = foot(fire.x, fire.y);
      if (cam.visible(x, y, 60)) {
        lights.push([x, y]);
        layers.push({ y, draw: (c) => this.drawFlame(c, x, y, time) });
      }
    }
    for (const a of this.animals) {
      const pos = interpolate(this.wildlife.get(a.id)!, now, reduced);
      const count = Math.min(z < 0.38 ? 4 : 40, this.scene.herds.get(a.herdId)?.size ?? 1);
      for (let i = 0; i < count; i++) {
        const r = 15 * Math.sqrt(i);
        const x = pos.x + r * Math.cos(i * 2.4),
          y = pos.y + r * Math.sin(i * 2.4) * 0.56;
        if (!cam.visible(x, y, 50)) continue;
        shadow(x, y, 13, 9);
        layers.push({
          y,
          draw: (c) => {
            c.save();
            c.translate(x, y);
            c.scale(pos.facing * 0.86, 0.86);
            c.globalAlpha = pos.alpha;
            if (z > 2) animal(c, a, time + i * 0.4, pos.step);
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

    this.hits = [];

    for (const { h, x, y, facing, step, alpha } of actors) {
      if (!cam.visible(x, y, 58)) continue;
      const focus = selected === h.id || followed === h.id;
      const scale = figureScale(h);
      const details = this.scene.people.get(h.id),
        marks = this.marks.get(h.id);
      const speaking = (marks?.talk ?? 0) > now;
      const prayer = (marks?.pray ?? 0) > now;
      const asleep = h.action === 'SLEEP' && !speaking && !prayer;
      const size = clamp(0.92 / Math.max(0.01, z) ** 0.26, 0.83, 1.34);
      const height = scale * size * (asleep ? 18 : 43);
      this.hits.push({ id: h.id, x, y, height, r: (asleep ? 19 : 10) * size * scale });
      shadow(x, y, (asleep ? 19 : 10) * size * scale, 10 * scale);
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
          const pose = {
            time: time + h.id * 0.73,
            stride: step,
            speaking,
            prayer,
            mood: details?.mood,
            ill: details?.ill,
            holding: details?.holding,
            hue: this.scene.hue(h.peopleId),
          };
          // Background people share cached resting frames. Keep full limb animation
          // for nearby activity, the speaker and the selected or followed person.
          const overview = z < 0.52;
          const phase =
            asleep || reduced || overview ? 0 : step ? Math.round(step * 2) : Math.floor(pose.time * 3) % 3;
          if (!focus && z < 2.15) {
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
              (pose.mood ?? 60) < 35,
              pose.holding,
            ].join();
            if (!asleep && !reduced) c.translate(0, Math.sin(pose.time * 2.9) * 0.45);
            this.stamps.stamp(c, key, 56, 64, res, (b) =>
              figure(b, h, { ...pose, stride: step ? phase / 2 : 0, time: phase * 0.43 }),
            );
          } else figure(c, h, pose);
          c.restore();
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
    this.depth.paint(c, layers, z * dpr);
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
      );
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

function resource(c: Brush, kind: string, id: number, stamps: Stamps) {
  if (kind === 'timber' || kind === 'fruit_tree' || kind === 'berry_bush') {
    if (kind === 'timber') {
      for (let i = 0; i < 3; i++) {
        line(c, '#9b5e36', 3.2, -6, -2 * i, 6, -2 - 2 * i);
        oval(c, '#edbe78', 6, -2 - 2 * i, 1.5);
      }
    } else {
      c.scale(0.9, 0.9);
      stamps.stamp(c, 'fruit' + kind, 64, 80, 2, (b) => {
        if (kind === 'fruit_tree') {
          b.scale(0.75, 0.75);
          plant(b, 'gold', 2, 'spring');
          b.translate(0, -39);
        } else plant(b, 'bush', 2, 'spring');
        for (let i = 0; i < 5; i++) oval(b, '#ee5346', i * 3 - 6, -5 - Math.cos(i * 4) * 3, 1.4);
      });
    }
  } else if (kind === 'reeds') plant(c, 'reed', id, 'summer');
  else if (kind === 'wild_grain') {
    for (let i = -2; i <= 2; i++) {
      line(c, '#b0802c', 0.85, i, 0, i * 2, -9);
      oval(c, '#f6bf51', i * 2, -10, 1.15, 3, i * 0.15);
    }
  } else if (kind === 'flint') poly(c, '#414150', -6, 0, 0, -8, 3, -1, 0, 1);
  else if (kind === 'stone') {
    c.scale(0.54, 0.54);
    plant(c, 'boulder', 3, 'summer');
  } else if (kind === 'fish') oval(c, '#10617b80', 0, 0, 4, 1.6);
  else if (kind === 'eggs') {
    oval(c, '#966536', 0, 0, 5, 2);
    oval(c, '#fff4cc', -1, -2, 1.4, 2);
  } else if (kind === 'clay') oval(c, '#b96545', 0, 0, 7, 2.8);
  else if (kind === 'roots') poly(c, '#6d9346', -5, -5, 0, 0, 4, -6, 0, -3);
}
