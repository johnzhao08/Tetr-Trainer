import { expect, it } from "vitest";
import type { Piece, Tetromino } from "../src/core/board";
import { advice, clearName, FACT_LABELS, placeText } from "../src/core/coachText";
import type { LineMove } from "../src/core/search";
import type { Fact, Verdict } from "../src/core/verdict";

const move = (
  type: Tetromino,
  x: number,
  over: Partial<LineMove> = {},
  rotation: Piece["rotation"] = 0,
): LineMove => ({
  piece: { type, x, y: 1, rotation },
  held: false,
  spin: null,
  lines: 0,
  garbage: 0,
  attack: 0,
  sent: 0,
  cancelled: 0,
  surge: 0,
  b2b: -1,
  combo: -1,
  tanked: 0,
  ...over,
});

const S = move("S", 7); // Columns 7 to 9.
const O = move("O", 0); // O covers x and x + 1: columns 1 to 2.
const tsd = move("T", 4, { spin: "full", lines: 2, attack: 4 });

const say = (fact: Fact, mine: LineMove[], best: LineMove[]) =>
  advice({
    index: 0,
    loss: 3,
    facts: [fact],
    mine: { score: 0, moves: mine },
    best: { score: 3, moves: best },
  } as Verdict)!;

it("names clears", () => {
  expect(clearName(tsd)).toBe("T-spin double");
  expect(clearName(move("T", 4, { spin: "mini", lines: 1 }))).toBe(
    "T-spin mini single",
  );
  expect(clearName(move("I", 4, { lines: 4 }))).toBe("quad");
  expect(clearName(move("J", 4, { lines: 2 }))).toBe("double");
  expect(clearName(move("S", 4, { spin: "mini", lines: 1 }))).toBe(
    "S-spin single",
  );
});

it("says where to put a piece, in columns 1 to 10", () => {
  expect(placeText(O)).toBe("Put the O in columns 1 to 2");
  expect(placeText(move("I", 8, {}, 1))).toBe("Put the I in column 10");
  expect(placeText(move("I", -1, {}, 1))).toBe("Put the I in column 1");
  expect(placeText(move("L", 1, { held: true }))).toBe(
    "Hold, then put the L in columns 1 to 3",
  );
  expect(placeText(tsd)).toBe(
    "Spin the T into columns 4 to 6 for a T-spin double",
  );
  expect(placeText({ ...tsd, held: true })).toBe(
    "Hold, then spin the T into columns 4 to 6 for a T-spin double",
  );
});

it("says nothing without facts", () => {
  const line = { score: 0, moves: [O] };
  const v = { index: 0, loss: 2, facts: [], mine: line, best: line };
  expect(advice(v)).toBeNull();
});

it("explains a missed payoff, later or right away", () => {
  const fact = { kind: "payoff", at: 2, attack: 4, mine: 0 } as const;
  expect(say(fact, [S], [O, O, tsd])).toEqual({
    did: "You put the S in columns 7 to 9.",
    instead: "Put the O in columns 1 to 2",
    why:
      "That sets up a T-spin double on your 3rd piece from here, worth 4 " +
      "lines of attack. After your move, the best line found makes 0 lines " +
      "of attack over the first 4 pieces.",
  });
  const now = { ...fact, at: 0, mine: 1 };
  expect(say(now, [{ ...S, held: true }], [tsd])).toMatchObject({
    did: "You held and put the S in columns 7 to 9.",
    why:
      "That gets you a T-spin double right away, worth 4 lines of attack. " +
      "After your move, the best line found makes 1 line of attack over the " +
      "first 2 pieces.",
  });
});

it("explains garbage that rose", () => {
  const fact = { kind: "tanked", lines: 4, cancelled: 2 } as const;
  expect(say(fact, [S], [O])).toMatchObject({
    did: "4 lines of garbage rose on this piece.",
    why:
      "Clearing a line here holds garbage back, and this one cancels 2 " +
      "lines of it.",
  });
  expect(say({ ...fact, cancelled: 1 }, [S], [O]).why).toBe(
    "Clearing a line here holds garbage back, and this one cancels 1 line of it.",
  );
  expect(say({ ...fact, cancelled: 0 }, [S], [O]).why).toBe(
    "Clearing a line here holds the garbage back.",
  );
});

it("explains a broken chain", () => {
  const single = move("I", 0, { lines: 1 });
  const fact = { kind: "brokeB2b", chain: 3 } as const;
  expect(say(fact, [single], [O])).toMatchObject({
    did: "Your single ended a back-to-back chain of 3.",
    why: "This keeps the chain alive for your next big clear.",
  });
  expect(say(fact, [single], [tsd]).why).toBe(
    "This clears a T-spin double and keeps the chain alive.",
  );
});

