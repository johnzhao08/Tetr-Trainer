/** In place of an older mistake while the coach looks for its answer, or when it has none. */
export function AnswerWait({ failed, onRetry, onNext }: {
  failed: boolean;
  onRetry: () => void;
  onNext: (() => void) | null;
}) {
  return (
    <main className="coach-look">
      {failed ? (
        <>
          <p role="alert">The coach could not find a move for this puzzle.</p>
          <div className="data-actions">
            <button className="button primary" onClick={onRetry}>Try again</button>
            {onNext && <button className="button" onClick={onNext}>Next puzzle</button>}
          </div>
        </>
      ) : (
        <p role="status">The coach is looking for the best move...</p>
      )}
    </main>
  );
}
