import type { MutableRefObject } from 'react';
import { useEffect, useState } from 'react';
import type { Stage } from '../render/Stage.js';
import { coveredRects } from './Drawer.js';

const tools = [
  ['island', 'Island (I)', 'M2 16Q5 21 11 18T22 17M3 13Q5 11 8 11L12 5 16 11Q20 11 21 13Z'],
  ['village', 'Village (V)', 'M2 12 8 5 14 12M4 10v9h9v-9M8 19v-5M14 8l3-3 5 6M16 18h5v-8'],
  [
    'person',
    'Selected person (P)',
    'M7 20H3v-4M17 20h4v-4M3 8V4h4M21 8V4h-4M9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0M7 17q5-8 10 0',
  ],
  ['auto', 'Watch events (A)', 'M2 12Q12-2 22 12Q12 26 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
  ['cinema', 'Cinema (C)', 'M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5M10 9l5 3-5 3Z'],
] as const;
export function CameraControls({
  stage,
  auto,
  setAuto,
  selected,
  following,
  follow,
  cinema,
  leaveTalk,
}: {
  stage: MutableRefObject<Stage | null>;
  auto: boolean;
  setAuto: (v: boolean) => void;
  selected: number | null;
  following: number | null;
  follow: (id: number | null) => void;
  cinema: () => void;
  leaveTalk: () => void;
}) {
  const [hint, setHint] = useState('');
  function choose(key: string) {
    if (key === 'cinema') {
      cinema();
      return;
    }
    if ((key === 'person' || key === 'follow') && selected === null) return;
    stage.current?.frameSpeaker(null);
    leaveTalk();
    setAuto(key === 'auto' && !auto);
    follow(key === 'follow' && following !== selected ? selected : null);
    if (key === 'auto')
      setHint(!auto ? 'Watching for events. Touch the map to stop.' : 'Automatic camera off');
    if (key === 'island' || key === 'village' || key === 'person' || key === 'follow')
      stage.current?.view(key === 'follow' ? 'person' : key, coveredRects());
  }
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(''), 3200);
    return () => clearTimeout(timer);
  }, [hint]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        document.querySelector('[aria-modal=true],.qh-cinema-exit') ||
        (e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')
      )
        return;
      const tool = (
        {
          KeyI: 'island',
          KeyV: 'village',
          KeyP: 'person',
          KeyF: 'follow',
          KeyA: 'auto',
          KeyC: 'cinema',
        } as Record<string, string>
      )[e.code];
      if (tool) {
        e.preventDefault();
        choose(tool);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <div className="qh-camera" role="group" aria-label="Camera">
      {tools.map(([id, label, path]) => (
        <button
          type="button"
          key={id}
          title={label}
          aria-label={label}
          data-testid={'camera-' + id}
          disabled={id === 'person' && selected === null}
          aria-pressed={id === 'auto' ? auto : undefined}
          onClick={() => choose(id)}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={path} />
          </svg>
        </button>
      ))}
      {hint && auto && (
        <span role="status" className="qh-camera-hint" data-map-cover>
          {hint}
        </span>
      )}
    </div>
  );
}
export function CinemaExit({ leave }: { leave: () => void }) {
  const [hint, setHint] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setHint(false), 3400);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="qh-cinema-exit" data-testid="cinema-exit" onClick={leave}>
      {hint && <p role="status">Press Escape or tap anywhere to bring back the controls.</p>}
    </div>
  );
}
