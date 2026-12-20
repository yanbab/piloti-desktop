/**
 * The back screen's layer (`core/screens/back-screen.ts`): a black screen
 * above the desktop, shown as the menu bar is pulled down. Its content mounts
 * at the first pull and stays, so its terminal session lives on, the same on
 * every workspace.
 */
import * as React from "react";
import {
  getBackScreen,
  setBackScreenOpen,
  subscribeBackScreen,
  type BackScreenState,
} from "@/core/screens/back-screen";
import { usePiloti } from "@/platform/shared/piloti";
import { HeaderEdgesContext } from "@/ui/components/elements/app-chrome";
import { useSystemBackendsSelector } from "@/ui/context/DesktopStateContext";
import {
  backScreenPhase,
  registerScreen,
  registerStage,
  settle,
  watchBackScreenPhase,
  type BackScreenPhase,
} from "./back-screen-stage";

const loadTerminal = () => import("@/apps/terminal/shell-host");
const ShellTerminalApp = React.lazy(() => loadTerminal().then((m) => ({ default: m.ShellTerminalApp })));

/** The ref for the shell's root element: what slides down. */
export const backScreenStageRef = registerStage;

/** Black, whatever the desktop's style: it is another screen. */
const SCREEN_COLOURS = {
  background: "#000",
  colorScheme: "dark",
  "--ui-terminal-background": "#000",
  "--ui-terminal-label": "#e6e6e6",
  "--ui-terminal-selection": "rgb(255 255 255 / 0.25)",
} as React.CSSProperties;

function useBackScreenState(): BackScreenState {
  return React.useSyncExternalStore(subscribeBackScreen, getBackScreen);
}

function usePhase(): BackScreenPhase {
  return React.useSyncExternalStore(watchBackScreenPhase, backScreenPhase);
}

export function BackScreen() {
  const piloti = usePiloti();
  const { screen, open } = useBackScreenState();
  const phase = usePhase();
  const locked = useSystemBackendsSelector((s) => s.locked);
  const [mounted, setMounted] = React.useState(false);

  // Asked by the plugin, a double-click or a pull. Locking closes it at once:
  // the lock screen slides with the desktop.
  React.useEffect(() => {
    if (locked && open) setBackScreenOpen(false);
    settle(open && !locked, !locked);
  }, [open, locked]);

  React.useEffect(() => {
    if (!screen) {
      settle(false, false);
      setMounted(false);
      return;
    }
    // Ready before the first pull.
    const idle = window.setTimeout(() => void loadTerminal(), 1500);
    return () => window.clearTimeout(idle);
  }, [screen]);

  React.useEffect(() => {
    if (screen && phase !== "closed") setMounted(true);
  }, [screen, phase]);

  // The keyboard goes to the screen while it is open, then back to the window that had it.
  const active = phase === "open" || phase === "opening";
  React.useEffect(() => {
    if (!active) return;
    const previous = piloti.windows.focused;
    piloti.windows.focusShell();
    const layer = layerRef.current;
    return () => {
      if (layer?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      if (previous && piloti.windows.focused === undefined) piloti.windows.focus(previous);
    };
  }, [active, piloti.windows]);

  const layerRef = React.useRef<HTMLDivElement | null>(null);
  const setLayer = React.useCallback((element: HTMLDivElement | null) => {
    layerRef.current = element;
    registerScreen(element);
  }, []);

  if (!screen) return null;
  return (
    <>
      <div
        ref={setLayer}
        aria-hidden={!active}
        data-back-screen={screen.id}
        className="fixed inset-x-0 top-0 overflow-hidden"
        style={{ ...SCREEN_COLOURS, visibility: "hidden" }}
      >
        {mounted && screen.content === "terminal" && (
          <React.Suspense fallback={null}>
            <HeaderEdgesContext.Provider value="none">
              <ShellTerminalApp focused={active} />
            </HeaderEdgesContext.Provider>
          </React.Suspense>
        )}
      </div>
      {/* While pulling: the hand holds the bar, nothing below reacts. */}
      {phase === "dragging" && <div aria-hidden="true" className="fixed inset-0 z-9999 cursor-grabbing" />}
    </>
  );
}
