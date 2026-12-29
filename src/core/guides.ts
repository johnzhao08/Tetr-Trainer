import { ALL_SPINS } from "./allSpinsGuide";
import { CLEAN_UP } from "./cleanUpGuide";
import type { Guide } from "./guide";
import { STACK_PLAN } from "./stackPlanGuide";
import { T_SINGLES } from "./tSinglesGuide";

export * from "./guide";

/** Every technique with a page in the Library, in the order it is shown there. */
export const GUIDES: readonly Guide[] = [T_SINGLES, ALL_SPINS, STACK_PLAN, CLEAN_UP];
