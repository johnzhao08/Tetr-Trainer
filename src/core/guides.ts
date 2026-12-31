import { ALL_SPINS } from "./allSpinsGuide";
import { CLEAN_UP } from "./cleanUpGuide";
import { DIGGING } from "./digGuide";
import type { Guide } from "./guide";
import { KICKS_GUIDE } from "./kicksGuide";
import { STACK_PLAN } from "./stackPlanGuide";
import { T_SINGLES } from "./tSinglesGuide";
import { TWO_T_SPINS } from "./twoTSpinsGuide";

export * from "./guide";

/** Every technique with a page on the Learn tab, in the order it is shown there. */
export const GUIDES: readonly Guide[] = [T_SINGLES, TWO_T_SPINS, ALL_SPINS, KICKS_GUIDE, STACK_PLAN, CLEAN_UP, DIGGING];
