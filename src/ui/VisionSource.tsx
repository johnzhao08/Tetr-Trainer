import { STRUCTURES } from "../core/structures";
import { GENERATED_LABEL } from "../core/vision";
import type { VisionQuestion } from "../core/vision";
import { LicenseLink, SourceNote, WikiLink } from "./SourceNote";

/**
 * Where the board came from. Stacks that hold nothing from the wiki are labelled as
 * generated. Before the answer only the wiki is named: the page is called like the
 * answer of a structure question. Of the yes or no questions only a yes is built on a
 * structure, so all of them get the same line.
 */
export function VisionSource({
  q,
  revealed = false,
}: {
  q: VisionQuestion;
  revealed?: boolean;
}) {
  const { source } = q;
  const text =
    q.kind === "noSlot" ? "Some of these boards are built on positions"
    : source === "generated" ? null
    : source.built ? "Random pieces on a position"
    : "Position";
  if (!revealed && text)
    return (
      <p className="step-note vision-source">
        {text} from the <WikiLink /> (<LicenseLink />)
      </p>
    );
  if (source === "generated") return <p className="step-note vision-source">{GENERATED_LABEL}</p>;
  return (
    <SourceNote
      label={source.built ? "Random pieces on a board from" : "Board from"}
      sources={[STRUCTURES.find((s) => s.id === source.structure)!.source]}
    />
  );
}
