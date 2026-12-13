import * as React from "react";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { FX_DURATION, FX_EASE } from "@/ui/fx/motion";

const SLIDE_MS = FX_DURATION.workspaceSwitch;
const HINT_MS = 1400;

export interface OutgoingWorkspaceSlide {
  workspace: number;
  offsetPercent: number;
}

/**
 * Keeps the outgoing workspace visible at an offset during the slide transition
 * so both workspaces move together like one continuous desktop.
 */
export function useWorkspaceSwitch(
  activeWorkspace: number,
  stageRef: React.RefObject<HTMLElement | null>,
): OutgoingWorkspaceSlide | null {
  const { reduceMotion } = useDesktopSettings(["reduceMotion"]);
  const previous = React.useRef(activeWorkspace);
  const [outgoing, setOutgoing] = React.useState<OutgoingWorkspaceSlide | null>(null);

  React.useLayoutEffect(() => {
    const prev = previous.current;
    const direction = Math.sign(activeWorkspace - prev);
    if (!direction) return;
    previous.current = activeWorkspace;
    const reduced = reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || stageRef.current?.dataset.zooming !== undefined) {
      setOutgoing(null);
      return;
    }
    setOutgoing({ workspace: prev, offsetPercent: -direction * 100 });
    const timer = window.setTimeout(() => setOutgoing(null), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [activeWorkspace, reduceMotion, stageRef]);

  return outgoing;
}

/**
 * Slides the window stage in from the side of the new workspace, and says so
 * when that workspace has no window.
 */
export function WorkspaceTransition({
  stageRef,
  empty,
}: {
  stageRef: React.RefObject<HTMLElement | null>;
  empty: boolean;
}) {
  const { activeWorkspace, reduceMotion } = useDesktopSettings(["activeWorkspace", "reduceMotion"]);
  const previous = React.useRef(activeWorkspace);
  // The workspace the hint is about, while it shows.
  const [hint, setHint] = React.useState<number | null>(null);

  React.useLayoutEffect(() => {
    const direction = Math.sign(activeWorkspace - previous.current);
    if (!direction) return;
    previous.current = activeWorkspace;
    setHint(activeWorkspace);
    const timer = window.setTimeout(() => setHint(null), HINT_MS);
    const reduced = reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const slide = reduced || stageRef.current?.dataset.zooming !== undefined
      ? undefined
      : stageRef.current?.animate(
          [{ transform: `translateX(${direction * 100}%)` }, { transform: "translateX(0)" }],
          { duration: SLIDE_MS, easing: FX_EASE.settle },
        );
    return () => {
      window.clearTimeout(timer);
      slide?.cancel();
    };
  }, [activeWorkspace, reduceMotion, stageRef]);

  if (!empty || hint !== activeWorkspace) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-1/2 left-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 rounded-ui-control bg-ui-hud-dark px-2.5 py-1 text-ui-small text-ui-hud-dark-label"
    >
      {_("Workspace %s is empty", String(activeWorkspace))}
    </div>
  );
}
