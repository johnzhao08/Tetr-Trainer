import { boardRows, botLabel } from "../core/bot";
import type { DrillSession } from "../core/drillSession";
import type { Stage } from "../core/curriculum";
import { drillGates } from "../core/drillLookup";
import { endText, paceText, remaining } from "../core/drillView";
import type { GameState } from "../core/game";
import { incomingText, pendingLines, readiness } from "../core/incoming";
import { explainTerm, termLabel } from "../core/glossary";
import type { GlossaryId } from "../core/glossary";
import { METRIC_INFO } from "../core/progress";
import type { Gate } from "../core/progress";
import { goalAims } from "../core/runGoals";
import { competitiveMetrics } from "../core/stats";
import { TOP_OUT_HEIGHT } from "../core/opponent";
import {
  B2B_WARNING_GAP,
  b2bWarning,
  rivalOf,
  spikeWindow,
} from "../core/versus";
import { MiniBoard } from "./MiniBoard";

/** B2B at which the next attack gets the Surge bonus. */
export const SURGE_AT = 4;

// What this run is for; read at a glance. The coach speaks only afterwards.
export function DrillGoal({
  session,
  state,
  stage,
  gates = stage ? drillGates(stage, session.def.id) : [],
}: {
  session: DrillSession;
  state: GameState;
  stage: Stage | null;
  /** Of the skill level, which replace those of the stage. */
  gates?: readonly Gate[];
}) {
  const { def } = session;
  const left = remaining(def, {
    pieces: state.pieces,
    lines: state.lines,
    garbageCleared: state.stats.garbageCleared,
    elapsedMs: session.elapsedMs,
  });
  const aims = goalAims(gates);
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
      {aims.length > 0 ? (
        <dl className="goal-aims">
          {aims.map(({ label, goal }) => <div key={label}><dt>{label}</dt><dd>{goal}</dd></div>)}
        </dl>
      ) : <p className="goal-pass">{endText(def.end)}.</p>}
      {session.violations.length > 0 && (
        <p className="violations" role="status">
          Rule breaks: {session.violations.length}
          {def.failOn?.violations !== undefined && ` of ${def.failOn.violations}`}
        </p>
      )}
    </section>
  );
}

/** Numbers of a running game; the scored one stands out. */
export function Tiles({ items }: { items: readonly { id: GlossaryId; value: string; scored?: boolean }[] }) {
  return (
    <dl className="hud-stats">
      {items.map(({ id, value, scored }) => (
        <div key={id} className={scored ? "scored" : undefined} title={explainTerm(id)}>
          <dt>
            {termLabel(id)}
            {scored && <span className="visually-hidden"> (scored)</span>}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A combo and a charged Surge, while there is one. */
export const Chain = ({ state: { combo, b2b } }: { state: Pick<GameState, "combo" | "b2b"> }) => (
  <p className="chain">
    {combo > 0 && <span>Combo {combo}</span>}
    <strong aria-live="polite">{b2b >= SURGE_AT && "Surge charged"}</strong>
  </p>
);

const LIVE = ["pps", "app", "finesse"] as const;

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
  const tile = (id: (typeof LIVE)[number]) => ({ id, value: METRIC_INFO[id].format(live[id]), scored: id === def.primary });
  // What the drill measures and can be shown live. The scored one leads.
  const shown = LIVE.filter((id) => id === "pps" || def.metrics.includes(id)).map(tile);
  return (
    <aside className="drill-hud" aria-label="Drill status">
      {pace !== null && (
        <p className={pace >= 0 ? "pace ahead" : "pace behind"}>
          Pace: {paceText(pace)}
        </p>
      )}
      <Tiles items={[...shown.filter((t) => t.scored), ...shown.filter((t) => !t.scored), { id: "b2b", value: String(Math.max(0, state.b2b)) }]} />
      <Chain state={state} />
      <VersusInfo state={state} />
    </aside>
  );
}

/** The opponent's board or height, B2B and spike window; nothing without an opponent. */
export function VersusInfo({
  state,
}: {
  state: Pick<GameState, "b2b" | "opponent"> & { bot?: GameState["bot"] };
}) {
  const opp = rivalOf({ opponent: state.opponent, bot: state.bot ?? null });
  if (!opp) return null;
  const fill = Math.min(TOP_OUT_HEIGHT, opp.height);
  return (
    <div className={state.bot ? "versus-info with-board" : "versus-info"} aria-label="Opponent status">
      {state.bot ? (
        <MiniBoard
          className="mini-board bot-board"
          rows={boardRows(state.bot.board)}
          label={`Bot board, height ${opp.height}`}
        />
      ) : (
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
      )}
      <div className="versus-line">
        {state.bot && <p>{botLabel(state.bot)}</p>}
        <p>
          {!opp.alive ? "Opponent topped out" : state.bot ? "Its" : `Opponent height ${opp.height},`} B2B {Math.max(0, opp.b2b)}
        </p>
      </div>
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