it("explains a wasted T", () => {
  const T = move("T", 0);
  const at = (at: number | null, best: LineMove[], mine = T) =>
    say({ kind: "wastedT", at }, [mine], best).why;
  expect(say({ kind: "wastedT", at: 2 }, [T], [O, O, tsd])).toMatchObject({
    did: "You used the T without a spin.",
    why: "Keeping the T gives you a T-spin double 2 pieces later.",
  });
  expect(at(1, [O, tsd])).toBe(
    "Keeping the T gives you a T-spin double 1 piece later.",
  );
  expect(at(0, [tsd])).toBe("This uses the T for a T-spin double right away.");
  expect(at(null, [{ ...O, held: true }])).toBe(
    "Keeping the T in hold leaves it ready for the next slot.",
  );
  expect(at(null, [O])).toBe("The best line found keeps the T for later.");
});

it("explains a covered garbage hole", () => {
  const J = move("J", 7);
  const fact = { kind: "buriedHole", rows: 2, best: 0, added: true } as const;
  expect(say(fact, [J], [O])).toMatchObject({
    did: "Your J covered the hole in the top garbage row, 2 rows deep.",
    why: "This keeps the garbage hole open, so you can keep digging.",
  });
  expect(say({ ...fact, rows: 1, added: false }, [J], [O]).did).toBe(
    "Your J left the hole in the top garbage row covered, 1 row deep.",
  );
  expect(say({ ...fact, best: 1 }, [J], [O]).why).toBe(
    "This leaves only 1 row to clear before the hole opens.",
  );
});

it("explains a small clear", () => {
  const fact = { kind: "smallClear", lines: 1, attack: 0 } as const;
  const single = move("I", 0, { lines: 1 });
  const quad = move("I", 0, { lines: 4, attack: 4 });
  expect(say(fact, [single], [O, O, quad])).toMatchObject({
    did: "You cleared 1 line for 0 attack.",
    why:
      "This reaches a quad on your 3rd piece from here, worth 4 lines of " +
      "attack.",
  });
  expect(say({ ...fact, lines: 2, attack: 1 }, [single], [O])).toMatchObject({
    did: "You cleared 2 lines for 1 attack.",
    why: "This keeps the lines on the board to build a bigger clear.",
  });
});

it("explains a top out", () => {
  const fact = { kind: "topOut", pieces: 4 } as const;
  expect(say(fact, [S], [O, O, O, O, O, O])).toMatchObject({
    did: "After your S, the best line found tops out within 4 pieces.",
    why: "The better line is still alive after 6 pieces.",
  });
  expect(say({ ...fact, pieces: 1 }, [S], [O])).toMatchObject({
    did: "After your S, the best line found tops out within 1 piece.",
    why: "The better line is still alive after 1 piece.",
  });
});

it("explains holes and pieces with no home", () => {
  expect(say({ kind: "hole", cells: 1 }, [S], [O])).toMatchObject({
    did: "Your S leaves 1 more buried gap than the better move.",
    why: "This keeps your stack cleaner, so it stays easier to clear.",
  });
  expect(say({ kind: "hole", cells: 2 }, [S], [O]).did).toBe(
    "Your S leaves 2 more buried gaps than the better move.",
  );
  const noFit = (types: Tetromino[]) =>
    say({ kind: "noFit", types }, [S], [O]);
  expect(noFit(["O", "Z"])).toMatchObject({
    did: "After your move the O and Z have no clean spot.",
    why: "After the better move, they each have a spot that leaves no gap.",
  });
  expect(noFit(["O", "S", "Z"]).did).toBe(
    "After your move the O, S and Z have no clean spot.",
  );
});

it("explains attack left on the table", () => {
  const fact = { kind: "moreAttack", attack: 7, mine: 1 } as const;
  expect(say(fact, [S, O], [O, O, O])).toMatchObject({
    did:
      "After your S, the best line found makes 1 line of attack over 2 pieces.",
    why: "This reaches 7 lines of attack over 3 pieces.",
  });
});

it("labels every kind without engine words", () => {
  const labels = Object.values(FACT_LABELS);
  expect(labels).toHaveLength(10);
  expect(FACT_LABELS.wastedT).toBe("T pieces used without a spin");
  for (const text of labels)
    expect(text).not.toMatch(/score|loss|eval|beam/i);
});
