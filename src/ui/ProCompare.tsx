import { useMemo } from "react";
import { compareText, proSteps, sourceText } from "../core/matchStarts";
import type { MatchStart } from "../core/matchStarts";
import type { MetricId } from "../core/progress";
import { ProReplay } from "./ProReplay";

export function ProCompare({
  start,
  metrics,
}: {
  start: MatchStart;
  metrics: Partial<Record<MetricId, number>>;
}) {
  const steps = useMemo(() => proSteps(start), [start]);
  return (
    <section aria-labelledby="pro-title">
      <h3 id="pro-title">You and the pro</h3>
      <p>{compareText(start, metrics)}</p>
      <p className="step-note">{sourceText(start)}</p>
      {steps.length > 0 && <ProReplay steps={steps} />}
    </section>
  );
}
