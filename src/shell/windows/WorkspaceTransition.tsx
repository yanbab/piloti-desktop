import * as React from "react";
import { useDesktopSettings, useSettingsSelector } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { FX_DURATION, FX_EASE } from "@/ui/fx/motion";

const HINT_MS = 1400;

/** The stage grows out of a thumbnail (`piloti:workspace-zoom-from-thumb`): no slide on top of it. */
let zooming = false;
export function setWorkspaceZooming(on: boolean): void {
  zooming = on;
}

/** A workspace switch under way. */
export interface WorkspaceSwitch {
  /** The workspace sliding out, or `null` when the new one just shows (zoom, reduced motion, removal). */
  outgoing: number | null;
  /** Where it sits beside the new one: -1 on its left, 1 on its right. */
  side: -1 | 1;
  /** Whether the Overview was open when it began. */
  overviewOpen: boolean;
}

/**
 * Slides `trackRef` from the side of the new workspace, as one strip: the
 * content of `outgoing` is drawn one width away, on `side`, and goes with it.
 * Only the track moves, on the compositor; nothing inside it animates.
 *
 * The window stage and the Overview's cards both use it: their slides start in
 * the same commit, so they stay together.
 */
export function useWorkspaceSwitch(
  trackRef: React.RefObject<HTMLElement | null>,
  overviewOpen: boolean,
): WorkspaceSwitch | null {
  const { activeWorkspace, workspaceCount } = useDesktopSettings(["activeWorkspace", "workspaceCount"]);
  const reducedMotion = useSettingsSelector((v) => v.reducedMotion);
  const [seen, setSeen] = React.useState({ workspace: activeWorkspace, count: workspaceCount });
  const [current, setCurrent] = React.useState<WorkspaceSwitch | null>(null);

  // Set while rendering: the first frame of the new workspace already has the old one beside it.
  if (seen.workspace !== activeWorkspace || seen.count !== workspaceCount) {
    setSeen({ workspace: activeWorkspace, count: workspaceCount });
    if (seen.workspace !== activeWorkspace) {
      // A workspace removed renumbers the others: the same one may still be on screen.
      const still = zooming || reducedMotion || workspaceCount < seen.count;
      setCurrent({
        outgoing: still ? null : seen.workspace,
        side: activeWorkspace > seen.workspace ? -1 : 1,
        overviewOpen,
      });
    }
  }

  // Where the track was when a new switch interrupted the last one.
  const interruptedAt = React.useRef(0);
  React.useLayoutEffect(() => {
    if (!current) return;
    const track = trackRef.current;
    const duration = FX_DURATION.workspaceSwitch;
    const from = interruptedAt.current;
    interruptedAt.current = 0;
    const slide =
      track && current.outgoing !== null
        ? track.animate(
            [
              { transform: `translate3d(${from - current.side * track.clientWidth}px, 0, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ],
            { duration, easing: FX_EASE.settle },
          )
        : undefined;
    const done = () => setCurrent(null);
    // The slide's own end: after a slow frame it starts, and finishes, later than a timer.
    if (slide) slide.onfinish = done;
    const timer = slide ? 0 : window.setTimeout(done, duration);
    return () => {
      window.clearTimeout(timer);
      if (track && slide?.playState === "running") {
        interruptedAt.current = new DOMMatrixReadOnly(getComputedStyle(track).transform).m41;
      }
      slide?.cancel();
    };
  }, [current, trackRef]);

  return current;
}

/** Says so, for a moment, when the workspace just switched to has no window. */
export function EmptyWorkspaceHint({ empty }: { empty: boolean }) {
  const { activeWorkspace } = useDesktopSettings(["activeWorkspace"]);
  const previous = React.useRef(activeWorkspace);
  // The workspace the hint is about, while it shows.
  const [hint, setHint] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (previous.current === activeWorkspace) return;
    previous.current = activeWorkspace;
    setHint(activeWorkspace);
    const timer = window.setTimeout(() => setHint(null), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [activeWorkspace]);

  if (!empty || hint !== activeWorkspace) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-1/2 left-1/2 z-2 -translate-x-1/2 -translate-y-1/2 rounded-ui-control bg-ui-hud-dark px-2.5 py-1 text-ui-small text-ui-hud-dark-label"
    >
      {_("Workspace %s is empty", String(activeWorkspace))}
    </div>
  );
}
