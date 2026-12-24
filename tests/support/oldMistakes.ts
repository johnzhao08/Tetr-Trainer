import type { PuzzleDef } from "../../src/core/puzzle";

/** Mistakes as the older coach saved them, which players still have. */
export const oldMistakes = (n: number): PuzzleDef[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `h-r1-${i}`,
    title: "Fix a mistake: holes",
    themes: [i % 2 ? "Overhangs" : "Holes"],
    prompt: "Place the piece without creating a hole.",
    explanation: "In Clean 100 this placement was graded mistake.",
    position: { rows: [`${"X".repeat(1 + (i % 8))}${".".repeat(9 - (i % 8))}`], queue: ["T", "O"], hold: i % 3 ? null : "I" },
    goal: { kind: "band", atLeast: "good" },
    pieceLimit: 1,
    guide: [{ type: "T", x: 4, y: 1, rotation: 0 }],
    source: "session",
  }));
