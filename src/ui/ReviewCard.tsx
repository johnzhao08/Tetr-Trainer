import { parseItem } from "../core/openerReview";
import { dueItems } from "../core/review";
import type { Training } from "../core/training";
import { More } from "./More";

/** Openers that are due again, and the rating of each theme behind a click. Nothing without either. */
export function ReviewCard({ training, now, instantSoftDrop, onReviewOpener }: {
  training: Training;
  now: number;
  instantSoftDrop: boolean;
  onReviewOpener: (item: string) => void;
}) {
  const due = dueItems({ items: training.review }, now)
    .filter((i) => i.kind === "opener" && parseItem(i.id, instantSoftDrop));
  const ratings = Object.entries(training.players).sort(
    (a, b) => b[1].rating - a[1].rating || (a[0] < b[0] ? -1 : 1),
  );
  if (!due.length && !ratings.length) return null;
  return (
    <section className="level-section" aria-labelledby="review-title">
      <div className="level-heading">
        <h2 id="review-title">Your openers</h2>
      </div>
      {due.length > 0 ? (
        <button className="button" onClick={() => onReviewOpener(due[0].id)}>
          Practise {due.length} due
        </button>
      ) : <p className="step-note">Nothing is due now.</p>}
      {ratings.length > 0 && (
        <More title="Rating by theme">
          <ul className="rating-list">
            {ratings.map(([theme, g]) => (
              <li key={theme}>
                <span>{theme}</span>
                <strong>{Math.round(g.rating)}</strong>
                <span className="rating-rd">&plusmn; {Math.round(g.rd)}</span>
              </li>
            ))}
          </ul>
        </More>
      )}
    </section>
  );
}
