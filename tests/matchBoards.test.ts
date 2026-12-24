import { describe, expect, it } from "vitest";
import { analyzeBoard } from "../src/core/boardFacts";
import { STAGES, STRETCH } from "../src/core/curriculum";
import type { DrillDef } from "../src/core/drill";
import { findDrill } from "../src/core/drillLookup";
import { DrillSession } from "../src/core/drillSession";
import { constraintLines, END_TEXT, endText } from "../src/core/drillView";
import { Game } from "../src/core/game";
import { hasGarbage } from "../src/core/garbage";
import { MATCH_DRILLS } from "../src/core/matchDrills";
import {
  compareText,
  pickStart,
  proMoves,
  proSteps,
  sourceText,
  STARTS,
} from "../src/core/matchStarts";
import type { MatchStart, StartKind } from "../src/core/matchStarts";
import { boardFromRows } from "../src/core/position";
import {
  emptyProgress,
  exportProgress,
  importProgress,
  METRIC_INFO,
  recordSession,
} from "../src/core/progress";
import { replaySession } from "../src/core/replay";
import { replayable } from "../src/core/replayFormat";
import { defaultSettings } from "../src/core/settings";
import type { Action } from "../src/core/settings";

const KINDS: StartKind[] = ["dig", "spike", "survive", "repair"];
const drill = (kind: StartKind) => MATCH_DRILLS.find((d) => d.start === kind)!;
const session = (def: DrillDef, seed = 0) => new DrillSession(def, seed, defaultSettings());
const press = (s: { keyDown(a: Action): void; keyUp(a: Action): void }, a: Action) => {
  s.keyDown(a);
  s.keyUp(a);
};
/** Play the pro's placements; every one must be accepted. */
function playPro(s: DrillSession, start: MatchStart) {
  for (const [i, m] of proMoves(start).entries()) {
    expect(s.status, `before move ${i}`).toBe("playing");
    expect(s.game.placeAt(m.piece, m.held, m.spin), `move ${i}`).toBe(true);
    s.tick(0);
  }
}
const custom = (over: Partial<DrillDef>): DrillDef => ({
  id: "t", title: "t", summary: "t", why: "t", how: [],
  end: { pieces: 100 }, primary: "app", metrics: ["app"], ...over,
});
const snapshot = (g: Game) => {
  const { board, active, queue, hold, b2b, combo, pieces } = g.state;
  return structuredClone({ board, active, queue, hold, b2b, combo, pieces });
};

describe("start data", () => {
  it("has 60 valid positions of each kind", () => {
    for (const kind of KINDS) {
      expect(STARTS[kind]).toHaveLength(60);
      for (const [i, start] of STARTS[kind].entries()) {
        const label = `${kind} ${i}`;
        for (const row of start.rows.split("/")) {
          expect(row, label).toMatch(/^[.IJLOSTZX]{10}$/);
          expect(row.includes("."), label).toBe(true);
        }
        expect(start.queue, label).toMatch(/^[IJLOSTZ]+$/);
        expect([null, "I", "J", "L", "O", "S", "T", "Z"], label).toContain(start.hold);
        const g = new Game(1, defaultSettings(), { start });
        expect(g.state.status, label).toBe("playing");
        expect(g.state.active?.type, label).toBe(start.queue[0]);
      }
    }
  });
  it("picks deterministically and reaches every start", () => {
    for (const kind of KINDS) {
      const seen = new Set(Array.from({ length: 60 }, (_, seed) => pickStart(kind, seed)));
      expect(seen.size).toBe(60);
      expect(pickStart(kind, 4000000000)).toBe(pickStart(kind, 4000000000));
      expect(STARTS[kind]).toContain(pickStart(kind, 0xffffffff));
    }
  });
  it("parses the pro's moves", () => {
    const moves = proMoves({ ...STARTS.dig[0], moves: "T4,1,2hf S-1,0,1m I8,1,1" });
    expect(moves).toEqual([
      { piece: { type: "T", x: 4, y: 1, rotation: 2 }, held: true, spin: "full" },
      { piece: { type: "S", x: -1, y: 0, rotation: 1 }, held: false, spin: "mini" },
      { piece: { type: "I", x: 8, y: 1, rotation: 1 }, held: false, spin: null },
    ]);
  });
  it("names the source of a start", () => {
    expect(sourceText({ ...STARTS.dig[0], rank: "X+", month: "2026-12" })).toBe(
      "From a real TETRA LEAGUE match, X+ rank, December 2026.",
    );
  });
});

