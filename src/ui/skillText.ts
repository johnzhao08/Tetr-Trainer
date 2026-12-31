// Where the player stands on a skill level, in words.
import { gateValues, METRIC_INFO } from "../core/progress";
import type { Gate, Progress } from "../core/progress";
import type { Check, LevelStatus, SkillLevel } from "../core/skills";
import { tierStatus } from "../core/spinVision";
import { statusText } from "./SpinMenu";

function nowText(gate: Gate, check: Check, label: string, progress: Progress) {
  const { drillId, metric, over, minPps, target } = gate;
  const { value } = check;
  const unit = drillId === "spar" ? "matches" : "runs";
  const played = () =>
    over === "best" ? "" : `${gateValues(progress, gate).length} of ${over.recent} ${unit}${minPps ? " at this speed" : ""} played`;
  if (metric === "win") {
    if (over === "best") return value === 1 ? "You have won a match" : "No win yet";
    if (value === null) return played();
    return `Your last ${over.recent} ${unit}: ${Math.round(value * over.recent)} won`;
  }
  // The whole-number formats would round an average up to a goal it missed.
  const plain = metric === "best7" || metric === "attack7"
    ? (n: number) => n.toFixed(1)
    : METRIC_INFO[metric].format;
  const format = (n: number) =>
    check.progress < 1 && plain(n) === plain(target) ? `just ${n > target ? "over" : "under"} ${plain(n)}` : plain(n);
  if (over === "best") return `Your best: ${value === null ? "none yet" : format(value)}`;
  if (value === null) return `${label && `${label[0].toUpperCase()}${label.slice(1)}: `}${played()}`;
  return `Your last ${over.recent} ${unit}${label && `, ${label}`}: ${format(value)}`;
}

/** One line and bar share for each thing the level asks for. */
export function levelRows(level: SkillLevel, status: LevelStatus, progress: Progress) {
  // Until an average has all its runs, each line would only count them again.
  const checks = "gates" in level && status.checks.every((c) => c.value === null) ? status.checks.slice(0, 1) : status.checks;
  return checks.map((check, i) => {
    if ("tiers" in level)
      return { text: `${check.label}: ${statusText(tierStatus(progress, level.tiers[i]))}`, share: check.progress };
    // With two things to reach, each line says which one it is.
    const label = checks.length > 1 ? check.label[0].toLowerCase() + check.label.slice(1) : "";
    return { text: nowText(level.gates[i], check, label, progress), share: check.progress };
  });
}
