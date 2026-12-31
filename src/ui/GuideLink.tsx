import type { DrillDef } from "../core/drill";
import { GUIDES } from "../core/guides";

/** Leads from a drill to the page that explains it, if there is one. */
export function GuideLink({ def, onGuide }: { def: DrillDef; onGuide?: (id: string) => void }) {
  const guide = onGuide && GUIDES.find((g) => g.id === def.guide);
  return guide ? (
    <button className="text-button guide-link" onClick={() => onGuide(guide.id)}>How to do it: {guide.title}</button>
  ) : null;
}
