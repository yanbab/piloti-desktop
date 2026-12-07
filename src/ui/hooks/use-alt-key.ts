import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";

/**
 * Tracks whether the Alt modifier key is currently held globally,
 * enabling alternate menu actions (e.g., Quit -> Force Quit)
 * even dynamically while a context menu is already open.
 */
export function useAltKey(): boolean {
  const piloti = usePiloti();
  const [altPressed, setAltPressed] = React.useState(false);

  React.useEffect(() => {
    const syncFromEvent = (e: KeyboardEvent | MouseEvent | PointerEvent) => {
      if (
        typeof KeyboardEvent !== "undefined" &&
        e instanceof KeyboardEvent &&
        (e.key === "Alt" || e.code === "AltLeft" || e.code === "AltRight")
      ) {
        setAltPressed(e.type === "keydown");
        return;
      }
      setAltPressed(Boolean(e.altKey));
    };
    const syncGuestKey = (e: Event) => {
      const detail = (e as CustomEvent<{ altKey?: boolean }>).detail;
      if (detail && typeof detail.altKey === "boolean") {
        setAltPressed(detail.altKey);
      }
    };
    const syncModifiers = () => {
      const mods = piloti.keyboard?.modifiers;
      if (mods && typeof mods.alt === "boolean") {
        setAltPressed(mods.alt);
      }
    };
    const clear = () => setAltPressed(false);

    window.addEventListener("keydown", syncFromEvent, true);
    window.addEventListener("keyup", syncFromEvent, true);
    window.addEventListener("pointerdown", syncFromEvent, true);
    window.addEventListener("contextmenu", syncFromEvent, true);
    window.addEventListener("domicile-guest-keydown", syncGuestKey);
    window.addEventListener("blur", clear);
    const unlistenMods = piloti.keyboard?.on?.("modifierschange", syncModifiers);

    return () => {
      window.removeEventListener("keydown", syncFromEvent, true);
      window.removeEventListener("keyup", syncFromEvent, true);
      window.removeEventListener("pointerdown", syncFromEvent, true);
      window.removeEventListener("contextmenu", syncFromEvent, true);
      window.removeEventListener("domicile-guest-keydown", syncGuestKey);
      window.removeEventListener("blur", clear);
      unlistenMods?.();
    };
  }, [piloti]);

  return altPressed;
}

