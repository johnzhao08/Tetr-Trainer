import { ALL_SPINS } from "./allSpinsGuide";
import type { Guide } from "./guide";
import { T_SINGLES } from "./tSinglesGuide";
import { TWO_T_SPINS } from "./twoTSpinsGuide";

export * from "./guide";

/** Every technique with a page in the Library, in the order it is shown there. */
export const GUIDES: readonly Guide[] = [T_SINGLES, TWO_T_SPINS, ALL_SPINS];
