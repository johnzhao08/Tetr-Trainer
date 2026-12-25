import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cells, collides, HEIGHT, lock } from "../src/core/board";
import { donationOf } from "../src/core/donation";
import { rowsInWords } from "../src/core/drillView";
import { COVER_CASES, figures, JUDGE_ID, judgeRecord, reasons } from "../src/core/donationQuiz";
import type { CoverCase } from "../src/core/donationQuiz";
import { MATCH_PUZZLES } from "../src/core/matchPuzzles";
import { boardFromRows, validatePosition } from "../src/core/position";
import { emptyProgress, recordSession } from "../src/core/progress";
import { findPlacements, findSpins } from "../src/core/spins";
import { loadSeen, markSeen, MAX_SEEN, nextPuzzle, saveSeen, TIERS, tierStatus } from "../src/core/spinVision";
import { DonationQuiz } from "../src/ui/DonationQuiz";

const good = COVER_CASES.filter((c) => c.good);
const bad = COVER_CASES.filter((c) => !c.good);
const at = (piece: CoverCase["moves"][number]["piece"]) => cells(piece).map((c) => c.join()).sort().join(" ");
const boardOf = (c: CoverCase) => boardFromRows(c.position.rows);

describe("the cases", () => {
  it("has as many good ones as bad ones, from real matches of several ranks", () => {
    expect([good.length, bad.length]).toEqual([40, 40]);
    expect(new Set([...COVER_CASES, ...MATCH_PUZZLES].map((c) => c.id)).size).toBe(80 + MATCH_PUZZLES.length);
    expect(MAX_SEEN).toBeGreaterThan(80 + MATCH_PUZZLES.length);
    for (const c of COVER_CASES) {
      expect(validatePosition(c.position), c.id).toEqual([]);
      expect(c.credit).toMatch(/^From a real TETRA LEAGUE match, (B|A|S|SS|U|X|X\+) rank, \w+ 2026\.$/);
    }
  });
  it("lays every cover over an open column at least two deep, where the piece can go", () => {
    for (const c of COVER_CASES) {
      const board = boardOf(c);
      const [cover] = c.moves;
      const low = Math.min(...cells(cover.piece).filter(([x]) => x === c.column).map(([, y]) => y));
      let top = HEIGHT - 1;
      while (top >= 0 && board[top][c.column] === null) top--;
      expect(low - top - 1, c.id).toBeGreaterThanOrEqual(2);
      expect(collides(board, cover.piece), c.id).toBe(false);
      const all = [...findPlacements(board, cover.piece.type), ...findSpins(board, cover.piece.type)];
      expect(all.some((m) => at(m.piece) === at(cover.piece)), c.id).toBe(true);
    }
  });
  it("opens the column with a T-spin in the good ones, with pieces the player could see", () => {
    for (const c of good) {
      const found = donationOf(boardOf(c), c.moves.map((m) => m.piece));
      expect(found, c.id).not.toBeNull();
      expect(c.moves.at(-1)!.spin, c.id).toBe("full");
      expect(c.moves.length, c.id).toBeLessThanOrEqual(6);
    }
  });
  it("has a better move for each bad one, which can be played", () => {
    for (const c of bad) {
      expect(c.moves).toHaveLength(1);
      const { piece } = c.better!;
      const all = [...findPlacements(boardOf(c), piece.type), ...findSpins(boardOf(c), piece.type)];
      expect(all.some((m) => at(m.piece) === at(piece)), c.id).toBe(true);
      expect(at(piece)).not.toBe(at(c.moves[0].piece));
    }
  });
});

