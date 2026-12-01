export type IconName =
  | "settings"
  | "back"
  | "play"
  | "pause"
  | "restart"
  | "undo"
  | "close"
  | "check"
  | "circle"
  | "arrow";

const PATHS: Record<IconName, string[]> = {
  settings: ["M4 7h16M4 17h16", "M9 4v6M15 14v6"],
  back: ["M15 5l-7 7 7 7"],
  play: ["m8 4 12 8-12 8z"],
  pause: ["M8 5v14M16 5v14"],
  restart: ["M3 10a9 9 0 1 1 2 8M3 4v6h6"],
  undo: ["M9 14 4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  close: ["M6 6l12 12M18 6 6 18"],
  check: ["m5 12 5 5 9-10"],
  circle: ["M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z"],
  arrow: ["M5 12h14M13 6l6 6-6 6"],
};

// One stroke icon set for every screen: 24px grid, 1.6 stroke, round joins.
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
