import type { DrillDef } from "../core/drill";
import { GUIDES } from "../core/guides";

/** Leads from a drill to the page that explains it, if there is one. */
export function GuideLink({ def, onGuide }: { def: DrillDef; onGuide?: (id: string) => void }) {
  const guide = onGuide && GUIDES.find((g) => g.id === def.guide);
  return guide ? (
    <button className="button" onClick={() => onGuide(guide.id)}>{guide.title}: how to do it, on example boards</button>
  ) : null;
}