describe("the reasons", () => {
  const all = COVER_CASES.map((c) => ({ c, text: reasons(c).join(" ") }));
  it("says why each good one worked", () => {
    for (const { c, text } of all.filter(({ c }) => c.good)) {
      expect(text, c.id).toMatch(/^The [IJLOSTZ] covers column \d+, and the T-spin (single|double|triple) clears all of the cover\. /);
      expect(text, c.id).toMatch(/open again after \d pieces?\./);
      expect(text.includes("A quad came"), c.id).toBe(!!c.quad);
    }
  });
  it("says why each bad one failed, what became of it, and what was better", () => {
    for (const { c, text } of all.filter(({ c }) => !c.good)) {
      expect(text, c.id).toMatch(/^(It uses up the T|There is no T|The T is still|The cover is \w+ rows high|The (two )?rows? of the cover)/);
      expect(text, c.id).toMatch(/In the match (a plain clear dug it out|the column was still shut)/);
      expect(text, c.id).toMatch(/Better: the [IJLOSTZ] in columns? \d/);
    }
    const starts = new Set(all.filter(({ c }) => !c.good).map(({ text }) => text.slice(0, 8)));
    expect(starts.size).toBeGreaterThanOrEqual(4);
  });
  it("counts the T from the piece after the cover, hold included", () => {
    const one = (queue: string, hold: string | null, held: boolean): string => {
      const base = bad.find((c) => c.moves[0].piece.type !== "T")!;
      const [cover] = base.moves;
      const position = { ...base.position, queue: [...queue], hold } as CoverCase["position"];
      return reasons({ ...base, position, moves: [{ ...cover, held }] })[0];
    };
    expect(one("SIOLJZ", null, false)).toBe("There is no T in hold or among the next five pieces, so no T-spin can open the column soon.");
    // The piece in hold is the cover, so the T goes into hold.
    expect(one("TIOLJZ", "S", true)).not.toMatch(/There is no T|away/);
    // Hold was empty: the first piece goes there and the second one covers.
    expect(one("TSOLJZ", null, true)).not.toMatch(/There is no T|away/);
    expect(one("SIOLJT", "Z", false)).toBe("The T is still five pieces away. Until then no T-spin can open the column.");
  });
});

describe("the pictures", () => {
  it("shows the T going in and the open column after a good one", () => {
    for (const c of good) {
      const [slot, open] = figures(c);
      expect(slot.rows.join("").split("*").length - 1, c.id).toBe(4);
      const board = c.moves.reduce((b, m) => lock(b, m.piece).board, boardOf(c));
      expect(boardFromRows(open.rows), c.id).toEqual(board);
    }
  });
  it("outlines the better move after a bad one", () => {
    for (const c of bad) expect(figures(c).map((f) => f.rows.join("").split("*").length - 1), c.id).toEqual([4]);
  });
});

it("puts a board in words, from the floor up", () => {
  expect(rowsInWords(["..........", "S.**......", "SS**IIIIO.", "XXXX.XXXXX"])).toBe(
    "Row 1: filled 1 to 4, 6 to 10. Row 2: filled 1 to 2, 5 to 9; outlined 3 to 4. Row 3: filled 1; outlined 3 to 4.",
  );
});

describe("results", () => {
  it("counts right answers like a tier of Spin vision, passed at 8 of the last 10", () => {
    expect(TIERS.some((t) => t.id === JUDGE_ID)).toBe(false);
    let p = emptyProgress();
    for (let i = 0; i < 10; i++) p = recordSession(p, judgeRecord(i > 1, `r${i}`, i, 1500));
    expect(tierStatus(p, JUDGE_ID)).toEqual({ tries: 10, solved: 8, passed: true, medianMs: 1500 });
  });
  it("brings cases you have not seen first, and remembers them with the puzzles", () => {
    const seen = COVER_CASES.slice(1).map((c) => c.id);
    expect(nextPuzzle({ puzzles: COVER_CASES }, seen, 5)).toBe(COVER_CASES[0]);
    const kept = new Map<string, string>();
    saveSeen({ setItem: (k, v) => void kept.set(k, v) }, markSeen(["match-0123abcd"], seen[0]));
    expect(loadSeen({ getItem: (k) => kept.get(k) ?? null })).toEqual(["match-0123abcd", seen[0]]);
  });
});

it("asks before it tells", () => {
  const html = renderToString(createElement(DonationQuiz, { onBack: () => {}, active: true })).replace(/<!-- -->/g, "");
  expect(html).toContain("Good donation");
  expect(html).toContain("Bad cover");
  expect(html).toMatch(/outlined over column \d+\. Row 1: filled/);
  expect(html).not.toContain("In the match");
  expect(html).not.toContain("Better: ");
  expect(html).not.toContain("From a real");
});
