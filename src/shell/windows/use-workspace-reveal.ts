import * as React from "react";

/** Gap between two windows coming back, so no frame holds all their style, layout and raster. */
const REVEAL_GAP_MS = 70;

/**
 * Which windows of the active workspace may render their content.
 *
 * The windows of other workspaces skip rendering (`data-deferred`). When a
 * workspace comes back, showing them all in one frame costs the style
 * recalculation and the raster of every window at once (measured on the VM:
 * about 900 ms for five windows). Instead the topmost window comes first and
 * the others follow one after another. Returns `null` when every window may
 * render (the first paint, and once the reveal is over).
 */
export function useWorkspaceReveal(
  activeWorkspace: number,
  /** The ids of the windows of the active workspace, topmost first. */
  orderedIds: readonly string[],
): ReadonlySet<string> | null {
  const [revealed, setRevealed] = React.useState<ReadonlySet<string> | null>(null);
  const [seenWorkspace, setSeenWorkspace] = React.useState(activeWorkspace);
  const idsRef = React.useRef(orderedIds);
  idsRef.current = orderedIds;

  // Set while rendering, so the frame that shows the new workspace already
  // holds back all but the first window.
  if (seenWorkspace !== activeWorkspace) {
    setSeenWorkspace(activeWorkspace);
    setRevealed(orderedIds.length > 1 ? new Set(orderedIds.slice(0, 1)) : null);
  }

  React.useEffect(() => {
    const ids = [...idsRef.current];
    if (ids.length <= 1) return;
    const timers = ids.slice(1).map((_, i) =>
      setTimeout(() => {
        setRevealed(i === ids.length - 2 ? null : new Set(ids.slice(0, i + 2)));
      }, REVEAL_GAP_MS * (i + 1)),
    );
    return () => timers.forEach(clearTimeout);
  }, [seenWorkspace]);

  return revealed;
}
