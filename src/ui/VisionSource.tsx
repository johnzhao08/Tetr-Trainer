import { STRUCTURES } from "../core/structures";
import { GENERATED_LABEL } from "../core/vision";
import type { VisionQuestion } from "../core/vision";
import { LicenseLink, SourceNote, WikiLink } from "./SourceNote";

/**
 * Where the board came from. Stacks that hold nothing from the wiki are labelled as
 * generated. The page of a board from the wiki is named once the answer is revealed,
 * as its name would give a structure question away.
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
  if (!revealed)
    return (
      <p className="step-note vision-source">
        {source.built ? "Random pieces on a position" : "Position"} from the <WikiLink /> (
        <LicenseLink />)
      </p>
    );
  return (
    <SourceNote
      label={source.built ? "Random pieces on a board from" : "Board from"}
      sources={[STRUCTURES.find((s) => s.id === source.structure)!.source]}
    />
  );
}
