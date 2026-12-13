import * as React from "react";
import {
  getVfsClipboard,
  refreshVfsClipboard,
  setFileClipboardBackend,
  subscribeVfsClipboard,
  type VfsClipboardState,
} from "@/core/files/vfs-clipboard";
import { createFileClipboard } from "@/platform/shared/file-clipboard";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

/** It starts a program: after the window is drawn, not while it opens. */
const FIRST_LOOK_MS = 1500;

/**
 * The files copied or cut, here or in any other window. Another app says
 * nothing when it copies: look as a context menu opens and, for a window
 * (`onFocus`), when it is come back to. Pasting looks by itself.
 */
export function useFileClipboard({ onFocus = false } = {}): VfsClipboardState | null {
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const [clipboard, setClipboard] = React.useState(getVfsClipboard);

  React.useEffect(() => subscribeVfsClipboard(() => setClipboard(getVfsClipboard())), []);

  React.useEffect(() => {
    if (!realFilesystem) return;
    setFileClipboardBackend(createFileClipboard(piloti));
    const look = () => void refreshVfsClipboard();
    let first: ReturnType<typeof setTimeout> | undefined;
    if (onFocus) {
      first = setTimeout(look, FIRST_LOOK_MS);
      window.addEventListener("focus", look);
    }
    window.addEventListener("contextmenu", look, true);
    return () => {
      clearTimeout(first);
      window.removeEventListener("focus", look);
      window.removeEventListener("contextmenu", look, true);
    };
  }, [onFocus, piloti, realFilesystem]);

  return clipboard;
}
