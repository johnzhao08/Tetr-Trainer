import { botLabel } from "./bot";
import { cells } from "./board";
import type { Board, Piece } from "./board";
import type { DrillDef } from "./drill";
import type { EndReason } from "./drillSession";

export function endText(end: DrillDef["end"]): string {
  const parts: string[] = [];
  if (end.pieces !== undefined) parts.push(`place ${end.pieces} pieces`);
  if (end.lines !== undefined) parts.push(`clear ${end.lines} lines`);
  if (end.garbage) parts.push("dig out all the garbage");
  if (end.clean) parts.push("fix every covered hole");
  if (end.opponentKO)
    parts.push(`top out the opponent${end.timeMs === undefined ? "" : ` within ${Math.round(end.timeMs / 60_000)} minutes`}`);
  else if (end.timeMs !== undefined)
    parts.push(`survive ${Math.round(end.timeMs / 1000)} seconds`);
  const text = parts.join(", or ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One decimal, or two when the speed needs them: 2.0, 1.98. */
export const ppsText = (pps: number) =>
  pps.toFixed(Number(pps.toFixed(1)) === pps ? 1 : 2);

/** Rules that change how the drill plays, one short line each. */
export function constraintLines(def: DrillDef): string[] {
  const out: string[] = [];
  if (def.noHold) out.push("No hold: pressing hold breaks the rule.");
  if (def.quadsOnly)
    out.push("Quads only: clearing 1 to 3 lines breaks the rule, spins included.");
  if (def.failOn?.violations !== undefined)
    out.push(`Fails after ${def.failOn.violations} rule breaks.`);
  if (def.failOn?.overPro !== undefined)
    out.push(
      `Fails if you use ${def.failOn.overPro} times as many pieces as the pro without reaching the goal.`,
    );
  if (def.targetPps !== undefined)
    out.push(
      `Pacer at ${ppsText(def.targetPps)} PPS${def.paceRank ? `, the average of ${def.paceRank} rank players` : ""}. When a goal names a speed, only runs at that speed or faster count.`,
    );
  const o = def.options;
  if (o?.ppsCap)
    out.push(
      `Speed cap: ${o.ppsCap.toFixed(1)} PPS. A drop made early waits and locks when the cap allows.`,
    );
  if (o?.gravity) out.push("Gravity is on and pieces lock by themselves.");
  if (o?.cheese) out.push(`Garbage: ${o.cheese.total} lines to dig.`);
  if (o?.bot)
    out.push(`${botLabel(o.bot)} It has its own board and sends you garbage.`);
  if (o?.opponent)
    out.push(def.opener
      ? `The opponent repeats the attacks of a real ${def.against ? `player who started with this opener, at the average speed of ${def.opener} rank` : `${def.opener} rank player who strikes early`}. What you send only cancels or lands; it does not change what they do. When the recording ends, they go on at the same rate.`
      : `An opponent sends garbage at about ${o.opponent.apm} APM.`);
  if (o?.openerPhase)
    out.push(
      `Opener phase: for the first ${o.openerPhase} pieces, each attack line cancels 2 incoming lines when you are behind.`,
    );
  if (o?.garbageIncrease)
    out.push(
      `After ${Math.round((o.garbageMarginMs ?? 180000) / 1000)} seconds all attack grows stronger every second.`,
    );
  if (def.startIncoming || def.start === "survive")
    out.push("Garbage is already on its way. Clear lines to cancel it.");
  if (def.failOn?.topOut === false) out.push("Topping out just ends the run.");
  return out;
}

export type Remaining = { label: string; value: string };

/** Minutes and whole seconds: "1:05". */
export function clockText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Progress toward each end condition, as "left" counters for the HUD. */
export function remaining(
  def: DrillDef,
  now: { pieces: number; lines: number; garbageCleared: number; elapsedMs: number },
): Remaining[] {
  const { end, options } = def;
  const out: Remaining[] = [];
  const left = (n: number) => String(Math.max(0, n));
  if (end.pieces !== undefined)
    out.push({ label: "Pieces left", value: left(end.pieces - now.pieces) });
  if (end.lines !== undefined)
    out.push({ label: "Lines left", value: left(end.lines - now.lines) });
  if (end.garbage && options?.cheese)
    out.push({
      label: "Garbage left",
      value: left(options.cheese.total - now.garbageCleared),
    });
  if (end.timeMs !== undefined)
    out.push({ label: "Time left", value: clockText(Math.max(0, Math.ceil((end.timeMs - now.elapsedMs) / 1000)) * 1000) });
  return out;
}

export function paceText(delta: number): string {
  const n = Math.abs(delta).toFixed(1);
  return delta >= 0 ? `${n} pieces ahead` : `${n} pieces behind`;
}

export const END_TEXT: Record<EndReason, string> = {
  pieces: "All pieces placed.",
  lines: "Line goal reached.",
  garbage: "All garbage cleared.",
  clean: "No covered holes left.",
  tooSlow: "Too many pieces compared with the pro.",
  time: "Time is up.",
  timeout: "Time up: no KO.",
  opponentKO: "The opponent topped out. You win.",
  topOut: "You topped out.",
  violations: "Too many rule breaks.",
};

/**
 * Top-down text rows for MiniBoard: the stack plus two rows of headroom
 * (at least 6 rows). The landing cells are marked "*" as an outline.
 */
export function boardRows(board: Board, landing?: Piece): string[] {
  const target = new Set(
    landing ? cells(landing).map(([x, y]) => `${x},${y}`) : [],
  );
  let top = 0;
  board.forEach((row, y) => {
    if (row.some(Boolean) || row.some((_, x) => target.has(`${x},${y}`))) top = y;
  });
  const count = Math.min(board.length, Math.max(6, top + 3));
  const rows: string[] = [];
  for (let y = count - 1; y >= 0; y--)
    rows.push(
      Array.from({ length: 10 }, (_, x) =>
        target.has(`${x},${y}`) && !board[y][x] ? "*" : (board[y][x] ?? "."),
      ).join(""),
    );
  return rows;
}

/** The same rows in words, from the floor up, for who cannot see the board. */
export function rowsInWords(rows: readonly string[]): string {
  const spans = (row: string, cell: RegExp) =>
    [...row.matchAll(cell)].map(({ index, 0: { length } }) =>
      length > 1 ? `${index + 1} to ${index + length}` : `${index + 1}`).join(", ");
  return [...rows].reverse().flatMap((row, i) => {
    const parts = [["filled", spans(row, /[^.*]+/g)], ["outlined", spans(row, /\*+/g)]].filter(([, at]) => at);
    return parts.length ? [`Row ${i + 1}: ${parts.map((part) => part.join(" ")).join("; ")}.`] : [];
  }).join(" ");
}
