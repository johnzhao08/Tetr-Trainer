import { clockText } from "../core/drillView";
import type { GameState } from "../core/game";
import { METRIC_INFO } from "../core/progress";
import { termLabel } from "../core/glossary";
import type { GlossaryId } from "../core/glossary";
import { competitiveMetrics } from "../core/stats";
import { Chain, Tiles } from "./DrillHud";
import { MetricGrid } from "./MetricGrid";
import type { MetricItem } from "./MetricGrid";
import { More } from "./More";

/** Opponent and gravity settings freeplay can run under. */
export type Pressure = "off" | "league" | "opponent" | "spar" | "slow";

export const PRESSURE_LABELS: Record<Pressure, string> = {
  off: "No gravity",
  league: "League gravity",
  opponent: "Gravity and 30 APM of garbage",
  spar: "Bot at your level",
  slow: "At most 1.5 PPS",
};

/** Numbers of the current freeplay game: four in sight, the others explained behind a click. */
export function FreeplayStats({ state, onToggle }: {
  state: GameState & { elapsedMs: number };
  /** Called after a mouse click opens or closes something. */
  onToggle?: () => void;
}) {
  const live = competitiveMetrics(state.stats, state.pieces, state.elapsedMs);
  const row = (id: GlossaryId, value: string): MetricItem => ({ id, label: termLabel(id), value });
  return (
    <section className="freeplay-stats" aria-label="This game">
      <Tiles
        items={[
          { id: "lines", value: String(state.lines) },
          { id: "pps", value: METRIC_INFO.pps.format(live.pps) },
          { id: "app", value: METRIC_INFO.app.format(live.app) },
          { id: "b2b", value: String(Math.max(0, state.b2b)) },
        ]}
      />
      <div className="last-clear">
        {/* The name of the last clear, such as T-spin Double. */}
        <p aria-live="polite" aria-atomic="true">
          {state.lastEvent && (
            <strong key={state.lastEvent.id} className={`clear-indicator${state.lastEvent.tspin ? " tspin" : ""}`}>
              {state.lastEvent.label}
            </strong>
          )}
        </p>
        <Chain state={state} />
      </div>
      <More title="More numbers" onToggle={onToggle}>
        <MetricGrid
          onToggle={onToggle}
          items={[
            row("timeMs", clockText(state.elapsedMs)),
            row("pieces", String(state.pieces)),
            row("apm", METRIC_INFO.apm.format(live.apm)),
            row("vs", live.vs.toFixed(1)),
            row("finesse", METRIC_INFO.finesse.format(live.finesse)),
            row("kpp", METRIC_INFO.kpp.format(live.kpp)),
            row("attack", String(state.stats.attack)),
          ]}
        />
      </More>
    </section>
  );
}
