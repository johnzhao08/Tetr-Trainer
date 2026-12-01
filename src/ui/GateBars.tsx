import { STRETCH } from "../core/curriculum";
import type { Stage } from "../core/curriculum";
import { findDrill, gateText } from "../core/drillLookup";
import { evaluateGate, METRIC_INFO } from "../core/progress";
import type { Gate, Progress } from "../core/progress";

function gateTitle(gate: Gate): string {
  return (
    findDrill(gate.drillId)?.drill.title ??
    (gate.drillId.startsWith("vision:")
      ? `T-spin vision ${gate.drillId.slice(7)}`
      : gate.drillId)
  );
}

function GateRow({
  gate,
  progress,
  showTitle,
}: {
  gate: Gate;
  progress: Progress;
  showTitle: boolean;
}) {
  const status = evaluateGate(progress, gate);
  const title = gateTitle(gate);
  const text = gateText(gate);
  const value =
    status.value === null
      ? "No qualifying runs yet"
      : `Now ${METRIC_INFO[gate.metric].format(status.value)}`;
  return (
    <li className={status.met ? "gate met" : "gate"}>
      <div className="gate-head">
        <span>
          {showTitle && `${title}: `}
          {text}
          {gate.label === STRETCH && " (stretch)"}
        </span>
        <strong>{status.met ? "Met" : value}</strong>
      </div>
      <div
        className="gate-bar"
        role="progressbar"
        aria-label={`${title}: ${text}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(status.progress * 100)}
        aria-valuetext={status.met ? "Met" : value}
      >
        <span style={{ width: `${status.progress * 100}%` }} />
      </div>
    </li>
  );
}

// The stage's gates, each with a labelled progress bar.
export function GateBars({ stage, progress }: { stage: Stage; progress: Progress }) {
  return (
    <ul className="gate-list" aria-label={`${stage.title} gates`}>
      {stage.gates.map((gate, i) => (
        <GateRow key={i} gate={gate} progress={progress} showTitle />
      ))}
    </ul>
  );
}

/** Required (non-stretch) gates that this one drill feeds. */
export function drillGates(stage: Stage, drillId: string): Gate[] {
  return stage.gates.filter((g) => g.drillId === drillId && g.label !== STRETCH);
}

// Just the pass conditions for one drill; nothing when it has none.
export function DrillGates({
  stage,
  drillId,
  progress,
  label,
}: {
  stage: Stage;
  drillId: string;
  progress: Progress;
  label: string;
}) {
  const gates = drillGates(stage, drillId);
  if (gates.length === 0) return null;
  return (
    <ul className="gate-list drill-gates" aria-label={label}>
      {gates.map((gate, i) => (
        <GateRow key={i} gate={gate} progress={progress} showTitle={false} />
      ))}
    </ul>
  );
}
