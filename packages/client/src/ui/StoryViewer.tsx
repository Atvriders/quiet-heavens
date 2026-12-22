import { useNames } from './names.js';
import { useEffect, useState } from 'react';
import type { StoryView } from '@qh/contracts';
import { api } from '../api/http.js';

/** P5.8 story viewer: every version of every story, who holds it, and how faithful it is. */
export function StoryViewer({ worldId, onClose }: { worldId: string; onClose: () => void }) {
  const [stories, setStories] = useState<StoryView[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<StoryView[]>(`/worlds/${worldId}/stories`)
        .then((list) => !cancelled && setStories(list))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);

  const nameOf = useNames(
    worldId,
    stories?.flatMap((story) => story.versions.flatMap((v) => [v.holderId, v.fromId])) ?? [],
  );
  return (
    <section className="qh-panel wide" data-testid="story-viewer" aria-label="Stories">
      <header className="qh-panel-head">
        <h2>Stories</h2>
        <button type="button" className="qh-small" onClick={onClose} aria-label="Close stories">
          Close
        </button>
      </header>
      {stories === null ? (
        <p className="qh-sub">Gathering stories…</p>
      ) : stories.length === 0 ? (
        <p className="qh-sub">
          When someone passes on a story, you can compare each telling with the first one here.
        </p>
      ) : (
        stories.map((story) => (
          <article key={story.id} className="qh-story" data-testid="story-block">
            <h3>First telling</h3>
            <blockquote>{story.originalText}</blockquote>
            <ul className="qh-story-versions">
              {story.versions.map((v, i) => (
                <li key={`${v.holderId}-${i}`} data-testid="story-version" className="qh-story-version">
                  <span className="qh-sub">
                    held by {nameOf(v.holderId)} · generation {v.generation}
                    {v.fromId !== null ? ` · from ${nameOf(v.fromId)}` : ''}
                    {v.written ? ' · written' : ''}
                  </span>
                  <p>{v.text}</p>
                  <small>
                    {v.text === story.originalText
                      ? 'The words are unchanged.'
                      : v.written
                        ? 'Written in different words.'
                        : 'Retold in different words.'}
                  </small>
                  <div
                    className="qh-fidelity"
                    role="progressbar"
                    aria-label={`Fidelity of version held by ${nameOf(v.holderId)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(v.fidelity * 100)}
                  >
                    <span style={{ width: `${Math.round(v.fidelity * 100)}%` }} />
                  </div>
                  <span className="qh-sub" data-testid="fidelity-value">
                    fidelity {Math.round(v.fidelity * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))
      )}
    </section>
  );
}
