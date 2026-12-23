import { boardRows, botLabel } from "../core/bot";
import type { Band } from "../core/coach";
import type { DrillFlag } from "../core/dig";
import type { DrillSession } from "../core/drillSession";
import type { Stage } from "../core/curriculum";
import { drillGates, gateText } from "../core/drillLookup";
import { BAND_TEXT, endText, flagText, paceText, remaining } from "../core/drillView";
import type { GameState } from "../core/game";
import { incomingText, pendingLines, readiness } from "../core/incoming";
import { METRIC_INFO } from "../core/progress";
import type { MetricId } from "../core/progress";
import { competitiveMetrics } from "../core/stats";
import { TOP_OUT_HEIGHT } from "../core/opponent";
import {
  B2B_WARNING_GAP,
  b2bGap,
  b2bWarning,
  rivalOf,
  spikeWindow,
} from "../core/versus";
import { MiniBoard } from "./MiniBoard";

/** B2B at which the next attack gets the Surge bonus. */
export const SURGE_AT = 4;

// What this run is for and how the last placement went; read at a glance.
export function DrillGoal({
  session,
  state,
  stage,
}: {
  session: DrillSession;
  state: GameState;
  stage: Stage;
}) {
  const { def } = session;
  const left = remaining(def, {
    pieces: state.pieces,
    lines: state.lines,
    garbageCleared: state.stats.garbageCleared,
    elapsedMs: session.elapsedMs,
  });
  const pass = drillGates(stage, def.id).map(gateText);
  return (
    <section className="drill-goal" aria-label="Goal">
      <div className="hud-objective">
        {left.map((item) => (
          <div key={item.label}>
            <span className="section-label">{item.label.toUpperCase()}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>
      <p className="goal-pass">
        {pass.length > 0 ? `To pass: ${pass.join("; ")}` : `${endText(def.end)}.`}
      </p>
      {session.violations.length > 0 && (
        <p className="violations" role="status">
          Violations: {session.violations.length}
          {def.failOn?.violations !== undefined && ` of ${def.failOn.violations}`}
        </p>
      )}
      <CoachChip review={session.reviews[state.pieces - 1]} index={state.pieces - 1} />
    </section>
  );
}

const LIVE: readonly MetricId[] = ["pps", "app", "finesse"];

// Rendered from the session on every refresh; `state` only triggers it.
export function DrillHud({
  session,
  state,
}: {
  session: DrillSession;
  state: GameState;
}) {
  const { def } = session;
  const live = competitiveMetrics(state.stats, state.pieces, session.elapsedMs);
  const pace = session.pace;
  const surge = state.b2b >= SURGE_AT;
  // The scored metric leads when it can be shown live.
  const order = LIVE.includes(def.primary)
    ? [def.primary, ...LIVE.filter((m) => m !== def.primary)]
    : LIVE;
  const stats: [string, string, boolean][] = [
    ...order.map((m): [string, string, boolean] => [
      METRIC_INFO[m].label,
      METRIC_INFO[m].format(live[m as "pps" | "app" | "finesse"]),
      m === def.primary,
    ]),
    ["Combo", String(Math.max(0, state.combo)), false],
    ["B2B", String(Math.max(0, state.b2b)), false],
  ];
  return (
    <aside className="drill-hud" aria-label="Drill status">
      {pace !== null && (
        <p className={pace >= 0 ? "pace ahead" : "pace behind"}>
          Pace: {paceText(pace)}
        </p>
      )}
      <dl className="hud-stats">
        {stats.map(([label, value, scored]) => (
          <div key={label} className={scored ? "scored" : undefined}>
            <dt>
              {label}
              {scored && <span className="visually-hidden"> (scored)</span>}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className={surge ? "surge charged" : "surge"} aria-live="polite">
        {surge ? "Surge charged" : `Surge at B2B ${SURGE_AT}`}
      </p>
      <VersusInfo state={state} />
    </aside>
  );
}

/** Opponent height, B2B gap and spike window; nothing without an opponent. */
export function VersusInfo({
  state,
}: {
  state: Pick<GameState, "b2b" | "opponent"> & { bot?: GameState["bot"] };
}) {
  const opp = rivalOf({ opponent: state.opponent, bot: state.bot ?? null });
  if (!opp) return null;
  const gap = b2bGap(state.b2b, opp);
  const fill = Math.min(TOP_OUT_HEIGHT, opp.height);
  return (
    <div className="versus-info" aria-label="Opponent status">
      <div
        className="opp-height"
        role="meter"
        aria-label="Opponent height"
        aria-valuemin={0}
        aria-valuemax={TOP_OUT_HEIGHT}
        aria-valuenow={fill}
      >
        <span style={{ width: `${(fill / TOP_OUT_HEIGHT) * 100}%` }} />
      </div>
      {state.bot && (
        <MiniBoard
          className="mini-board bot-board"
          rows={boardRows(state.bot.board)}
          label="Bot board"
        />
      )}
      {state.bot && <p className="versus-line">{botLabel(state.bot)}</p>}
      <p className="versus-line">
        {opp.alive ? `Opponent height ${opp.height}` : "Opponent topped out"} ·
        B2B {Math.max(0, opp.b2b)} (gap {gap >= 0 ? "+" : ""}
        {gap})
      </p>
      <p className="versus-flags" role="status" aria-live="polite">
        {b2bWarning(state.b2b, opp) && (
          <span className="versus-warning">
            {B2B_WARNING_GAP}+ B2B behind
            {opp.surge ? ": a Surge is coming" : ""}
          </span>
        )}
        {spikeWindow(opp) && (
          <span className="versus-spike">Spike window: send now</span>
        )}
      </p>
    </div>
  );
}

// Small non-blocking feedback for the latest placement.
export function CoachChip({
  review,
  index,
}: {
  review: { band: Band; flags: readonly DrillFlag[] } | undefined;
  index: number;
}) {
  return (
    <div className="coach-slot" role="status" aria-live="polite">
      {review && (
        <span key={index} className={`coach-chip band-${review.band}`}>
          <strong>{BAND_TEXT[review.band]}</strong>
          {review.flags.length > 0 && (
            <span>{review.flags.map(flagText).join(", ")}</span>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * Vertical bar of garbage waiting to land, beside the board, the next packet at
 * the bottom. A packet fills up as it gets ready. `now` is the game's own clock.
 * The bar is 20 lines tall, or taller when more are waiting.
 */
export function IncomingMeter({ state, now }: { state: GameState; now: number }) {
  const lines = pendingLines(state.incoming);
  const tall = Math.max(20, lines);
  const text = incomingText(state.incoming, now);
  return (
    <div
      className="incoming-meter"
      role="meter"
      aria-label="Incoming garbage lines"
      aria-valuemin={0}
      aria-valuemax={20}
      aria-valuenow={Math.min(20, lines)}
      aria-valuetext={text}
      title={text}
    >
      {state.incoming.map((entry, i) => (
        <span key={i} style={{ height: `${(entry.lines * 100) / tall}%` }}>
          <i style={{ height: `${Math.floor(readiness(entry, now) * 100)}%` }} />
        </span>
      ))}
    </div>
  );
}
