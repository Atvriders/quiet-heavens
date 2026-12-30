import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import type { HumanView } from '@qh/contracts';
import { portrait } from '../render/figures.js';
import type { Stage } from '../render/Stage.js';

export const Village = createContext<{
  stage: Stage | null;
  tick?: number;
  box?: import('./unread.js').Mailbox;
  people: readonly HumanView[];
}>({
  stage: null,
  people: [],
});
export function Portrait({ person, size = 48, mood }: { person: HumanView; size?: number; mood?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { stage } = useContext(Village);
  const look = stage?.appearanceFor(person);
  const hue = look?.hue,
    feeling = mood ?? look?.mood,
    ill = look?.ill;
  useLayoutEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    c.save();
    c.scale((size * 2) / 40, (size * 2) / 40);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    portrait(c, person, hue, feeling, ill);
    c.restore();
  }, [person, size, hue, feeling, ill]);
  return (
    <canvas
      ref={canvas}
      className="qh-portrait"
      aria-hidden="true"
      width={size * 2}
      height={size * 2}
      style={{ width: size, height: size }}
    />
  );
}
