import { STRUCTURES } from "../core/structures";
import { GENERATED_LABEL } from "../core/vision";
import type { VisionQuestion } from "../core/vision";
import { SourceNote } from "./SourceNote";

/**
 * Where the board came from. Generated stacks are labelled as such; the page of
 * a board from the wiki is named once the answer is revealed, as its name would
 * give a structure question away.
 */
export function VisionSource({
  q,
  revealed = false,
}: {
  q: VisionQuestion;
  revealed?: boolean;
}) {
  const { source } = q;
  if (source === "generated") return <p className="step-note vision-source">{GENERATED_LABEL}</p>;
  if (!revealed) return <p className="step-note vision-source">Position from the Hard Drop wiki</p>;
  return <SourceNote sources={[STRUCTURES.find((s) => s.id === source.structure)!.source]} />;
}
