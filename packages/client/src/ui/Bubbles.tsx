import { useLayoutEffect, useRef, useState } from 'react';
import type { HumanView } from '@qh/contracts';
import type { Stage } from '../render/Stage.js';
import {
  bubbleText,
  placeBubbles,
  overlaps,
  type Bubble,
  type Candidate,
  type Placed,
} from '../render/bubbles.js';
import { coveredRects } from './Drawer.js';

const label = { prayer: 'Prayer', thought: 'Thought', speech: 'Speech' };
export function Bubbles({
  bubbles,
  humans,
  stage,
  translate,
  showThoughts,
}: {
  bubbles: readonly Bubble[];
  humans: readonly HumanView[];
  stage: Stage | null;
  translate: boolean;
  showThoughts: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef<Placed[]>([]);
  const [layout, setLayout] = useState<{ boxes: Placed[]; marks: Candidate[] }>({ boxes: [], marks: [] });
  const [expanded, setExpanded] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !stage || !bubbles.length) {
      previous.current = [];
      setLayout((old) => (old.boxes.length || old.marks.length ? { boxes: [], marks: [] } : old));
      return;
    }
    const alive = new Set(humans.filter((h) => h.alive).map((h) => h.id));
    const shown = bubbles.filter((b) => alive.has(b.humanId) && (showThoughts || b.kind !== 'thought'));
    let frame = 0,
      last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 60 && last) return;
      last = now;
      const area = el.getBoundingClientRect();
      const covers = coveredRects().map((r) => ({
        left: r.left - area.left,
        top: r.top - area.top,
        width: r.width,
        height: r.height,
      }));
      const items: Candidate[] = [];
      let selected: number | null = null;
      for (const b of shown) {
        if (b.bornAt > Date.now()) continue;
        const p = stage.speaker(b.humanId);
        if (!p) continue;
        if (p.selected) selected = b.humanId;
        const n = bubbleText(b, translate).length + 5;
        const width = Math.max(100, Math.min(211, area.width - 16, 30 + n * 7));
        const height = 31 + 17 * Math.min(3, Math.ceil(n / Math.max(1, Math.floor((width - 23) / 7))));
        items.push({ id: b.id, humanId: b.humanId, x: p.x, y: p.y, width, height });
      }
      const boxes = placeBubbles(items, covers, area, selected, previous.current);
      const marked = new Set(boxes.map((b) => b.humanId));
      const marks = items.filter((b) => {
        if (marked.has(b.humanId)) return false;
        const r = { top: b.y - 17, left: b.x - 8, width: 16, height: 13 };
        if ([...boxes, ...covers].some((other) => overlaps(r, other, 2))) return false;
        marked.add(b.humanId);
        return true;
      });
      previous.current = boxes;
      setLayout((old) => (JSON.stringify(old) === JSON.stringify({ boxes, marks }) ? old : { boxes, marks }));
    };
    draw(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [stage, bubbles, humans, showThoughts, translate]);
  return (
    <div ref={root} className="qh-bubbles" aria-live="polite">
      {layout.marks.map((m) => (
        <span key={m.id} className="qh-speech-mark" style={{ left: m.x - 8, top: m.y - 17 }}>
          ···
        </span>
      ))}
      {layout.boxes.map((p) => {
        const b = bubbles.find((b) => b.id === p.id);
        if (!b) return null;
        const text = bubbleText(b, translate),
          name = humans.find((h) => h.id === b.humanId)?.name;
        const left = Math.max(p.left + 10, Math.min(p.left + p.width - 10, p.x)),
          top = Math.max(p.top + 1, Math.min(p.top + p.height - 1, p.y));
        return (
          <div
            key={p.id}
            className="qh-utterance"
            onMouseEnter={() => setExpanded(b.id)}
            onMouseLeave={() => setExpanded(null)}
            onBlur={() => setExpanded(null)}
          >
            <svg className="qh-tail" aria-hidden="true">
              <path
                d={`M${left - 4} ${top} Q${left} ${(top + p.y) / 2} ${p.x} ${p.y - 2} L${left + 4} ${top} Z`}
              />
            </svg>
            <button
              type="button"
              data-testid={`bubble-${b.kind}`}
              className={`qh-bubble qh-bubble-${b.kind}`}
              aria-label={`${name}, ${label[b.kind]}. ${text}`}
              aria-expanded={expanded === p.id}
              onFocus={() => setExpanded(b.id)}
              onClick={() => setExpanded(b.id)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setExpanded(null);
                }
              }}
              style={{ left: p.left, top: p.top, width: p.width, height: p.height }}
            >
              <strong>
                {b.kind === 'prayer' ? '✦ ' : b.kind === 'thought' ? '◌ ' : ''}
                {name}
              </strong>
              <span className="qh-bubble-text">{text}</span>
            </button>
            {expanded === p.id && (
              <div
                role="tooltip"
                className="qh-bubble-full"
                style={{
                  left: p.left,
                  top: p.top,
                  maxHeight: Math.max(p.height, window.innerHeight - p.top - 10),
                  width: p.width,
                }}
              >
                <strong>
                  {name} · {label[b.kind]}
                </strong>
                <br />
                {text}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
