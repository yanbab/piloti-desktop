import * as React from "react";
import { getBackScreen, setBackScreenOpen, subscribeBackScreen } from "@/core/screens/back-screen";
import { startPointerDrag } from "@/ui/dnd/pointer-drag";
import { currentOffset, dragTo, openOffset, registerBar, settle } from "./back-screen-stage";

/** Faster than this (px/ms) at release, the pull goes the way it was going. */
const FLING_SPEED = 0.4;

/** A press on these is theirs, not a pull. */
const CONTROLS = "button, a, input, [role='menuitem'], [aria-haspopup], [data-no-pull]";

/** Whether a back screen is set: the menu bar can be pulled down. */
export function useHasBackScreen(): boolean {
  return React.useSyncExternalStore(subscribeBackScreen, () => getBackScreen().screen !== null);
}

/**
 * The menu bar as the edge between the desktop and the back screen: dragging
 * its empty parts pulls the desktop down or pushes it back up; a double-click
 * opens or closes it.
 */
let pulledAt = 0;
let closedAt = 0;

export function useMenuBarPull(barRef: React.RefObject<HTMLElement | null>) {
  const pullable = useHasBackScreen();

  React.useEffect(() => {
    registerBar(barRef.current);
    return () => registerBar(null);
  }, [barRef]);

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent) => {
      if (!pullable || event.button !== 0 || !event.isPrimary) return;
      const target = event.target as Element;
      // Open: Piloti's icon, the Launcher and the control panel leave the mode and do their job.
      if (getBackScreen().open && target.closest("[data-back-keep]")) {
        settle(false);
        setBackScreenOpen(false);
        return;
      }
      if (target.closest(CONTROLS) && !getBackScreen().open) return;
      // The hand closes at the press, not before.
      const header = event.currentTarget as HTMLElement;
      header.style.cursor = "grabbing";
      const start = currentOffset();
      const wasOpen = getBackScreen().open;
      let last = { y: event.clientY, t: event.timeStamp };
      let speed = 0;
      startPointerDrag(event, {
        onMove: (e, { dy }) => {
          const dt = e.timeStamp - last.t;
          if (dt > 0) speed = (e.clientY - last.y) / dt;
          last = { y: e.clientY, t: e.timeStamp };
          dragTo(start + dy);
        },
        onEnd: (e, { moved, cancelled }) => {
          header.style.cursor = "";
          if (!moved) return;
          pulledAt = performance.now();
          // A pause before the release is no fling.
          if (e.timeStamp - last.t > 80) speed = 0;
          const open = cancelled
            ? wasOpen
            : Math.abs(speed) > FLING_SPEED
              ? speed > 0
              : currentOffset() > openOffset() / 2;
          settle(open);
          setBackScreenOpen(open);
        },
      });
    },
    [pullable],
  );

  // A click on the bar while the screen is open puts everything back.
  const onClickCapture = React.useCallback(
    (event: React.MouseEvent) => {
      if (!pullable || !getBackScreen().open || performance.now() - pulledAt < 300) return;
      if ((event.target as Element).closest("[data-back-keep]")) return;
      event.preventDefault();
      event.stopPropagation();
      settle(false);
      setBackScreenOpen(false);
      closedAt = performance.now();
    },
    [pullable],
  );

  const onDoubleClick = React.useCallback(
    (event: React.MouseEvent) => {
      // The second click of a double-click that just closed it is not a request to reopen.
      if (!pullable || (event.target as Element).closest(CONTROLS) || performance.now() - closedAt < 600) return;
      setBackScreenOpen("toggle");
    },
    [pullable],
  );

  return { pullable, onPointerDown, onClickCapture, onDoubleClick };
}
