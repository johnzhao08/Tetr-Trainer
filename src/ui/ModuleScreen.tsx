import type { ReactElement } from "react";
import type { Settings } from "../core/settings";
import type { Start } from "../core/skills";
import { ChargeScreen } from "./ChargeScreen";
import { DonationsScreen } from "./DonationsScreen";
import { FinesseScreen } from "./FinesseScreen";
import { GUIDES } from "../core/guides";
import { GuideScreen } from "./GuideScreen";
import { OPENERS } from "../core/openers";
import { SCENARIO_MODULES } from "../core/scenarios";
import { OpenerCardsScreen } from "./OpenerCardsScreen";
import { OpenerChoiceScreen } from "./OpenerChoiceScreen";
import { OpenerScreen } from "./OpenerScreen";
import { ScenarioScreen } from "./ScenarioScreen";
import { TSpinDrillScreen } from "./TSpinDrillScreen";

export type ModuleScreenProps = {
  settings: Settings;
  onHome: (settings?: Settings) => void;
  /** Leaves for a drill or a tier of Spin vision (the cards). */
  onStart: (start: Start, settings?: Settings) => void;
  /** A due review item to start right away (opener modules). */
  item?: string;
  /** The drill that led here (guides). */
  from?: string;
};

// Playable screens by catalog id. Every catalog entry must have one.
export const READY_SCREENS: Record<
  string,
  (props: ModuleScreenProps) => ReactElement
> = {
  "t-spin-basics": (props) => <TSpinDrillScreen {...props} />,
  "finesse-fundamentals": (props) => (
    <FinesseScreen
      title="Finesse fundamentals"
      mode={{ length: 20, hints: true }}
      {...props}
    />
  ),
  "das-charge": (props) => <ChargeScreen {...props} />,
  donations: (props) => <DonationsScreen {...props} />,
  "opener-cards": (props) => <OpenerCardsScreen {...props} />,
  "opener-choice": (props) => <OpenerChoiceScreen {...props} />,
  ...Object.fromEntries(
    GUIDES.map((guide) => [guide.id, (props: ModuleScreenProps) => <GuideScreen guide={guide} {...props} />]),
  ),
  ...Object.fromEntries(
    Object.entries(SCENARIO_MODULES).map(([id, module]) => [
      id,
      (props: ModuleScreenProps) => <ScenarioScreen module={module} {...props} />,
    ]),
  ),
  ...Object.fromEntries(
    OPENERS.map((o) => [
      o.id,
      (props: ModuleScreenProps) => <OpenerScreen id={o.id} initialItem={props.item} {...props} />,
    ]),
  ),
};

export function ModuleScreen({
  id,
  settings,
  onHome,
  onStart,
  item,
  from,
}: ModuleScreenProps & { id: string }) {
  return READY_SCREENS[id]?.({ settings, onHome, onStart, item, from }) ?? null;
}
