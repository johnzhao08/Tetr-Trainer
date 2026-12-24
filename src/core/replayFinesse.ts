// Extra key presses of a piece in a replay, counted the way TETR.IO does. The
// rule was worked out from 5,602 real games: in most of them it gives exactly
// the count TETR.IO saved, and else it is off by a press or two.
import type { Piece, Tetromino } from "./board";
import { landingKey, placements } from "./finesse";

const fewest = new Map<Tetromino, Map<string, number>>();

/** Fewest keys for each place of a piece, with a half turn as the two single ones it stands for. */
function keysNeeded(type: Tetromino) {
  const known = fewest.get(type);
  if (known) return known;
  const found = new Map(placements(type, false).map(({ landing, path }) => [landingKey(landing), path.length]));
  fewest.set(type, found);
  return found;
}

/** `keys` are all presses since the piece before. A soft drop leaves a piece out, since the way in may need it. */
export function extraKeys(landing: Piece, keys: readonly string[]): number {
  if (keys.includes("softDrop")) return 0;
  let pressed = 0;
  // A hold brings a new piece, so what came before it does not count.
  for (const key of keys.slice(keys.lastIndexOf("hold") + 1)) {
    if (key === "rotate180") pressed += 2;
    else if (key.startsWith("rotate") || key.startsWith("move")) pressed++;
  }
  return Math.max(0, pressed - (keysNeeded(landing.type).get(landingKey(landing)) ?? pressed));
}
