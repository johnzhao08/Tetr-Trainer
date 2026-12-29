// Keeps the direction key down from one piece to the next, so that its delay
// (DAS) has run already when the piece comes. The idea is on the Hard Drop wiki
// under "DAS Optimization"; the numbers on the page come from 300 real matches.

import { cells, emptyBoard, project } from "./board";
import type { Piece, Tetromino } from "./board";
import { landingKey, placements } from "./finesse";
import { Game } from "./game";
import type { SessionRecord } from "./progress";
import { nextRandom } from "./rng";
import { defaultSettings } from "./settings";
import type { Action, Settings } from "./settings";

export type Side = "left" | "right";
/** `step`: one column from where the piece appears, in place of the wall. */
export type ChargeTarget = { landing: Piece; side: Side; step: boolean };
export type ChargeResult = {
  type: Tetromino;
  correct: boolean;
  /** The piece before went the same way and this one goes to the wall. */
  chance: boolean;
  /** The key was down when the piece came. */
  kept: boolean;
  /** From when the piece came to its drop. */
  ms: number;
};

export const CHARGE_ID = "das-charge";
export const CHARGE_PIECES = 30;
/** Share of the chances to keep, with at most this many pieces beside the outline. */
export const CHARGE_GOAL = 0.8;
export const CHARGE_MISSES = 3;
const PREVIEWS = 3;

/** Where a piece can go with one turn at most: at the wall, or one step to that side. */
export function targetsOf(type: Tetromino, side: Side, step: boolean): Piece[] {
  return placements(type).flatMap(({ landing, path }) => {
    if (path.length > 2) return [];
    if (step) return path.filter((k) => k === side).length === 1 && !path.some((k) => k.startsWith("das")) ? [landing] : [];
    const xs = cells(landing).map(([x]) => x);
    return (side === "left" ? Math.min(...xs) === 0 : Math.max(...xs) === 9) ? [landing] : [];
  });
}

const middle = (ms: number[]) => (ms.length ? Math.round(ms.sort((a, b) => a - b)[ms.length >> 1]) : null);

export class ChargeDrill extends Game {
  /** For the piece in play, then for the next ones. */
  targets: ChargeTarget[] = [];
  results: ChargeResult[] = [];
  private down = new Set<Action>();
  private plan: Omit<ChargeTarget, "landing">[] = [];
  private dice = { rng: 1 };
  private cameAt = 0;
  private keyWasDown = false;
  private before: Side | null = null;

  constructor(seed: number, settings: Settings = defaultSettings()) {
    super(seed, settings);
    this.noHold = true;
    this.previews = PREVIEWS;
    // Game.restart runs before these fields exist; run it again now they do.
    this.restart(seed);
  }

  get done() {
    return this.results?.length >= CHARGE_PIECES;
  }
  private get tried() {
    return this.results.filter((r) => r.chance);
  }
  get chances() {
    return this.tried.length;
  }
  get kept() {
    return this.tried.filter((r) => r.kept && r.correct).length;
  }
  get missed() {
    return this.results.filter((r) => !r.correct).length;
  }
  /** The middle time of the chances that landed right, with the key down and without. */
  get keptMs() {
    return middle(this.tried.filter((r) => r.kept && r.correct).map((r) => r.ms));
  }
  get freshMs() {
    return middle(this.tried.filter((r) => !r.kept && r.correct).map((r) => r.ms));
  }
  get passed() {
    return this.done && this.missed <= CHARGE_MISSES && this.kept >= CHARGE_GOAL * this.chances;
  }
  override get canUndo() {
    return false;
  }

  override restart(seed: number) {
    super.restart(seed);
    if (!this.down) return;
    this.results = [];
    this.targets = [];
    this.plan = [];
    this.down.clear();
    this.dice = { rng: seed };
    this.cameAt = this.elapsedMs;
    this.keyWasDown = false;
    this.before = null;
    this.look();
  }

  /** Mostly runs of two or three to one wall, or a step and then the wall behind it. */
  private planMore() {
    const side: Side = nextRandom(this.dice) < 0.5 ? "left" : "right";
    const kind = nextRandom(this.dice);
    const wall = { side, step: false };
    if (kind < 0.35) this.plan.push(wall, wall);
    else if (kind < 0.6) this.plan.push(wall, wall, wall);
    else if (kind < 0.85) this.plan.push({ side, step: true }, wall);
    else this.plan.push(wall);
  }

  /** Targets for the piece in play and the ones that can be seen. */
  private look() {
    const { active, queue } = this.state;
    const types = active ? [active.type, ...queue] : [];
    while (this.targets.length <= PREVIEWS && this.targets.length < types.length) {
      if (!this.plan.length) this.planMore();
      const next = this.plan.shift()!;
      const options = targetsOf(types[this.targets.length], next.side, next.step);
      this.targets.push({ ...next, landing: options[Math.floor(nextRandom(this.dice) * options.length)] });
    }
  }

  override keyDown(action: Action) {
    if (this.done || action === "hold") return;
    const { active, status } = this.state;
    if (status !== "playing" || !active || this.down.has(action)) return;
    this.down.add(action);
    if (action !== "hardDrop") {
      super.keyDown(action);
      return;
    }
    const { landing, side, step } = this.targets[0];
    this.results.push({
      type: active.type,
      correct: landingKey(project(emptyBoard(), active)) === landingKey(landing),
      chance: !step && this.before === side,
      kept: this.keyWasDown,
      ms: Math.round(this.elapsedMs - this.cameAt),
    });
    this.before = side;
    super.keyDown(action);
    this.state.board = emptyBoard();
    this.targets.shift();
    this.look();
    this.cameAt = this.elapsedMs;
    this.keyWasDown = this.down.has(this.targets[0].side);
    if (this.done) {
      this.pause();
      this.state.active = null;
    }
  }

  override keyUp(action: Action) {
    this.down.delete(action);
    super.keyUp(action);
  }
  override clearInput() {
    super.clearInput();
    this.down?.clear();
  }
  override resume() {
    if (!this.done) super.resume();
  }

  record(id: string, endedAt: number): SessionRecord {
    return {
      id,
      drillId: CHARGE_ID,
      endedAt,
      durationMs: Math.round(this.elapsedMs),
      completed: true,
      metrics: { accuracy: this.chances ? this.kept / this.chances : 0, ...(this.keptMs !== null && { timeMs: this.keptMs }) },
    };
  }
}
