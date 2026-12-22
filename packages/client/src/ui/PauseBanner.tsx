import type { PauseNews } from '@qh/contracts';

/** C-PAGE-R4 §1: the world stopped by itself. Says why, and offers to go on. */
export function PauseBanner({
  news,
  onGoOn,
  onOpenPrayer,
  onDontStop,
}: {
  news: PauseNews;
  onGoOn: () => void;
  onOpenPrayer: (prayerId: number) => void;
  onDontStop: () => void;
}) {
  const { prayerId } = news;
  return (
    <div className="qh-autopause" role="status" data-testid="autopause">
      <span>Paused: {news.text}</span>
      <button type="button" className="qh-small" data-testid="autopause-go" onClick={onGoOn}>
        Go on
      </button>
      {prayerId !== null ? (
        <button type="button" className="qh-small" data-testid="autopause-open" onClick={() => onOpenPrayer(prayerId)}>
          Read the prayer
        </button>
      ) : null}
      <button type="button" className="qh-small" data-testid="autopause-stop" onClick={onDontStop}>
        Don&apos;t stop for this again
      </button>
    </div>
  );
}