describe("the pro's line reaches each goal in exactly that many pieces", () => {
  for (const kind of ["dig", "repair", "spike"] as const)
    it(`${kind} starts`, () => {
      for (const [i, start] of STARTS[kind].entries()) {
        const s = session(drill(kind), i);
        expect(s.start).toBe(start);
        playPro(s, start);
        expect(s.status, `${kind} ${i}`).toBe("complete");
        expect(s.game.state.pieces, `${kind} ${i}`).toBe(start.pieces);
        expect(s.game.state.stats.attack, `${kind} ${i}`).toBe(start.attack);
        if (kind === "dig") expect(s.game.state.board.some(hasGarbage)).toBe(false);
        if (kind === "repair") expect(analyzeBoard(s.game.state.board).holes).toBe(0);
      }
    });
});

describe("a game with a start", () => {
  const start = {
    rows: "XXXXXXXXX.", queue: "OO", hold: "T" as const,
    b2b: 3, combo: 1, incoming: [[2, 0], [3, 600]] as [number, number][],
  };
  it("applies the position and continues with seeded bags", () => {
    const g = new Game(9, defaultSettings(), { start });
    expect(g.state.board).toEqual(boardFromRows(["XXXXXXXXX."]));
    expect(g.state).toMatchObject({ hold: "T", b2b: 3, combo: 1 });
    expect(g.state.active?.type).toBe("O");
    expect(g.state.queue[0]).toBe("O");
    expect(g.state.queue.length).toBeGreaterThanOrEqual(7);
    expect(new Set(g.state.queue.slice(1, 8)).size).toBe(7);
  });
  it("lands queued garbage when it is due", () => {
    const g = new Game(9, defaultSettings(), { start });
    expect(g.state.incoming.map((e) => [e.lines, e.readyAt])).toEqual(start.incoming);
    const rows = () => g.state.board.filter(hasGarbage).length;
    press(g, "hardDrop");
    expect(rows()).toBe(3);
    expect(g.pendingLines).toBe(3);
    g.tick(700);
    press(g, "hardDrop");
    expect(rows()).toBe(6);
  });
  it("undoes back to the start from the first piece, and restarts into it", () => {
    const g = new Game(9, defaultSettings(), { start });
    const first = snapshot(g);
    press(g, "hardDrop");
    g.undo();
    expect(snapshot(g)).toEqual(first);
    press(g, "hardDrop");
    g.restart(9);
    expect(snapshot(g)).toEqual(first);
    expect(g.pendingLines).toBe(5);
  });
});

describe("drill session starts", () => {
  it("picks the start from the run seed, also on restart", () => {
    const s = session(drill("dig"), 7);
    expect(s.start).toBe(STARTS.dig[7]);
    const first = snapshot(s.game);
    press(s, "hardDrop");
    s.restart(7);
    expect(snapshot(s.game)).toEqual(first);
    s.restart(8);
    expect(s.start).toBe(STARTS.dig[8]);
    expect(s.game.state.board).toEqual(boardFromRows(STARTS.dig[8].rows.split("/")));
  });
  it("rebuilds a saved run from its replay", () => {
    for (const kind of ["dig", "spike", "repair"] as const) {
      const s = session(drill(kind), 3);
      playPro(s, s.start!);
      const replay = replaySession(s.record("a", 1));
      expect(replay?.placements).toEqual(s.game.log);
      expect(replay?.boards[0]).toEqual(boardFromRows(s.start!.rows.split("/")));
    }
  });
  it("counts a chain carried in from the match", () => {
    // This start has B2B 7 and the pro's first clear ends it.
    const s = session(drill("spike"), 42);
    expect(s.start!.b2b).toBe(7);
    expect(s.metrics()).toMatchObject({ maxB2b: 7, b2bBreaks: 0 });
    const [m] = proMoves(s.start!);
    expect(s.game.placeAt(m.piece, m.held, m.spin)).toBe(true);
    expect(s.metrics()).toMatchObject({ maxB2b: 7, b2bBreaks: 1 });
  });
  it("counts a chain the drill itself starts with", () => {
    const own = session(custom({ startB2b: 3 }));
    expect(own.metrics().maxB2b).toBe(3);
    own.restart(1);
    expect(own.metrics().maxB2b).toBe(3);
    // The drill's own value wins over the match position's.
    expect(session({ ...drill("spike"), startB2b: -1 }, 42).metrics().maxB2b).toBe(0);
  });
  const lone = { rows: "J.........", queue: "OOOOOOOO", hold: null, b2b: -1, combo: -1 };
  it("deals cheese under a start position", () => {
    const cheese = { rows: 2, total: 2, messiness: 0 };
    const s = session(custom({ options: { start: lone, cheese }, end: { garbage: true } }));
    s.tick(0);
    expect(s.status).toBe("playing");
    expect(s.game.state.board.filter(hasGarbage)).toHaveLength(2);
    expect(s.game.state.board[2][0]).toBe("J");
  });
  it("does not replay a start with timed garbage", () => {
    expect(replayable({ options: { start: lone } })).toBe(true);
    const start = { ...lone, incoming: [[3, 200]] as [number, number][] };
    expect(replayable({ options: { start } })).toBe(false);
  });
  it("does not replay a survive run", () => {
    const s = session(drill("survive"), 3);
    press(s, "hardDrop");
    expect(replayable(drill("survive"))).toBe(false);
    expect(s.record("a", 1).replay).toBeUndefined();
  });
});

