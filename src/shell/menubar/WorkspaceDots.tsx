/** One dot per workspace, in the middle of the bar; opens the Overview, scrolls between workspaces. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

interface WorkspaceDotsProps {
  workspaceCount: number;
  activeWorkspace: number;
  windows: readonly { workspace: number }[];
  overviewOpen: boolean;
  onToggle: () => void;
  /** The previous (-1) or next (1) workspace. */
  onSwitch: (delta: -1 | 1) => void;
}

/** Wheel distance that counts as one step; a touchpad sends many small ones. */
const WHEEL_STEP = 40;
/** After a step, the rest of the same flick is ignored for this long. */
const WHEEL_PAUSE_MS = 250;

export function WorkspaceDots({ workspaceCount, activeWorkspace, windows, overviewOpen, onToggle, onSwitch }: WorkspaceDotsProps) {
  const ref = React.useRef<HTMLButtonElement | null>(null);
  const onSwitchRef = React.useRef(onSwitch);
  onSwitchRef.current = onSwitch;

  // Down or right: the next workspace; up or left: the previous one. Not
  // passive, so the page under the bar does not scroll too.
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let sum = 0;
    let pausedUntil = 0;
    let resetTimer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? delta * 400 : delta;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (sum = 0), WHEEL_PAUSE_MS);
      if (performance.now() < pausedUntil) return;
      sum += px;
      if (Math.abs(sum) < WHEEL_STEP) return;
      onSwitchRef.current(sum > 0 ? 1 : -1);
      sum = 0;
      pausedUntil = performance.now() + WHEEL_PAUSE_MS;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(resetTimer);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <button
        ref={ref}
        type="button"
        data-menubar-nav="workspace"
        aria-label={_("Toggle Overview")}
        title={`${_("Overview")} (Meta+↑ / F3)`}
        aria-pressed={overviewOpen}
        onClick={onToggle}
        className={cn(
          // Always visible: the menus give way first.
          "flex h-full shrink-0 cursor-default items-center gap-[5px] rounded-ui-control px-2 outline-none transition-colors focus-visible:bg-black/10 dark:focus-visible:bg-white/12",
          overviewOpen
            ? "bg-black/8 dark:bg-white/12"
            : "hover-fill:bg-black/8 dark:hover-fill:bg-white/12"
        )}
      >
        {Array.from(
          { length: workspaceCount },
          (_, idx) => idx + 1
        ).map((ws) => {
          const active = activeWorkspace === ws;
          const hasWins = windows.some((w) => w.workspace === ws);
          return (
            <span
              key={ws}
              className={cn(
                "h-[6px] rounded-full transition-[width,background-color] duration-[var(--fx-duration-quick)] ease-[var(--fx-ease-settle)] motion-reduce:transition-none",
                active
                  ? "w-[12px] bg-ui-label shadow-xs dark:bg-white"
                  : hasWins
                    ? "w-[6px] bg-ui-label/55 dark:bg-white/55"
                    : "w-[6px] bg-ui-label/28 dark:bg-white/28"
              )}
            />
          );
        })}
      </button>
  );
}
