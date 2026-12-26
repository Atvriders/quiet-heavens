import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { FloodView, WonderId, WeatherDay, WeatherNow } from '@qh/contracts';
import type { Stage } from '../render/Stage.js';

export function levels(
  day: Pick<WeatherDay, 'sky' | 'riverLevel' | 'windStrength'> | undefined,
  water: number,
  fire: number,
) {
  return [
    (day?.windStrength ?? 0) * 0.02,
    day?.sky === 'storm' ? 0.084 : day?.sky === 'rain' ? 0.045 : 0,
    day && day.riverLevel >= 0.25 ? water * 0.068 : 0,
    fire * 0.075,
  ];
}

/** Synthesis is local. A user gesture creates the context and closing it releases all nodes. */
function texture(ctx: AudioContext, frequency: number, duration: number, crackle = false) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let pulse = 0;
  for (let i = 0; i < samples.length; i++) {
    if (crackle && Math.random() < 9 / ctx.sampleRate) pulse = 1;
    const t = i / samples.length;
    const wave = 0.75 + 0.16 * Math.sin(2 * Math.PI * t) + 0.09 * Math.sin(6 * Math.PI * t);
    samples[i] = (Math.random() * 2 - 1) * (crackle ? 0.07 + 0.93 * pulse : wave);
    pulse *= 0.996;
  }
  const node = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  node.buffer = buffer;
  node.loop = true;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 0.7;
  gain.gain.value = 0;
  node.connect(filter).connect(gain).connect(ctx.destination);
  node.start();
  return gain.gain;
}
export function useIslandSound(
  stage: MutableRefObject<Stage | null>,
  weather: WeatherNow | null,
  flood: FloodView | null,
) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = useRef<AudioContext | null>(null);
  const surf = useRef(0);
  const day = useRef(weather?.day);
  useEffect(() => {
    day.current = weather?.day;
    surf.current = flood && flood.level >= 0 ? 0.035 + 0.11 * (flood.level / Math.max(1, flood.crest)) : 0;
  }, [weather, flood]);
  useEffect(() => {
    if (!on || !current.current) return;
    const ctx = current.current;
    const gains = [
      texture(ctx, 210, 7),
      texture(ctx, 3400, 3.8),
      texture(ctx, 830, 4.9),
      texture(ctx, 1650, 5.2, true),
      texture(ctx, 490, 6.2),
    ];
    function update() {
      const { water, fire } = stage.current?.audible() ?? { water: 0, fire: 0 };
      const targets = [...levels(day.current, water, fire), surf.current];
      gains.forEach((gain, i) =>
        gain.setTargetAtTime(document.hidden ? 0 : targets[i]!, ctx.currentTime, 0.21),
      );
    }
    update();
    document.addEventListener('visibilitychange', update);
    const timer = setInterval(update, 450);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [on, stage]);
  useEffect(
    () => () => {
      void current.current?.close();
      current.current = null;
    },
    [],
  );
  async function toggle() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (current.current) {
        const ctx = current.current;
        current.current = null;
        setOn(false);
        await ctx.close();
      } else {
        const ctx = new AudioContext();
        current.current = ctx;
        await ctx.resume();
        if (ctx === current.current) setOn(true);
      }
    } catch {
      void current.current?.close().catch(() => undefined);
      current.current = null;
      setOn(false);
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  function effect(kind: WonderId) {
    const ctx = current.current;
    if (!ctx || document.hidden || (kind !== 'lightning' && kind !== 'quake')) return;
    const quake = kind === 'quake',
      length = quake ? 1.9 : 3.2;
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * length), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
      previous = previous * 0.98 + (Math.random() - 0.5) * 0.4;
      samples[i] = previous;
    }
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    const t = ctx.currentTime + (quake ? 0 : 0.24);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(quake ? 93 : 570, t);
    filter.frequency.exponentialRampToValueAtTime(52, t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.34, t + (quake ? 0.24 : 0.03));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(t);
  }
  return { on, toggle, error, busy, effect };
}