describe("end conditions", () => {
  const set = (s: DrillSession, ...rows: string[]) => {
    s.game.state.board = boardFromRows(rows);
    s.tick(0);
  };
  it("end.garbage works without cheese", () => {
    const s = session(custom({ end: { garbage: true } }));
    s.game.state.board = boardFromRows(["X........."]);
    s.tick(0);
    expect(s.status).toBe("playing");
    set(s, "J.........");
    expect([s.status, s.endReason]).toEqual(["complete", "garbage"]);
    expect(endText({ garbage: true })).toBe("Dig out all the garbage");
  });
  it("end.clean waits until no empty cell is covered", () => {
    const s = session(custom({ end: { clean: true } }));
    set(s, "J.........", "..........");
    expect(s.status).toBe("playing");
    set(s, "J........L");
    expect([s.status, s.endReason]).toEqual(["complete", "clean"]);
    expect(endText({ clean: true })).toBe("Fix every covered hole");
    expect(END_TEXT.clean).toBeTruthy();
  });
  const stuck = () => {
    const s = session(drill("repair"), 0);
    const holes = structuredClone(s.game.state.board);
    const drop = (board = structuredClone(holes)) => {
      s.game.state.board = board;
      press(s, "hardDrop");
    };
    return { s, drop, limit: 3 * s.start!.pieces! };
  };
  it("overPro fails at three times the pro's pieces, not before", () => {
    const { s, drop, limit } = stuck();
    for (let i = 1; i < limit; i++) drop();
    expect(s.status).toBe("playing");
    drop();
    expect(s.game.state.pieces).toBe(limit);
    expect([s.status, s.endReason]).toEqual(["failed", "tooSlow"]);
    expect(s.metrics().vsPro).toBe(3);
    expect(s.metrics().proAttack).toBe(0);
    expect(END_TEXT.tooSlow).toBeTruthy();
    expect(constraintLines(s.def).join(" ")).toContain("3 times as many pieces");
  });
  it("meeting the goal on the last allowed piece still passes", () => {
    const { s, drop, limit } = stuck();
    for (let i = 1; i < limit; i++) drop();
    drop(boardFromRows([]));
    expect([s.status, s.endReason]).toEqual(["complete", "clean"]);
  });
});

