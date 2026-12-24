import { useCallback, useEffect, useState } from "react";
import { lacksAnswer, questionOf, withAnswer } from "../core/oldMistake";
import type { PuzzleDef } from "../core/puzzle";
import { createJudge } from "./coachClient";
import { writeAnswer } from "./progressStorage";

/**
 * The puzzle, ready to play. A mistake of the older coach first gets its
 * answer: until then, and when the coach finds none, `ready` is null, since no
 * move could solve it.
 */
export function usePuzzleAnswer(def: PuzzleDef | null | undefined) {
  const [found, setFound] = useState<{ id: string; def: PuzzleDef | null } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!def || !lacksAnswer(def)) return;
    const judge = createJudge();
    let left = false;
    const question = questionOf(def);
    const best = question ? judge.best(question.view, question.msPerPiece) : Promise.resolve(null);
    void best.then((answer) => {
      if (left) return;
      const next = question && answer ? withAnswer(def, question, answer) : null;
      if (next) writeAnswer(next);
      setFound({ id: def.id, def: next });
    });
    return () => {
      left = true;
      judge.dispose();
    };
  }, [def, tries]);
  const retry = useCallback(() => {
    setFound(null);
    setTries((n) => n + 1);
  }, []);
  if (!def || !lacksAnswer(def)) return { ready: def ?? null, failed: false, retry };
  const mine = found?.id === def.id ? found : null;
  return { ready: mine?.def ?? null, failed: mine?.def === null, retry };
}
