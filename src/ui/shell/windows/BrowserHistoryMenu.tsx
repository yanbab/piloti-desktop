/// <reference types="@domicile-desktop/react/elements" />
import * as React from "react";
import { GlobeIcon } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import { _ } from "@/core/util/i18n";
import { DRAG_THRESHOLD } from "@/ui/fx/drag-feedback";
import { historyMenuEntries, type HistoryMenuEntry } from "@/ui/shell/windows/browser-history-menu";

/** How long a press on Back or Forward lasts before it opens the list. */
const LONG_PRESS_MS = 450;

/** Where the list comes from: the native view's history, or the demo's log. */
export interface BrowserHistorySource {
  /** The pages one way, nearest first. */
  list: (direction: "back" | "forward") => Promise<HistoryMenuEntry[]>;
  go: (entry: HistoryMenuEntry) => void;
}

/** The native view's history (`goToHistoryEntry` by its ids). */
export function webviewHistorySource(view: HTMLWebViewElement | null): BrowserHistorySource | null {
  if (!view) return null;
  return {
    list: (direction) => view.history().then((h) => historyMenuEntries(h, direction)),
    go: (entry) => view.goToHistoryEntry(entry.id),
  };
}

/**
 * Back or Forward with its pages: a right-click, or a long press, lists them
 * nearest first, as Chrome does. Without a source the button is shown alone.
 */
export function BrowserHistoryMenu({
  source,
  direction,
  onOpenInNewTab,
  children,
}: {
  source: BrowserHistorySource | null;
  direction: "back" | "forward";
  onOpenInNewTab?: (url: string) => void;
  children: React.ReactElement;
}) {
  const [entries, setEntries] = React.useState<HistoryMenuEntry[]>([]);
  const pressRef = React.useRef<{ timer: ReturnType<typeof setTimeout> } | null>(null);
  const firedRef = React.useRef(false);
  const [open, setOpen] = React.useState(false);
  // The button is in the titlebar: a press that moves drags the window. Before
  // the long press, the move cancels it; after, it closes the list.
  const moveRef = React.useRef<(() => void) | null>(null);
  const stopWatchingMove = () => {
    moveRef.current?.();
    moveRef.current = null;
  };
  React.useEffect(() => stopWatchingMove, []);

  const load = React.useCallback(() => {
    if (!source) return;
    source
      .list(direction)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [source, direction]);

  if (!source) return children;

  const cancelPress = () => {
    if (pressRef.current) clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };
  const watchMove = (x: number, y: number) => {
    stopWatchingMove();
    const onMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) <= DRAG_THRESHOLD) return;
      cancelPress();
      setOpen(false);
      stopWatchingMove();
    };
    const onUp = () => stopWatchingMove();
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    moveRef.current = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  };

  return (
    <ContextMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <ContextMenuTrigger
        className="contents"
        onPointerDown={(e) => {
          if (e.button !== 0 || e.pointerType === "touch") return;
          firedRef.current = false;
          const target = e.target as HTMLElement;
          const { clientX, clientY } = e;
          cancelPress();
          watchMove(clientX, clientY);
          pressRef.current = {
            timer: setTimeout(() => {
              firedRef.current = true;
              pressRef.current = null;
              target.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY, button: 2 })
              );
            }, LONG_PRESS_MS),
          };
        }}
        onPointerUp={cancelPress}
        onClickCapture={(e) => {
          // The press opened the list: the release is not a click on Back.
          if (firedRef.current) {
            firedRef.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-72" data-slot={`browser-history-${direction}`}>
        {entries.length === 0 ? (
          <ContextMenuItem disabled>{_("No Pages")}</ContextMenuItem>
        ) : (
          entries.map((entry) => (
            <ContextMenuItem
              key={entry.id}
              title={entry.url}
              onClick={(e) => {
                if ((e.ctrlKey || e.metaKey) && onOpenInNewTab) onOpenInNewTab(entry.url);
                else source.go(entry);
              }}
            >
              {entry.favicon ? (
                <img src={entry.favicon} alt="" className="size-4 shrink-0" />
              ) : (
                <GlobeIcon className="size-4 shrink-0 opacity-50" />
              )}
              <span className="truncate">{entry.title}</span>
            </ContextMenuItem>
          ))
        )}
        {entries.length > 0 && direction === "back" && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() => {
                const oldest = entries[entries.length - 1];
                if (oldest) source.go(oldest);
              }}
            >
              {_("Go to First Page")}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
