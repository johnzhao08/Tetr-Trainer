import { lessonSpinTier } from "../core/lesson";
import type { Lesson } from "../core/lesson";
import type { Progress } from "../core/progress";
import { TIERS } from "../core/spinVision";

/** Where a structure lesson ends: practise its spin on real match boards. */
export function LessonSpinLink({
  lesson,
  progress,
  onSpin,
}: {
  lesson: Lesson;
  progress: Progress;
  onSpin: (tier: string) => void;
}) {
  const tier = TIERS.find((t) => t.id === lessonSpinTier(progress, lesson));
  if (!tier) return null;
  return (
    <div className="puzzle-result">
      <p>Now find the spin on real match boards.</p>
      <button className="button primary" onClick={() => onSpin(tier.id)}>
        Spin vision: {tier.title}
      </button>
    </div>
  );
}
