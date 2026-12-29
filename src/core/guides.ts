import { ALL_SPINS } from "./allSpinsGuide";
import { DIGGING } from "./digGuide";
import type { Guide } from "./guide";
import { KICKS_GUIDE } from "./kicksGuide";
import { T_SINGLES } from "./tSinglesGuide";

export * from "./guide";

/** Every technique with a page in the Library, in the order it is shown there. */
export const GUIDES: readonly Guide[] = [T_SINGLES, ALL_SPINS, KICKS_GUIDE, DIGGING];
