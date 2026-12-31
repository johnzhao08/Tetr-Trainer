import type { Lesson } from "../core/lesson";
import { More } from "./More";

export function LessonOverview({
  lesson,
  onStart,
}: {
  lesson: Lesson;
  onStart: () => void;
}) {
  return (
    <section className="lesson-overview" aria-labelledby="lesson-summary">
      <h2 id="lesson-summary">{lesson.summary}</h2>
      <p><strong>When:</strong> {lesson.whenToUse}</p>
      <button className="button primary" onClick={onStart}>Start the first step</button>
      <More title="Why it matters">
        <p>{lesson.why}</p>
      </More>
      <More title="Common mistakes">
        <ul>
          {lesson.mistakes.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </More>
    </section>
  );
}
