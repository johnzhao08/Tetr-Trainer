import { useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";

export const HOME_TABS = [
  { id: "curriculum", label: "Curriculum" },
  { id: "puzzles", label: "Puzzles" },
  { id: "progress", label: "Progress" },
  { id: "library", label: "Library" },
  { id: "tools", label: "Tools" },
] as const;
export type HomeTab = (typeof HOME_TABS)[number]["id"];

export const tabId = (id: HomeTab) => `home-tab-${id}`;
export const panelId = (id: HomeTab) => `home-panel-${id}`;

// WAI-ARIA tabs: one tab stop, arrows move between tabs and select them.
export function HomeTabs({
  tab,
  badges,
  onTab,
  children,
}: {
  tab: HomeTab;
  badges?: Partial<Record<HomeTab, number>>;
  onTab: (tab: HomeTab) => void;
  children: ReactNode;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const keydown = (event: KeyboardEvent) => {
    const at = HOME_TABS.findIndex((t) => t.id === tab);
    const last = HOME_TABS.length - 1;
    const to =
      event.key === "ArrowRight" ? (at === last ? 0 : at + 1)
      : event.key === "ArrowLeft" ? (at === 0 ? last : at - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (to === null) return;
    event.preventDefault();
    const next = HOME_TABS[to].id;
    onTab(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="home-sections">
      <div className="home-tabs" role="tablist" aria-label="Home sections" onKeyDown={keydown}>
        {HOME_TABS.map(({ id, label }) => {
          const badge = badges?.[id] ?? 0;
          return (
            <button
              key={id}
              ref={(el) => {
                refs.current[id] = el;
              }}
              id={tabId(id)}
              role="tab"
              aria-selected={tab === id}
              aria-controls={panelId(id)}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => onTab(id)}
            >
              {label}
              {badge > 0 && (
                <span className="tab-badge">
                  {badge}
                  <span className="visually-hidden"> due</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        className="home-panel"
        id={panelId(tab)}
        role="tabpanel"
        aria-labelledby={tabId(tab)}
        tabIndex={0}
      >
        {children}
      </div>
    </div>
  );
}
