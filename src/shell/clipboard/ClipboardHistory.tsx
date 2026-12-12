import * as React from "react";
import { emitShellEvent, onShellEvent } from "@/core/windows/shell-events";
import { usePiloti } from "@/platform/shared/piloti";
import { useDesktopSetting, useSystemBackendsSelector } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { ClipboardPanel } from "./ClipboardPanel";
import { useClipboardEntries } from "./use-clipboard-entries";

/** Both spellings: which one the compositor sends depends on the layout. */
const CHORDS = ["Meta+Shift+V", "Meta+Shift+v"];

/** The clipboard history: Super+Shift+V, or the Launcher. */
export function ClipboardHistory() {
  const piloti = usePiloti();
  const { compositor } = useCapabilities();
  const enabled = useDesktopSetting("clipboardHistory");
  const locked = useSystemBackendsSelector((s) => s.locked);
  const entries = useClipboardEntries(enabled);
  const [open, setOpen] = React.useState(false);

  // What was copied is not for whoever finds the screen locked.
  React.useEffect(() => {
    if (locked) setOpen(false);
  }, [locked]);

  React.useEffect(() => {
    if (locked) return;
    const toggle = () => setOpen((shown) => !shown);
    // Once the Launcher has closed and given the keyboard back.
    let opening: number | undefined;
    const stopListening = onShellEvent("piloti:open-clipboard-history", () => {
      opening = window.setTimeout(() => setOpen(true), 120);
    });
    const stopOpening = () => {
      stopListening();
      window.clearTimeout(opening);
    };
    if (!compositor) {
      const onKeyDown = (e: KeyboardEvent) => {
        if (!e.metaKey || !e.shiftKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== "v") return;
        e.preventDefault();
        toggle();
      };
      window.addEventListener("keydown", onKeyDown, true);
      return () => {
        stopOpening();
        window.removeEventListener("keydown", onKeyDown, true);
      };
    }
    for (const chord of CHORDS) piloti.keyboard.grab(chord);
    const stopKeys = piloti.keyboard.on("shortcut", ({ chord }) => {
      if (CHORDS.includes(chord)) toggle();
    });
    return () => {
      stopOpening();
      stopKeys();
      for (const chord of CHORDS) piloti.keyboard.ungrab(chord);
    };
  }, [compositor, locked, piloti]);

  return (
    <ClipboardPanel
      open={open && !locked}
      enabled={enabled}
      entries={entries}
      onClose={() => setOpen(false)}
      onCopy={(id) => piloti.clipboard.copy(id)}
      onPaste={(id) => {
        piloti.clipboard.copy(id);
        emitShellEvent("piloti:paste-into-window");
      }}
      onRemove={(ids) => ids.forEach((id) => piloti.clipboard.remove(id))}
    />
  );
}
