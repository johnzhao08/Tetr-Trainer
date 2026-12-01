import { Icon } from "./Icon";

// Identical on every screen (see AGENTS.md); only the action changes.
export function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="button quiet settings-button" onClick={onClick}>
      <Icon name="settings" />
      Settings
    </button>
  );
}