describe("match metrics", () => {
  it("compares a run with the pro", () => {
    const s = session(drill("dig"), 0);
    playPro(s, s.start!);
    expect(s.metrics()).toMatchObject({ vsPro: 1, proAttack: 1, score: 1 });
    s.game.state.stats.attack = s.start!.attack / 2;
    expect(s.metrics().proAttack).toBe(0.5);
  });
  it("gives no piece count against the pro when the run topped out early", () => {
    const s = session(drill("dig"), 0);
    while (s.status === "playing") press(s, "hardDrop");
    expect(s.endReason).toBe("topOut");
    expect(s.metrics().vsPro).toBeUndefined();
    expect(s.metrics().score).toBeUndefined();
  });
  it("counts the attack of the first 7 pieces only", () => {
    const s = session(drill("survive"), 0);
    for (let i = 0; i < 8; i++) press(s, "hardDrop");
    [1, 2, 0, 0, 4, 0, 1, 9].forEach((attack, i) => (s.game.log[i].attack = attack));
    expect(s.metrics()).toMatchObject({ attack7: 8, score: 8 });
    expect(s.metrics().vsPro).toBeUndefined();
    expect(s.metrics().proAttack).toBeUndefined();
  });
  it("leaves proAttack out when the pro sent nothing", () => {
    const i = STARTS.repair.findIndex((x) => x.attack === 0);
    const s = session(drill("repair"), i);
    press(s, "hardDrop");
    expect(s.metrics().proAttack).toBeUndefined();
  });
  it("shows and imports the new metrics", () => {
    expect(METRIC_INFO.vsPro.better).toBe("lower");
    expect(METRIC_INFO.vsPro.format(1.5)).toBe("1.50x");
    expect(METRIC_INFO.proAttack.format(1.2)).toBe("120.0%");
    expect(METRIC_INFO.attack7.better).toBe("higher");
    const metrics = { vsPro: 1.5, proAttack: 1.2, attack7: 4 };
    const p = recordSession(emptyProgress(), {
      id: "a", drillId: "match-dig", endedAt: 1, durationMs: 1, completed: true, metrics,
    });
    expect(importProgress(exportProgress(p))?.sessions[0].metrics).toEqual(metrics);
    // No run can use zero pieces or send part of a line.
    for (const bad of [{ vsPro: 0 }, { attack7: 4.5 }]) {
      const broken = { ...p, sessions: [{ ...p.sessions[0], metrics: bad }] };
      expect(importProgress(JSON.stringify(broken))?.sessions ?? []).toEqual([]);
    }
  });
  it("writes the you and the pro line", () => {
    const start = { ...STARTS.dig[0], rank: "X+", pieces: 8, attack: 13 };
    expect(compareText(start, { pieces: 12, attack: 9 })).toBe(
      "You: 12 pieces, 9 attack. X+ player: 8 pieces, 13 attack.",
    );
    const survive = { ...STARTS.survive[0], rank: "X+", attack: 13 };
    expect(compareText(survive, { pieces: 14, attack: 9, attack7: 5 })).toBe(
      "You: 5 attack in the first 7 pieces. X+ player: 13 attack in the first 7 pieces.",
    );
    expect(compareText(survive, { pieces: 5, attack: 2, attack7: 2 })).toBe(
      "You: 2 attack in 5 pieces. X+ player: 13 attack in the first 7 pieces.",
    );
    expect(compareText(survive, { pieces: 1 })).toContain("You: 0 attack in 1 piece.");
  });
});

describe("watching the pro", () => {
  it("steps through the pro's placements with each clear named", () => {
    for (const start of [...STARTS.dig, ...STARTS.spike, ...STARTS.repair]) {
      const steps = proSteps(start);
      expect(steps.map((x) => x.landing)).toEqual(proMoves(start).map((m) => m.piece));
      expect(steps[0].board).toEqual(boardFromRows(start.rows.split("/")));
      expect(steps.reduce((sum, x) => sum + x.attack, 0)).toBe(start.attack);
      for (const x of steps) if (x.attack > 0) expect(x.clear).not.toBe("");
    }
    expect(proSteps(STARTS.survive[0])).toEqual([]);
    const names = STARTS.dig.flatMap((s) => proSteps(s).map((x) => x.clear));
    expect(names).toContain("Quad");
    expect(names).toContain("T-spin Double");
  });
});

describe("match drills in the curriculum", () => {
  const ids = (stage: string) => STAGES.find((s) => s.id === stage)!.drills.map((d) => d.id);
  it("leads the downstacking and pressure stages", () => {
    expect(ids("downstacking").slice(0, 2)).toEqual(["match-dig", "match-repair"]);
    expect(ids("pressure").slice(0, 2)).toEqual(["match-spike", "match-survive"]);
  });
  it("follows the brief for each drill", () => {
    const shape = MATCH_DRILLS.map((d) => [d.id, d.start, d.end, d.failOn, d.primary, d.metrics]);
    expect(shape).toEqual([
      ["match-dig", "dig", { garbage: true }, { overPro: 3 }, "vsPro",
        ["vsPro", "proAttack", "piecesPerGarbage", "app"]],
      ["match-repair", "repair", { clean: true }, { overPro: 3 }, "vsPro",
        ["vsPro", "attack", "pps"]],
      ["match-spike", "spike", { pieces: 7 }, undefined, "proAttack",
        ["proAttack", "attack", "maxB2b"]],
      ["match-survive", "survive", { pieces: 14 }, undefined, "attack7",
        ["attack7", "attack", "cancelled"]],
    ]);
  });
  it("has stretch gates only", () => {
    for (const [id, metric, target] of [
      ["match-dig", "vsPro", 1.5], ["match-repair", "vsPro", 1.5],
      ["match-spike", "proAttack", 0.6], ["match-survive", "attack7", 4],
    ] as const) {
      expect(findDrill(id)!.stage.gates.filter((g) => g.drillId === id)).toEqual([
        { drillId: id, metric, target, over: { recent: 5 }, label: STRETCH },
      ]);
    }
  });
});
