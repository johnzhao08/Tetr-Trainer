import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { SettingsButton } from "./SettingsButton";

// One header for freeplay and every module. SettingsButton is always the
// rightmost control (see AGENTS.md); screens only change what it does.
export function ModuleHeader({
  title,
  back = "Home",
  onHome,
  onSettings,
  children,
}: {
  title: string;
  /** Where the first button leads. */
  back?: string;
  onHome: () => void;
  onSettings: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="site-header">
      <div className="header-navigation">
        <button className="button quiet" onClick={onHome}>
          <Icon name="back" />
          {back}
        </button>
        <h1 className="brand">{title}</h1>
      </div>
      <nav className="header-actions" aria-label="Screen actions">
        {children}
        <SettingsButton onClick={onSettings} />
      </nav>
    </header>
  );
}
