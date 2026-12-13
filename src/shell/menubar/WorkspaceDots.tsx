/** One dot per workspace, in the middle of the bar; opens the Overview. */
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

interface WorkspaceDotsProps {
  workspaceCount: number;
  activeWorkspace: number;
  windows: readonly { workspace: number }[];
  overviewOpen: boolean;
  onToggle: () => void;
}

export function WorkspaceDots({ workspaceCount, activeWorkspace, windows, overviewOpen, onToggle }: WorkspaceDotsProps) {
  return (
    <button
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
