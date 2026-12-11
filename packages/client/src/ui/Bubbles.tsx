import type { HumanView } from '@qh/contracts';
import type { Stage } from '../render/Stage.js';
import { bubbleText, type Bubble } from '../render/bubbles.js';

/** Parchment bubbles over the map: speech, dashed thoughts, prayer flames. */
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
  const shown = bubbles.filter((b) => b.kind !== 'thought' || showThoughts);
  return (
    <div className="qh-bubbles" aria-live="polite">
      {shown.map((b) => {
        const human = humans.find((h) => h.id === b.humanId);
        if (!human || !human.alive) return null;
        const pos = stage?.screenFor(human.x, human.y);
        if (!pos) return null;
        return (
          <div
            key={`${b.id}-${b.kind}`}
            className={`qh-bubble qh-bubble-${b.kind}`}
            data-testid={`bubble-${b.kind}`}
            style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
          >
            {b.kind === 'prayer' ? <span className="qh-candle" aria-label="prayer">🕯</span> : null}
            <span className="qh-bubble-text">{bubbleText(b, translate)}</span>
          </div>
        );
      })}
    </div>
  );
}
